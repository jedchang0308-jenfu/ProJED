import { fork, type ForkOptions } from 'node:child_process';
import type { CentralBinding } from './central-handoff.js';

// Frontend transforms must not hold up PostgreSQL transaction callbacks.
export async function startLocalKernel(runtimeEnv: NodeJS.ProcessEnv, origin: string, central?: CentralBinding,
  entry = new URL('./kernel-child.ts', import.meta.url)) {
  const options: ForkOptions & { windowsHide: boolean } = { env: { ...process.env, ...runtimeEnv },
    execArgv: ['--import', 'tsx'], stdio: ['ignore', 'inherit', 'inherit', 'ipc'], windowsHide: true };
  const child = fork(entry, [], options);
  let expectedExit = false;
  let ready = false;
  const ownerDisconnected = () => { void shutdown().catch(() => { process.exitCode = 1; }); };
  process.once('disconnect', ownerDisconnected);
  const closed = new Promise<void>(resolve => child.once('close', () => {
    process.off('disconnect', ownerDisconnected);
    resolve();
  }));
  // The native host owns its child, never an unrelated listener or PID.
  async function shutdown() {
    expectedExit = true;
    if (child.connected) child.send({ type: 'shutdown' }, () => {});
    await closed;
  }
  const address = await new Promise<{ host: string; port: number }>((resolve, reject) => {
    const timeout = setTimeout(() => {
      expectedExit = true;
      child.kill();
      reject(new Error('Local native kernel startup timeout.'));
    }, 30000);
    child.once('error', error => { clearTimeout(timeout); reject(error); });
    child.once('exit', (code, signal) => {
      clearTimeout(timeout);
      if (!ready) reject(new Error(`Local native kernel exited before ready (${code ?? signal}).`));
      else if (!expectedExit) {
        console.error('Local native kernel exited unexpectedly.');
        process.kill(process.pid, 'SIGTERM');
      }
    });
    child.on('message', value => {
      const message = value as { type?: string; host?: string; port?: number };
      if (message.type !== 'ready' || ready) return;
      if (message.host !== '127.0.0.1' || !Number.isInteger(message.port) || message.port! < 1 || message.port! > 65535) return;
      clearTimeout(timeout);
      ready = true;
      resolve({ host: message.host, port: message.port! });
    });
    child.send({ type: 'start', origin, central }, error => {
      if (error) { clearTimeout(timeout); reject(error); }
    });
  }).catch(async error => { await shutdown(); throw error; });
  return { address, shutdown, pid: child.pid };
}
