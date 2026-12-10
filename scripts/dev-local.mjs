import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";

import { parseArguments, runControlled } from "./dev-local-control.mjs";

export function invocation(args) {
  const { action, mode } = parseArguments(args);
  if (action !== "start") throw Error("Control actions do not spawn a host.");
  return {
    command: process.execPath,
    args: [
      ...[
        "--env-file-if-exists=.projed-local.env",
        "--import",
        "tsx",
        "scripts/local-host/main.ts",
      ],
      ...(mode === "joint" ? ["--integrated"] : []),
    ],
  };
}

// Wait for child close, including its cleanup, before acknowledging supervisor exit.
export function runInvocation(plan, parent = process) {
  return new Promise((resolve) => {
    const child = spawn(plan.command, plan.args, {
      windowsHide: true,
      stdio: ["pipe", "inherit", "inherit", "ipc"],
    });
    const stdinWasFlowing = parent.stdin?.readableFlowing === true;
    const input = (data) => {
      if (!child.stdin.destroyed) child.stdin.write(data);
    };
    child.stdin.on("error", () => {});
    parent.stdin?.on("data", input);
    // Do not forward EOF: Vite treats it as process termination, bypassing native cleanup.
    const message = (value) => {
      if (child.connected) child.send(value, () => {});
      if (value === "shutdown" && !shutdownTimer)
        shutdownTimer = setInterval(() => {
          if (child.connected) child.send("shutdown", () => {});
        }, 250);
    };
    let shutdownTimer;
    const disconnect = () => message("shutdown");
    const interrupt = disconnect;
    const terminate = disconnect;
    parent.on("message", message);
    parent.once("disconnect", disconnect);
    parent.on("SIGINT", interrupt);
    parent.on("SIGTERM", terminate);
    let failed = false;
    child.once("error", (error) => {
      failed = true;
      console.error(error.message);
    });
    child.once("close", (code, signal) => {
      clearInterval(shutdownTimer);
      parent.stdin?.off("data", input);
      if (!stdinWasFlowing) parent.stdin?.pause();
      parent.off("message", message);
      parent.off("disconnect", disconnect);
      parent.off("SIGINT", interrupt);
      parent.off("SIGTERM", terminate);
      resolve(failed ? 1 : (code ?? (signal === "SIGINT" ? 130 : 143)));
    });
  });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    process.exitCode = await runControlled(
      parseArguments(process.argv.slice(2)),
      () => runInvocation(invocation(process.argv.slice(2))),
    );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
  if (process.connected) process.disconnect();
}
