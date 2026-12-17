// Legacy tabs can still clear or update navigation. Until they retire, their
// key is authoritative. Mirror only navigation, never sessions or draft data.
function legacyKey(key: string) {
  if (!/^projet-last-(view|ws|board|modal)$/.test(key)) throw new Error('Unknown navigation key');
  return key.replace('projet-', 'projed-');
}

export function readNavigation(key: string, store: Storage = localStorage) {
  const legacy = legacyKey(key);
  const value = store.getItem(legacy);
  try {
    if (store.getItem(key) !== value && store.getItem(legacy) === value) {
      if (value === null) store.removeItem(key);
      else store.setItem(key, value);
    }
  } catch { /* A full quota must not hide the existing preference. */ }
  return value;
}

export function writeNavigation(key: string, value: string | null, store: Storage = localStorage) {
  const legacy = legacyKey(key);
  if (value == null) store.removeItem(legacy);
  else store.setItem(legacy, value);
  readNavigation(key, store);
}
