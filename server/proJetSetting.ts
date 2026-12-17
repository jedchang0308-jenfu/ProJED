import { KernelError } from './errors.js';

// Read both spellings during the rolling upgrade. Never copy secret values into logs.
export function proJetSetting(env: NodeJS.ProcessEnv, suffix: string): string | undefined {
  const current = env['PROJET_' + suffix];
  const legacy = env['PROJED_' + suffix];
  if (current !== undefined && legacy !== undefined && current !== legacy) {
    throw new KernelError('CONFIG_INVALID', 'Conflicting ProJet configuration for ' + suffix);
  }
  return current ?? legacy;
}
