import assert from "node:assert/strict";
import { execFileSync, fork } from "node:child_process";
import { once } from "node:events";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const npmCli = process.env.npm_execpath;
const host = "scripts/local-host/main.ts";
const stub = `
import { writeFileSync } from 'node:fs';
console.log('STUB_HOST:' + JSON.stringify({args:process.argv.slice(2),pid:process.pid}));
if (process.env.STUB_CLEANUP_FILE) {
  const timer = setTimeout(() => process.exit(99), 120000);
  process.on('message', message => {
    if (message === 'shutdown') {
      clearTimeout(timer);
      writeFileSync(process.env.STUB_CLEANUP_FILE, 'cleaned:' + process.pid);
      process.exit(0);
    }
  });
  console.log('STUB_READY');
}
`;

function fixture(base = tmpdir()) {
  const dir = mkdtempSync(join(base, "dev021-npm-"));
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  // Use the actual script map, including Grease's predev hook; only host/dependencies are stubs.
  writeFileSync(join(dir, "package.json"), JSON.stringify(pkg));
  mkdirSync(join(dir, dirname(host)), { recursive: true });
  copyFileSync(
    join(root, "scripts/dev-local.mjs"),
    join(dir, "scripts/dev-local.mjs"),
  );
  copyFileSync(
    join(root, "scripts/dev-local-control.mjs"),
    join(dir, "scripts/dev-local-control.mjs"),
  );
  writeFileSync(join(dir, host), stub);
  mkdirSync(join(dir, "node_modules/tsx"), { recursive: true });
  writeFileSync(
    join(dir, "node_modules/tsx/package.json"),
    JSON.stringify({ name: "tsx", type: "module", exports: "./index.mjs" }),
  );
  writeFileSync(
    join(dir, "node_modules/tsx/index.mjs"),
    "// Stub import hook: host contains plain JavaScript.",
  );
  writeFileSync(
    join(dir, "scripts/prepare-report-fonts.mjs"),
    "// No font or runtime writes in this fixture.",
  );
  return dir;
}

test("actual npm run dev:local solo and joint work without an argument separator", () => {
  assert.ok(
    npmCli,
    "Run through npm run verify:dev-local to use the actual npm CLI.",
  );
  const dir = fixture();
  try {
    for (const input of [
      [],
      ["solo"],
      ["joint"],
      ["--", "solo"],
      ["--", "joint"],
      ["--", "start"],
      ["--", "start", "joint"],
    ]) {
      const mode = input.at(-1);
      const output = execFileSync(
        process.execPath,
        [npmCli, "run", "dev:local", ...input],
        { cwd: dir, encoding: "utf8", windowsHide: true, timeout: 15000 },
      );
      const marker = output
        .split(/\r?\n/)
        .find((line) => line.startsWith("STUB_HOST:"));
      assert.ok(marker, output);
      assert.deepEqual(
        JSON.parse(marker.slice("STUB_HOST:".length)).args,
        mode === "joint" ? ["--integrated"] : [],
      );
    }
    assert.throws(
      () =>
        execFileSync(
          process.execPath,
          [npmCli, "run", "dev:local", "invalid"],
          {
            cwd: dir,
            encoding: "utf8",
            windowsHide: true,
            timeout: 15000,
            stdio: "pipe",
          },
        ),
      (error) => {
        assert.equal(error.status, 1);
        assert.doesNotMatch(error.stdout, /STUB_HOST:/);
        return true;
      },
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("supervisor IPC disconnect waits for real child cleanup and exit", async () => {
  const dir = fixture();
  const marker = join(dir, "cleaned.txt");
  const child = fork(join(dir, "scripts/dev-local.mjs"), ["solo"], {
    cwd: dir,
    silent: true,
    windowsHide: true,
    env: { ...process.env, STUB_CLEANUP_FILE: marker },
  });
  const finished = once(child, "exit");
  const deadline = setTimeout(() => child.kill(), 8000);
  let output = "";
  let errors = "";
  child.stderr.on("data", (data) => {
    errors += data;
  });
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(Error("Stub host did not become ready: " + errors)),
        6000,
      );
      child.stdout.on("data", (data) => {
        output += data;
        if (output.includes("STUB_READY")) {
          clearTimeout(timer);
          resolve();
        }
      });
    });
    const pid = JSON.parse(
      output
        .split(/\r?\n/)
        .find((line) => line.startsWith("STUB_HOST:"))
        .slice("STUB_HOST:".length),
    ).pid;
    child.disconnect();
    const [code] = await finished;
    assert.equal(code, 0, errors);
    assert.equal(readFileSync(marker, "utf8"), "cleaned:" + pid);
    assert.throws(
      () => process.kill(pid, 0),
      (error) => error.code === "ESRCH",
    );
  } finally {
    clearTimeout(deadline);
    child.stdin.end();
    child.stdout.destroy();
    child.stderr.destroy();
    if (child.exitCode === null) {
      child.kill();
      await finished;
    }
    rmSync(dir, { recursive: true, force: true });
  }
});

