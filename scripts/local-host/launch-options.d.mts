export function localHostOptions(args: string[], env: Record<string, string | undefined>): {
  mode: 'integrated' | 'standalone';
  port: number;
  origin: string;
  portalBinding: string;
};
