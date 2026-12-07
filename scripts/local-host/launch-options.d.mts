export function localHostOptions(args: string[], env: {
  PROJED_LOCAL_PORT?: string;
  PROJED_LOCAL_PORTAL_BINDING?: string;
}): {
  mode: 'integrated' | 'standalone';
  port: number;
  origin: string;
  portalBinding: string;
};
