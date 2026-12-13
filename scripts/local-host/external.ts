import { startLocalKernel } from './kernel-process.js';
import { readFileSync } from 'node:fs';
import { runDataServiceCli } from './data-service-cli.mjs';
import { createHash } from 'node:crypto';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { createServer as createViteServer } from 'vite';
import { loadRuntimeConfig } from '../../server/config.js';
import type { CentralBinding } from './central-handoff.js';

/** Consume an owner-prepared loopback database without bootstrap or lifecycle ownership. */
export async function startExternalHost(envFile: string, origin: string, port: number, central?: CentralBinding) {
  const supplied = JSON.parse(readFileSync(envFile,'utf8'));
  const dataBinding = process.env.PROJED_LOCAL_DATA_SERVICE_BINDING;
  const cli = process.env.PROJED_LOCAL_DATA_SERVICE_CLI ?? (dataBinding
    ? resolve('output/local-host/tools/node_modules/@jenfu/local-data-service/cli.mjs') : undefined);
  if (Boolean(cli) !== Boolean(dataBinding) || cli && (!isAbsolute(cli) || !isAbsolute(dataBinding!))) {
    throw Error('Provide the installed data-service CLI and absolute binding together.');
  }
  if (cli) {
    const installed = JSON.parse(readFileSync(join(dirname(cli),'package.json'),'utf8'));
    if (installed.name !== '@jenfu/local-data-service' || installed.version !== '1.0.1') {
      throw Error('Install the pinned local data-service 1.0.1 artifact before acquiring a lease.');
    }
  }
  const consumer = 'projed:'+(central ? 'integrated:' : 'standalone:')+
    createHash('sha256').update(process.cwd()).digest('hex').slice(0,16);
  const baseArgs = cli ? [cli,'--binding',dataBinding!,'--consumer',consumer,'--worktree',process.cwd()] : [];
  const config = loadRuntimeConfig({...supplied,PROJED_ENV:'disposable',PROJED_APP_ENTRY:'main',PORT:'0'});
  if (config.host !== '127.0.0.1' || process.env.K_SERVICE || process.env.K_REVISION) throw Error('External local runtime must remain loopback.');
  const demand = cli ? JSON.parse(runDataServiceCli(baseArgs[0]!,['acquire',...baseArgs.slice(1)])) : undefined;
  const releaseDemand = () => {
    if (demand) runDataServiceCli(baseArgs[0]!,['release',...baseArgs.slice(1),'--lease',demand.lease]);
  };
  if (demand && (demand.port !== config.binding.databasePort
    || !['127.0.0.1','localhost'].includes(demand.host))) {
    releaseDemand();
    throw Error('Data-service lease does not match the runtime database binding.');
  }
  let cleanupVite: (() => Promise<void>) | undefined;
  let cleanupHttp: (() => Promise<void>) | undefined;
  try {
    const http = await startLocalKernel({...supplied,PROJED_ENV:'disposable',PROJED_APP_ENTRY:'main',PORT:'0'},origin,central);
    cleanupHttp = http.shutdown;
    const address = http.address;
    process.env.VITE_DATA_BACKEND = 'http';
    process.env.VITE_PROJED_LOCAL_HOST = 'true';
    const vite = await createViteServer({server:{host:'127.0.0.1',port,strictPort:true,open:false,
      proxy:{'/api':{target:`http://127.0.0.1:${address.port}`,changeOrigin:false},
        '/health':{target:`http://127.0.0.1:${address.port}`,changeOrigin:false}}}});
    cleanupVite = () => vite.close();
    await vite.listen();
    console.log(JSON.stringify({event:'local-host-ready',origin,mode:central ? 'integrated' : 'standalone',
      worktree:process.cwd(),pid:process.pid,dataService:'external'}));
    let closing = false;
    async function close() {
      if (closing) return;
      closing = true;
      await vite.close();
      await http.shutdown();
      releaseDemand();
      console.log(JSON.stringify({event:'local-host-stopped',dataService:'external'}));
      process.exit(0);
    }
    process.on('SIGINT',close);
    process.on('SIGTERM',close);
    process.once('disconnect',close);
    process.on('message',message => { if (message === 'shutdown') void close(); });
    process.stdin.on('data',data => {if (data.toString().trim() === 'stop') void close();});
  } catch(error) {
    await cleanupVite?.().catch(() => undefined);
    await cleanupHttp?.().catch(() => undefined);
    releaseDemand();
    throw error;
  }
}
