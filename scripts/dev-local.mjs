import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export function invocation(args) {
  if (!args.length) return {command:'powershell.exe', args:['-NoProfile','-ExecutionPolicy','Bypass','-Command',"& './scripts/local-test-server.ps1' start; Start-Process 'microsoft-edge:http://localhost:1040/'"]};
  const [mode, ...flags] = args;
  if (!['solo', 'joint'].includes(mode) || flags.length) {
    throw Error('Use npm run dev:local [-- solo|joint]. Configure overrides in the existing private environment/binding.');
  }
  return {command:process.execPath, args:[...['--env-file-if-exists=.projed-local.env','--import','tsx','scripts/local-host/main.ts'], ...(mode === 'joint' ? ['--integrated'] : [])]};
}

// Wait for child close, including its cleanup, before acknowledging supervisor exit.
export function runInvocation(plan, parent = process) {
  return new Promise(resolve => {
    const child = spawn(plan.command, plan.args, {windowsHide:true,
      stdio:['inherit', 'inherit', 'inherit', 'ipc']});
    const message = value => { if (child.connected) child.send(value); };
    const disconnect = () => message('shutdown');
    const interrupt = () => child.kill('SIGINT');
    const terminate = () => child.kill('SIGTERM');
    parent.on('message', message);
    parent.once('disconnect', disconnect);
    parent.on('SIGINT', interrupt);
    parent.on('SIGTERM', terminate);
    let failed = false;
    child.once('error', error => { failed = true; console.error(error.message); });
    child.once('close', (code, signal) => {
      parent.off('message', message);
      parent.off('disconnect', disconnect);
      parent.off('SIGINT', interrupt);
      parent.off('SIGTERM', terminate);
      resolve(failed ? 1 : (code ?? (signal === 'SIGINT' ? 130 : 143)));
    });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { process.exitCode = await runInvocation(invocation(process.argv.slice(2))); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
  if (process.connected) process.disconnect();
}
