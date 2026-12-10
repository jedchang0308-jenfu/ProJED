import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import { invocation, runInvocation } from "./dev-local.mjs";

test("no argument is the native solo host without legacy fallback", () => {
  assert.deepEqual(invocation([]), invocation(["solo"]));
  assert.equal(invocation([]).command, process.execPath);
});
test("solo/joint use the existing local host and exact integrated flag", () => {
  const solo = invocation(["solo"]),
    joint = invocation(["joint"]);
  assert.equal(solo.command, process.execPath);
  assert.deepEqual(joint.args, [...solo.args, "--integrated"]);
  assert.ok(solo.args.includes("scripts/local-host/main.ts"));
  assert.ok(solo.args.includes("tsx"));
});
test("unknown modes and trailing input are rejected before spawn", () => {
  for (const args of [
    ["other"],
    ["--integrated"],
    ["solo", "joint"],
    ["joint", "--bad"],
  ]) {
    assert.throws(() => invocation(args), /Use npm run dev:local/);
  }
});
test("child exit status is retained", async () => {
  assert.equal(
    await runInvocation(
      { command: process.execPath, args: ["-e", "process.exit(7)"] },
      new EventEmitter(),
    ),
    7,
  );
});
test("IPC shutdown reaches child and completes cleanup before returning", async () => {
  const parent = new EventEmitter();
  const result = runInvocation(
    {
      command: process.execPath,
      args: [
        "-e",
        "const timer=setTimeout(()=>process.exit(99),3000);process.on('message',m=>{if(m==='shutdown'){clearTimeout(timer);setTimeout(()=>process.exit(0),30)}});",
      ],
    },
    parent,
  );
  // Queue on the child IPC channel; Node delivers it once the fixture installs its listener.
  parent.emit("message", "shutdown");
  assert.equal(await result, 0);
  assert.equal(parent.listenerCount("message"), 0);
});

import { localHostOptions } from "./local-host/launch-options.mjs";
test("default ports, private joint binding and explicit overrides", () => {
  assert.equal(localHostOptions([], {}).port, 1041);
  const joint = localHostOptions(["--integrated"], {});
  assert.equal(joint.port, 1040);
  assert.equal(joint.origin, "http://127.0.0.1:1040");
  assert.equal(joint.portalBinding, ".local-host.integrated.local.json");
  const override = localHostOptions(["--integrated"], {
    PROJED_LOCAL_PORT: "12042",
    PROJED_LOCAL_PORTAL_BINDING: "private.json",
  });
  assert.equal(override.port, 12042);
  assert.equal(override.portalBinding, "private.json");
  for (const port of ["bad", "0", "65536", "1040.5"])
    assert.throws(() => localHostOptions([], { PROJED_LOCAL_PORT: port }));
  assert.throws(() => localHostOptions(["unexpected"], {}));
});

import { parseEnv } from "node:util";
import { serializeLocalRuntimePaths } from "./local-host/launch-options.mjs";
test("private Windows runtime paths round-trip through actual dotenv parsing", () => {
  const raw = String.raw`C:\VIBE CODING\ProJED\output\node_modules\cli.mjs`;
  const decoded = parseEnv(
    serializeLocalRuntimePaths({ PROJED_LOCAL_DATA_SERVICE_CLI: raw }),
  );
  assert.equal(
    decoded.PROJED_LOCAL_DATA_SERVICE_CLI,
    "C:/VIBE CODING/ProJED/output/node_modules/cli.mjs",
  );
  assert.ok(!decoded.PROJED_LOCAL_DATA_SERVICE_CLI.includes("\n"));
});

import {
  controlIdentity,
  controlStatus,
  parseArguments,
} from "./dev-local-control.mjs";
test("default/start use solo; control accepts an explicit mode and rejects ambiguous input", () => {
  assert.deepEqual(parseArguments([]), { action: "start", mode: "solo" });
  assert.deepEqual(parseArguments(["start"]), {
    action: "start",
    mode: "solo",
  });
  for (const action of ["start", "stop", "status"]) {
    for (const mode of ["solo", "joint"])
      assert.deepEqual(parseArguments([action, mode]), { action, mode });
  }
  assert.notEqual(
    controlIdentity("solo").endpoint,
    controlIdentity("joint").endpoint,
  );
  assert.throws(() => invocation(["stop"]), /do not spawn/);
  for (const args of [
    ["legacy"],
    ["stop", "solo", "joint"],
    ["start", "--integrated"],
  ])
    assert.throws(() => parseArguments(args));
});
test("a foreign control responder cannot receive a stop request", async () => {
  const { createServer } = await import("node:net");
  const { mkdtempSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = mkdtempSync(join(tmpdir(), "dev021-foreign-"));
  const owner = controlIdentity("solo", dir);
  const actions = [];
  const server = createServer((socket) => {
    socket.on("error", () => {});
    socket.once("data", (data) => {
      actions.push(JSON.parse(data).action);
      socket.end(
        JSON.stringify({
          ...owner,
          worktree: "foreign",
          instance: "unknown",
          state: "running",
        }) + "\n",
      );
    });
  });
  await new Promise((resolve) => server.listen(owner.endpoint, resolve));
  try {
    await assert.rejects(controlStatus(owner), /Unverified/);
    assert.deepEqual(actions, ["status"]);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    rmSync(dir, { recursive: true, force: true });
  }
});
test("SIGTERM uses native IPC cleanup instead of terminating the child on Windows", async () => {
  const parent = new EventEmitter();
  const result = runInvocation(
    {
      command: process.execPath,
      args: [
        "-e",
        "setTimeout(()=>process.exit(99),3000);process.on('message',m=>{if(m==='shutdown')process.exit(0)});",
      ],
    },
    parent,
  );
  parent.emit("SIGTERM");
  assert.equal(await result, 0);
});

test("canonical status/stop flags support default, solo/joint and npm separators", () => {
  for (const action of ["status", "stop"]) {
    for (const input of [["--" + action], ["--", "--" + action]])
      assert.deepEqual(parseArguments(input), { action, mode: "solo" });
    for (const mode of ["solo", "joint"]) {
      for (const input of [
        [mode, "--" + action],
        [mode, "--", "--" + action],
      ])
        assert.deepEqual(parseArguments(input), { action, mode });
    }
  }
  for (const input of [
    ["--status", "--stop"],
    ["solo", "--status", "--status"],
    ["start", "--stop"],
    ["solo", "joint", "--status"],
  ])
    assert.throws(() => parseArguments(input));
});

import { PassThrough } from "node:stream";
test("stdin stop is forwarded and supervisor releases the input stream after native exit", async () => {
  const parent = new EventEmitter();
  parent.stdin = new PassThrough();
  const result = runInvocation(
    {
      command: process.execPath,
      args: [
        "-e",
        "setTimeout(()=>process.exit(99),3000);process.stdin.on('data',d=>{if(d.toString().trim()==='stop')process.exit(0)});",
      ],
    },
    parent,
  );
  parent.stdin.write("stop\n");
  assert.equal(await result, 0);
  assert.equal(parent.stdin.listenerCount("data"), 0);
  assert.equal(parent.stdin.isPaused(), true);
  parent.stdin.destroy();
});
