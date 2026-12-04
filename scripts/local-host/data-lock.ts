import { mkdir, rmdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';

/** Serialize start/stop transitions, retaining a stale lock for explicit diagnosis. */
export async function lockDataService(root: string) {
  const path = join(root,'control.lock');
  const deadline = Date.now()+10000;
  for (;;) {
    try { await mkdir(path); return () => rmdir(path); }
    catch(error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      if (Date.now() >= deadline) {
        const info = await stat(path);
        throw Error('Local data control lock is held since '+info.birthtime.toISOString());
      }
      await setTimeout(100);
    }
  }
}
