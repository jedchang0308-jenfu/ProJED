export function localHostOptions(args, env) {
  if (args.length > 1 || args.some(arg => arg !== '--integrated')) throw Error('Invalid local host arguments.');
  const mode = args.includes('--integrated') ? 'integrated' : 'standalone';
  const port = Number(env.PROJED_LOCAL_PORT ?? (mode === 'standalone' ? 1041 : 1040));
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Invalid local port.');
  return {mode, port, origin:`http://${mode === 'standalone' ? 'localhost' : '127.0.0.1'}:${port}`,
    portalBinding:env.PROJED_LOCAL_PORTAL_BINDING ?? '.local-host.integrated.local.json'};
}

// dotenv interprets backslash-n in quoted values, including Windows node_modules paths.
export function serializeLocalRuntimePaths(paths) {
  return Object.entries(paths).map(([key,value])=>key+'='+JSON.stringify(value.replaceAll('\\','/'))).join('\n')+'\n';
}