import { createConnection } from "node:net";
import { controlIdentity } from "./dev-local-control.mjs";
function npmControl(dir, ...args) {
  return execFileSync(
    process.execPath,
    [npmCli, "run", "dev:local", "--", ...args],
    { cwd: dir, encoding: "utf8", windowsHide: true, timeout: 35000 },
  );
}
function receipt(output) {
  return JSON.parse(output.split(/\r?\n/).find((line) => line.startsWith("{")));
}
async function launchFixture(dir, mode) {
  const child = fork(join(dir, "scripts/dev-local.mjs"), [mode], {
    cwd: dir,
    silent: true,
    windowsHide: true,
    env: { ...process.env, STUB_CLEANUP_FILE: join(dir, mode + ".cleaned") },
  });
  const exited = once(child, "exit");
  let output = "",
    errors = "";
  child.stderr.on("data", (data) => {
    errors += data;
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(Error("Fixture not ready: " + errors)),
      6000,
    );
    child.stdout.on("data", (data) => {
      output += data;
      if (output.includes("STUB_READY")) {
        clearTimeout(timer);
        resolve();
      }
    });
    child.once("exit", (code) => {
      clearTimeout(timer);
      reject(Error("Fixture exited: " + code + " " + errors));
    });
  });
  return { child, exited };
}
async function finishFixture(fixture) {
  const { child, exited } = fixture;
  if (child.connected) child.send("shutdown", () => {});
  await exited;
  child.stdin.end();
  child.stdout.destroy();
  child.stderr.destroy();
}
test("native control is per checkout/mode, refuses stale instance, reuses owner and waits for cleanup", async () => {
  const dir = fixture();
  const solo = await launchFixture(dir, "solo");
  const joint = await launchFixture(dir, "joint");
  try {
    const s = receipt(npmControl(dir, "--status"));
    const j = receipt(npmControl(dir, "joint", "--status"));
    assert.equal(s.state, "running");
    assert.equal(j.state, "running");
    assert.notEqual(s.instance, j.instance);
    assert.equal(receipt(npmControl(dir, "start")).instance, s.instance);
    const owner = controlIdentity("solo", dir);
    const denied = await new Promise((resolve, reject) => {
      const socket = createConnection(owner.endpoint);
      socket.once("error", reject);
      socket.once("connect", () =>
        socket.write(
          JSON.stringify({ ...owner, action: "stop", instance: "stale" }) +
            "\n",
        ),
      );
      socket.once("data", (data) => {
        resolve(JSON.parse(data));
        socket.end();
      });
    });
    assert.match(denied.error, /Unverified/);
    assert.equal(receipt(npmControl(dir, "--status")).state, "running");
    const stopped = receipt(npmControl(dir, "--stop"));
    assert.equal(stopped.exitCode, 0);
    assert.equal(stopped.state, "stopped");
    assert.match(readFileSync(join(dir, "solo.cleaned"), "utf8"), /^cleaned:/);
    assert.equal(
      receipt(npmControl(dir, "joint", "--status")).instance,
      j.instance,
    );
    assert.equal(receipt(npmControl(dir, "--stop")).state, "stopped");
    assert.equal(receipt(npmControl(dir, "joint", "--stop")).exitCode, 0);
    assert.match(readFileSync(join(dir, "joint.cleaned"), "utf8"), /^cleaned:/);
  } finally {
    await finishFixture(solo);
    await finishFixture(joint);
    rmSync(dir, { recursive: true, force: true });
  }
});
test(
  "Windows BAT files forward default and explicit joint from a different cwd",
  { skip: process.platform !== "win32" },
  () => {
    const dir = fixture();
    try {
      for (const action of ["start", "stop", "status"])
        copyFileSync(join(root, batNames[action]), join(dir, batNames[action]));
      for (const mode of ["", "joint"]) {
        const output = execFileSync(
          "cmd.exe",
          [
            "/d",
            "/s",
            "/c",
            '""' + join(dir, batNames.start) + '" ' + mode + '"',
          ],
          {
            cwd: tmpdir(),
            encoding: "utf8",
            windowsHide: true,
            windowsVerbatimArguments: true,
            timeout: 15000,
          },
        );
        const marker = output
          .split(/\r?\n/)
          .find((line) => line.startsWith("STUB_HOST:"));
        assert.deepEqual(
          JSON.parse(marker.slice("STUB_HOST:".length)).args,
          mode ? ["--integrated"] : [],
        );
      }
      for (const action of ["stop", "status"]) {
        const output = execFileSync(
          "cmd.exe",
          ["/d", "/s", "/c", '""' + join(dir, batNames[action]) + '""'],
          {
            cwd: tmpdir(),
            encoding: "utf8",
            windowsHide: true,
            windowsVerbatimArguments: true,
            timeout: 15000,
          },
        );
        assert.equal(receipt(output).state, "stopped");
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);

test("versioned outer npm wrapper forwards default, solo, joint and native status without legacy fallback", () => {
  const dir = fixture();
  const outer = mkdtempSync(join(tmpdir(), "dev021-outer-"));
  writeFileSync(
    join(outer, "package.json"),
    readFileSync(join(root, "config/dev-139/local-outer-package.json")),
  );
  const actualOuter=join(root,'../package.json');
  if(existsSync(actualOuter)){
    const actual=JSON.parse(readFileSync(actualOuter,'utf8'));
    if(actual.name==='projed-local-entry')assert.deepEqual(actual,JSON.parse(readFileSync(join(outer,'package.json'),'utf8')));
  }
  fsForOuter.cpSync(dir, join(outer, "ProJED"), { recursive: true });
  try {
    for (const input of [[], ["solo"], ["joint"]]) {
      const output = npmControl(outer, ...input);
      const marker = output
        .split(/\r?\n/)
        .find((line) => line.startsWith("STUB_HOST:"));
      assert.ok(marker, output);
      assert.deepEqual(
        JSON.parse(marker.slice("STUB_HOST:".length)).args,
        input.includes("joint") ? ["--integrated"] : [],
      );
    }
    for (const action of ["--status", "--stop"]) {
      for (const mode of ["solo", "joint"])
        assert.equal(receipt(npmControl(outer, mode, action)).state, "stopped");
    }
  } finally {
    rmSync(outer, { recursive: true, force: true });
    rmSync(dir, { recursive: true, force: true });
  }
});
import * as fsForOuter from "node:fs";

const batNames = {
  start: "啟動本系統.bat",
  stop: "停止本系統.bat",
  status: "查看本系統狀態.bat",
};

test("actual canonical npm flag commands dispatch control without spawning a host", () => {
  const dir = fixture();
  try {
    for (const action of ["status", "stop"]) {
      for (const mode of [undefined, "solo", "joint"]) {
        const args = [
          npmCli,
          "run",
          "dev:local",
          ...(mode ? [mode] : []),
          "--",
          "--" + action,
        ];
        const output = execFileSync(process.execPath, args, {
          cwd: dir,
          encoding: "utf8",
          windowsHide: true,
          timeout: 15000,
        });
        assert.doesNotMatch(output, /STUB_HOST:/);
        const status = receipt(output);
        assert.equal(status.state, "stopped");
        assert.equal(status.mode, mode ?? "solo");
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("real Vite survives supervisor stdin EOF and exits only after native IPC cleanup", async () => {
  // Hosted Windows TEMP may use RUNNER~1. Vite compares canonical filesystem
  // paths, so keep this real-server fixture under the qualified checkout path.
  const fixtureRoot=join(root,'output','dev021-launcher-fixtures');
  mkdirSync(fixtureRoot,{recursive:true});
  const dir = fixture(fixtureRoot);
  const marker = join(dir, "vite.cleaned");
  const viteUrl = pathToFileURL(
    join(root, "node_modules/vite/dist/node/index.js"),
  ).href;
  writeFileSync(join(dir, "index.html"), "<main>owned EOF regression</main>");
  writeFileSync(
    join(dir, host),
    `
    import {writeFileSync,realpathSync} from 'node:fs';
    const {createServer}=await import(${JSON.stringify(viteUrl)});
    const root=realpathSync(process.cwd());
    const vite=await createServer({root,configFile:false,envFile:false,server:{fs:{allow:[root]},host:'127.0.0.1',port:0,strictPort:true,open:false}});
    await vite.listen();
    let closing=false;
    async function close(){if(closing)return;closing=true;await vite.close();writeFileSync(${JSON.stringify(marker)},'native cleanup');process.exit(0);}
    process.on('message',m=>{if(m==='shutdown')void close();});
    process.stdin.on('data',d=>{if(d.toString().trim()==='stop')void close();});
    console.log('VITE_READY:http://127.0.0.1:'+vite.httpServer.address().port);
  `,
  );
  const child = fork(join(dir, "scripts/dev-local.mjs"), ["solo"], {
    cwd: dir,
    silent: true,
    windowsHide: true,
    env: { ...process.env, CI: "false" },
  });
  const exited = once(child, "exit");
  let output = "",
    errors = "";
  child.stderr.on("data", (d) => {
    errors += d;
  });
  try {
    const origin = await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(Error("Vite not ready: " + errors)),
        15000,
      );
      child.stdout.on("data", (d) => {
        output += d;
        const m = output.match(/VITE_READY:(http:\/\/127\.0\.0\.1:\d+)/);
        if (m) {
          clearTimeout(timer);
          resolve(m[1]);
        }
      });
      child.once("exit", (code) => {
        clearTimeout(timer);
        reject(Error("Vite exited " + code + ": " + errors));
      });
    });
    child.stdin.end();
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.equal(
      child.exitCode,
      null,
      "inherited stdin EOF must not exit the Vite process",
    );
    const response = await fetch(origin);
    const body=await response.text();
    assert.equal(response.status, 200,body);
    assert.match(body, /owned EOF regression/);
    assert.equal(receipt(npmControl(dir, "solo", "--status")).state, "running");
    child.send("shutdown");
    const [code] = await exited;
    assert.equal(code, 0, errors);
    assert.equal(readFileSync(marker, "utf8"), "native cleanup");
    await assert.rejects(fetch(origin));
  } finally {
    await finishFixture({ child, exited });
    rmSync(dir, { recursive: true, force: true });
  }
});
