/* global self */
// Serialized into the exact target worker. A client inventory is origin scoped;
// unrelated origins have independent workers, stores and update decisions.
export function installSafePwaUpdateWorker(targetVersion) {
  const type = 'PROJED_PWA_SAFE_UPDATE_V1';
  let running = null;
  const list = async () => (await self.clients.matchAll({ type: 'window', includeUncontrolled: true }))
    .filter(client => client.url.startsWith(self.registration.scope));
  const ids = clients => clients.map(client => client.id + '\0' + client.url).sort().join('\n');
  self.addEventListener('message', event => {
    const message = event.data;
    if (message?.type !== type) return;
    if (message.phase === 'abort' && running?.roundId === message.roundId) {
      running.cancelled = true;
      return;
    }
    const port = event.ports?.[0];
    if (message.phase !== 'request' || !port || running || message.targetVersion !== targetVersion
      || typeof message.roundId !== 'string' || message.roundId.length > 128 || !event.source?.id) {
      port?.postMessage({ type, phase: 'result', ok: false });
      return;
    }
    const round = { roundId: message.roundId, cancelled: false };
    running = round;
    event.waitUntil((async () => {
      let clients = [];
      const expiresAt = Date.now() + 8000;
      const base = { type, roundId: round.roundId, targetVersion, expiresAt };
      const ask = (client, phase) => new Promise(resolve => {
        const channel = new MessageChannel();
        const timer = setTimeout(() => finish(false), Math.min(2000, Math.max(0, expiresAt - Date.now())));
        const finish = ok => { clearTimeout(timer); channel.port1.close(); resolve(ok); };
        channel.port1.onmessage = response => {
          const reply = response.data;
          finish(reply?.type === type && reply.phase === phase && reply.roundId === round.roundId
            && reply.targetVersion === targetVersion && reply.ok === true && !round.cancelled && Date.now() < expiresAt);
        };
        try { client.postMessage({ ...base, phase }, [channel.port2]); } catch { finish(false); }
      });
      try {
        clients = await list();
        if (!clients.some(client => client.id === event.source.id)) return;
        const census = ids(clients);
        if (!(await Promise.all(clients.map(client => ask(client, 'prepare')))).every(Boolean)) return;
        if (round.cancelled || ids(await list()) !== census) return;
        // Metadata is checked by the worker as well as by the initiating page.
        // An old target worker cannot grant adoption of an unrelated publication.
        const response = await fetch('/app-shell-meta.json?auto=' + encodeURIComponent(round.roundId),
          { cache: 'no-store', signal: AbortSignal.timeout(2000) });
        if (!response.ok || (await response.json()).version !== targetVersion) return;
        if (!(await Promise.all(clients.map(client => ask(client, 'commit')))).every(Boolean)) return;
        if (round.cancelled || Date.now() >= expiresAt || ids(await list()) !== census) return;
        // No clientsClaim/cache deletion. Other documents keep their exact pin;
        // only the visible initiator may navigate after its final local readback.
        await self.skipWaiting();
        if (round.cancelled || Date.now() >= expiresAt || ids(await list()) !== census) return;
        port.postMessage({ ...base, phase: 'result', ok: true });
      } catch { /* Offline, stale inventories and unknown clients fail closed. */ }
      finally {
        for (const client of clients) {
          try { client.postMessage({ ...base, phase: 'release' }); } catch { /* A closed tab cannot hold the round. */ }
        }
        try { port.postMessage({ ...base, phase: 'done' }); } catch { /* Initiator closed. */ }
        port.close();
        if (running === round) running = null;
      }
    })());
  });
}

export const createSafePwaUpdateSource = version => `(${installSafePwaUpdateWorker.toString()})(${JSON.stringify(version)});\n`;
