import { createHash, randomUUID } from "node:crypto";
import { realpathSync } from "node:fs";
import { createConnection, createServer } from "node:net";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

const usage = "Use npm run dev:local [solo|joint] -- [--status|--stop].";
export function parseArguments(args) {
  const values = args.filter((value) => value !== "--");
  const verb = ["start", "stop", "status"].includes(values[0])
    ? values.shift()
    : undefined;
  const flags = values.filter((value) => value.startsWith("--"));
  const modes = values.filter((value) => !value.startsWith("--"));
  if (
    flags.length > 1 ||
    (verb && flags.length) ||
    flags.some((value) => !["--status", "--stop"].includes(value)) ||
    modes.length > 1 ||
    (modes.length && !["solo", "joint"].includes(modes[0]))
  )
    throw Error(usage);
  return {
    action: verb ?? flags[0]?.slice(2) ?? "start",
    mode: modes[0] ?? "solo",
  };
}

export function controlIdentity(mode, root = process.cwd()) {
  const worktree = realpathSync(root);
  const key = createHash("sha256")
    .update(homedir() + "\0" + worktree.toLowerCase() + "\0" + mode)
    .digest("hex")
    .slice(0, 32);
  return {
    version: 1,
    worktree,
    mode,
    endpoint:
      process.platform === "win32"
        ? "\\\\.\\pipe\\jenfu-dev-local-" + key
        : join(tmpdir(), "jenfu-dev-local-" + key + ".sock"),
  };
}
function sameOwner(value, owner) {
  return (
    value?.version === owner.version &&
    value.worktree === owner.worktree &&
    value.mode === owner.mode
  );
}

async function request(owner, action, instance) {
  return new Promise((resolve, reject) => {
    const socket = createConnection(owner.endpoint);
    let bytes = "";
    socket.setTimeout(30000, () =>
      socket.destroy(Error("Local control timed out; no process was killed.")),
    );
    socket.once("connect", () =>
      socket.write(JSON.stringify({ ...owner, action, instance }) + "\n"),
    );
    socket.on("data", (data) => {
      bytes += data;
      if (bytes.length > 8192)
        return socket.destroy(Error("Invalid local control response."));
      if (!bytes.includes("\n")) return;
      try {
        const value = JSON.parse(bytes.split("\n")[0]);
        if (
          !sameOwner(value, owner) ||
          typeof value.instance !== "string" ||
          value.error ||
          (instance && value.instance !== instance)
        )
          throw Error(
            "Unverified local launcher; no stop was sent to an unknown process.",
          );
        resolve(value);
        socket.end();
      } catch (error) {
        socket.destroy(error);
      }
    });
    socket.once("error", reject);
    socket.once("close", () =>
      reject(Error("Local control closed without a receipt.")),
    );
  });
}
export async function controlStatus(owner) {
  try {
    return await request(owner, "status");
  } catch (error) {
    if (["ENOENT", "ECONNREFUSED"].includes(error.code))
      return { ...owner, state: "stopped" };
    throw error;
  }
}

// The named pipe belongs to this checkout/mode supervisor, never to an arbitrary port/PID.
// A stop receipt is sent only after the child has completed its native cleanup and exited.
export async function runControlled({ action, mode }, run, parent = process) {
  const owner = controlIdentity(mode);
  if (action !== "start") {
    let status = await controlStatus(owner);
    if (action === "stop" && status.state !== "stopped")
      status = await request(owner, "stop", status.instance);
    console.log(JSON.stringify(status));
    return status.exitCode ?? 0;
  }
  const record = {
    ...owner,
    instance: randomUUID(),
    pid: process.pid,
    state: "running",
  };
  const waiting = new Set();
  const sockets = new Set();
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.once("close", () => {
      sockets.delete(socket);
      waiting.delete(socket);
    });
    socket.on("error", () => {});
    socket.setTimeout(2000, () => socket.destroy());
    let bytes = "";
    socket.on("data", (data) => {
      bytes += data;
      if (bytes.length > 8192) return socket.destroy();
      if (!bytes.includes("\n")) return;
      socket.removeAllListeners("data");
      try {
        const command = JSON.parse(bytes.split("\n")[0]);
        if (!sameOwner(command, owner)) throw Error("Owner mismatch.");
        if (command.action === "status")
          return socket.end(JSON.stringify(record) + "\n");
        if (command.action !== "stop" || command.instance !== record.instance)
          throw Error("Instance mismatch.");
        socket.setTimeout(0);
        waiting.add(socket);
        record.state = "stopping";
        parent.emit("message", "shutdown");
      } catch {
        socket.end(
          JSON.stringify({ ...record, error: "Unverified control request." }) +
            "\n",
        );
      }
    });
  });
  try {
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(owner.endpoint, resolve);
    });
  } catch (error) {
    if (error.code !== "EADDRINUSE") throw error;
    const status = await controlStatus(owner);
    if (status.state === "stopped" || status.state === "stopping")
      throw Error("Local control is occupied; no process was stopped.");
    console.log(JSON.stringify({ ...status, reused: true }));
    return 0;
  }
  let exitCode = 1;
  try {
    exitCode = await run();
    return exitCode;
  } finally {
    record.state = "stopped";
    record.exitCode = exitCode;
    for (const socket of waiting) socket.end(JSON.stringify(record) + "\n");
    await new Promise((resolve) => {
      server.close(resolve);
      for (const socket of sockets) if (!waiting.has(socket)) socket.destroy();
    });
  }
}
