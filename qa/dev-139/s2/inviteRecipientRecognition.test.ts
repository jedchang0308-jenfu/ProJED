import assert from 'node:assert/strict';
import test from 'node:test';
import { CollaborationWriteRepository } from '../../../server/collaborationWrite.js';
import type { ActorQueryPort } from '../../../server/actorTransaction.js';

const recipient = 'member@example.invalid';
const id = '11111111-1111-4111-8111-111111111111';
function letter(email: string | null, status = 'pending', expires = Date.now()+60000, detail = true) {
  const port = { query: async (sql: string) => {
    assert.match(sql.trim(), /^SELECT/);
    if (sql.includes('projed_core.profiles')) return {rows:[{id,email}]};
    assert.match(sql, /board_invites/);
    return {rows:[{id, email:recipient, status, expires_at_ms:String(expires), invitation_message:'Hello'}]};
  }} as unknown as ActorQueryPort;
  return new CollaborationWriteRepository().inviteStatus(port, undefined, id, detail);
}
test('only the matching inbox letter confirms the recipient, without changing membership', async () => {
  assert.equal((await letter(recipient.toUpperCase())).recipientEmail, recipient);
  assert.deepEqual(await letter(recipient,'pending',Date.now()+60000,false), {status:'pending'});
  assert.deepEqual(await letter(recipient,'revoked'),{status:'revoked'});
  assert.deepEqual(await letter(recipient,'pending',1),{status:'expired'});
  for (const email of [null,'other@example.invalid']) await assert.rejects(letter(email),{code:'ACCESS_DENIED'});
});
