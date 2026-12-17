// Run with a local Playwright installation, in a fresh browser context only.
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)(process.env.DEV148_PLAYWRIGHT || 'playwright');
const { outputFiles } = await build({stdin:{contents:`
    export * from './src/services/proJetDraftStorage.ts';
    export * from './src/services/meetingDraftRecoveryService.ts';
    export * from './src/features/meetingTaskResolution/meetingAudioOutbox.ts';
    export * from './src/features/meetingTaskResolution/meetingCaptureBinding.ts';
  `,resolveDir:process.cwd()},
  bundle:true, write:false, format:'iife', globalName:'storage'});
const browser = await chromium.launch({headless:true, executablePath:process.env.DEV148_CHROMIUM});
try {
  const page = await browser.newPage();
  await page.route('**/*', r => r.fulfill({status:200,contentType:'text/html',body:'<html></html>'}));
  await page.addInitScript({content:outputFiles[0].text+";window.storage=storage;"});
  await page.goto('https://integration.invalid/');
  await page.evaluate(async () => {
    const api = window.storage;
    const uuid = crypto.randomUUID();
    const scope = {accountId:'alice', tenantId:uuid,projectId:uuid,recordId:uuid,captureId:uuid,sourceVersion:1};
    const manifest = {segmentId:uuid,segmentIndex:1,epoch:1,startOffsetMs:0,endOffsetMs:1,
      overlapMs:0,gapBeforeMs:0,mime:'audio/webm',bytes:3,uploadState:'pending'};
    async function seed(name, store, keyPath, row) {
      await new Promise((ok,fail) => {
        const open = indexedDB.open(name,1);
        open.onupgradeneeded = () => open.result.createObjectStore(store,{keyPath}).add(row);
        open.onsuccess = () => { open.result.close(); ok(); };
        open.onerror = () => fail(open.error);
      });
    }
    await seed('projed-dev123-meeting-audio','segments','key',{
      key:api.meetingAudioSegmentOutboxKey(scope,uuid),scope,manifest,blob:new Blob(['abc'],{type:'audio/webm'})});
    const [segment] = await api.listMeetingAudioSegments(scope);
    if(await segment.blob.text()!=='abc'||(await api.listMeetingAudioSegments({...scope,accountId:'bob'})).length)
      throw Error('outbox scoping');
    const scopeKey='alice:w:b:meeting';
    await seed('projed-draft-recovery','meeting-drafts','scopeKey',{scopeKey,schemaVersion:1,
      draftId:'meeting',ownerUserId:'alice',workspaceId:'w',boardId:'b',savedAt:Date.now(),localSignature:'mine',
      draft:{type:'meeting'},meetingActivities:[],appendedMeetingActivityIds:[]});
    if((await api.loadMeetingDraftSnapshot(scopeKey))?.localSignature!=='mine') throw Error('missing meeting');
    if(!await api.clearMeetingDraftRecoveryForUser('alice') || await api.loadMeetingDraftSnapshot(scopeKey)) throw Error('logout cleanup');
  });
  console.log('PASS app recovery, logout and audio scope');
  for (const mode of ['normal','blocked','quota','lowspace','interrupt','conflict']) {
    await page.goto('https://' + mode + '.invalid/');
    const result = await page.evaluate(async mode => {
      const {openProJetDrafts, draftStores} = window.storage;
      function check(value, msg) { if (!value) throw Error(msg); }
      function wait(req) {
        return new Promise((ok, bad) => {
          req.onsuccess=()=>ok(req.result);
          req.onerror=()=>bad(req.error);
        });
      }
      for (const [name, spec] of Object.entries(draftStores)) {
        const old = name.replace('projet-', 'projed-');
        const seed = indexedDB.open(old,1);
        seed.onupgradeneeded=()=>{
          for (const [key, keyPath] of Object.entries(spec)) {
            const s=seed.result.createObjectStore(key,{keyPath});
            for (const id of ['a','b']) {
              const row = { [keyPath]:id, accountId:id, text:'保留 ProJED', unknown:true, revision:23 };
              if (key==='segments') row.blob = new Blob([new Uint8Array(131073),id],{type:'audio/webm'});
              s.add(row);
            }
          }
        };
        const source=await wait(seed);
        const reject = async () => {
          try { (await openProJetDrafts(name)).close(); } catch { return; }
          throw Error('expected refusal '+mode);
        };
        if (mode==='blocked') await reject();
        source.close();
        if (mode==='lowspace') {
          const transaction=IDBDatabase.prototype.transaction;
          IDBDatabase.prototype.transaction=function(...args) {
            if(this.name===name && args[1]==='readwrite') throw new DOMException('full','QuotaExceededError');
            return transaction.apply(this,args);
          };
          try {
            const fallback=await window.storage.openDraftStorage(name);
            check(fallback.name===old,'failed to retain legacy when out of quota');
            fallback.close();
          } finally {IDBDatabase.prototype.transaction=transaction;}
        }
        if (mode==='conflict') {
          const create=indexedDB.open(name,1);
          create.onupgradeneeded=()=>{
            for (const [key,keyPath] of Object.entries(spec))
              create.result.createObjectStore(key,{keyPath}).add({[keyPath]:'a',text:'other'});
            create.result.createObjectStore('__projet_cutover');
          };
          (await wait(create)).close();
          await reject();
          const preserved=await wait(indexedDB.open(old,1));
          preserved.close();
          const other=await wait(indexedDB.open(name));
          const s=Object.keys(spec)[0];
          check((await wait(other.transaction(s).objectStore(s).get('a'))).text==='other','target overwritten');
          other.close();
          continue;
        }
        if (mode==='quota'||mode==='interrupt') {
          const add=IDBObjectStore.prototype.add;
          IDBObjectStore.prototype.add=function(...args) {
            if ((mode==='quota' && this.transaction.db.name===name && args[0]?.accountId==='b')
              || (mode==='interrupt' && this.transaction.db.name===old && this.name==='__projet_cutover')) {
              this.transaction.abort();
              throw new DOMException('injected','QuotaExceededError');
            }
            return add.apply(this,args);
          };
          try { await reject(); } finally { IDBObjectStore.prototype.add=add; }
          (await wait(indexedDB.open(old,1))).close();
          if (mode==='interrupt') {
            const transaction=IDBDatabase.prototype.transaction;
            IDBDatabase.prototype.transaction=function(...args) {
              if(this.name===name && args[1]==='readwrite') throw new DOMException('full','QuotaExceededError');
              return transaction.apply(this,args);
            };
            let failed=false;
            try { (await window.storage.openDraftStorage(name)).close(); }
            catch (error) { failed=error.message==='PROJET_DRAFT_MIGRATION_INCOMPLETE'; }
            finally { IDBDatabase.prototype.transaction=transaction; }
            check(failed,'must not write legacy after staging');
          }
        }
        const [a,b] = await Promise.all([openProJetDrafts(name),openProJetDrafts(name)]);
        b.close();
        for(const key of Object.keys(spec)) {
          const rows=await wait(a.transaction(key).objectStore(key).getAll());
          check(rows.length===2 && rows[1].accountId==='b' && rows[0].unknown && rows[1].text==='保留 ProJED','content');
          if(key==='segments') check((await rows[1].blob.slice(-1).text())==='b' && rows[0].blob.size===131074,'audio');
          const tx=a.transaction(key,'readwrite');
          tx.objectStore(key).delete('a');
          await new Promise((ok,bad)=>{tx.oncomplete=ok;tx.onabort=bad;});
        }
        a.close();
        const again=await openProJetDrafts(name);
        for(const key of Object.keys(spec)) check(await wait(again.transaction(key).objectStore(key).count())===1,'resurrection');
        again.close();
      }
      return true;
    },mode);
    assert.equal(result,true);
    console.log('PASS',mode);
  }
} finally { await browser.close(); }
