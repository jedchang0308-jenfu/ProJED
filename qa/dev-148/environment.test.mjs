import test from 'node:test';
import assert from 'node:assert/strict';
import { proJetSetting } from '../../server/proJetSetting.ts';
import { loadRuntimeConfig } from '../../server/config.ts';

test('new, legacy and identical dual settings agree without changing the source', () => {
  for (const suffix of ['AI_ENABLED', 'AI_PLATFORM_ORIGIN', 'AI_PLATFORM_SERVICE_EMAIL', 'AI_PLATFORM_SERVICE_SUBJECT', 'APP_ENTRY', 'DATABASE_URL', 'ENV', 'EXTERNAL_INVITATION_ORIGIN', 'MAIN_ADDITIONAL_PUBLIC_ORIGINS', 'MAIN_PUBLIC_ORIGIN', 'MEETING_AUDIO_BUCKET', 'ORIGIN_SWITCH_CAMPAIGN', 'PUBLIC_APP_URL', 'QUICK_ADDITIONAL_PUBLIC_ORIGINS', 'QUICK_PUBLIC_ORIGIN', 'RELEASE_ID', 'REMEMBERED_DEVICE_ENABLED', 'RUNTIME_BINDING_FILE', 'RUNTIME_BINDING_JSON', 'RUNTIME_MODE', 'SOURCE_PROFILE', 'SSO_BROKER_ORIGIN']) {
    const legacy = {['PROJED_' + suffix]: 'a'};
    const current = {['PROJET_' + suffix]: 'a'};
    for (const env of [legacy, current, {...legacy,...current}]) {
      assert.equal(proJetSetting(Object.freeze(env), suffix), 'a');
    }
    assert.throws(() => proJetSetting({...legacy,['PROJET_' + suffix]: ''}, suffix));
    assert.equal(proJetSetting({}, suffix), undefined);
  }
});

test('mixed configuration fails without disclosing values', () => {
  assert.throws(() => loadRuntimeConfig({PROJED_ENV:'managed', PROJET_ENV:'disposable'}),
    e => e.code === 'CONFIG_INVALID' && /Conflicting/.test(e.message) && !/managed|disposable/.test(e.message));
  assert.throws(() => proJetSetting({PROJET_DATABASE_URL:'one',PROJED_DATABASE_URL:'two'},'DATABASE_URL'),
    e => !/one|two/.test(e.message));
});
