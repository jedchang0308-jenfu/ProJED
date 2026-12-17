import test from 'node:test';
import assert from 'node:assert/strict';
import { readNavigation, writeNavigation } from '../../src/utils/proJetPreferences.ts';

test('old tabs, new tabs, cleared preferences and full quota', () => {
  const data = new Map([['projed-last-board','old']]);
  const store = {
    getItem: k => data.get(k) ?? null,
    setItem: (k,v) => data.set(k,v),
    removeItem: k => data.delete(k),
  };
  const key = 'projet-last-board';
  assert.equal(readNavigation(key,store),'old');
  assert.equal(data.get(key),'old');
  writeNavigation(key,'new',store);
  assert.equal(data.get('projed-last-board'),'new');
  data.delete('projed-last-board');
  assert.equal(readNavigation(key,store),null);
  assert.equal(data.has(key),false);
  data.set('projed-last-board','recovered');
  assert.equal(readNavigation(key,{...store,setItem(){throw Error('quota');}}),'recovered');
  assert.throws(() => writeNavigation('projet-session','x',store));
});
