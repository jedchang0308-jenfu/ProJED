import { execFileSync } from 'node:child_process';

// Cover the native cold start (60s), readiness readback and bounded cleanup.
export const DATA_SERVICE_CLI_TIMEOUT_MS = 180_000;

export function runDataServiceCli(cli, args) {
  return execFileSync(process.execPath, [cli, ...args], {
    windowsHide: true,
    encoding: 'utf8',
    timeout: DATA_SERVICE_CLI_TIMEOUT_MS,
  });
}
