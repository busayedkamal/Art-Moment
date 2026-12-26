import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { URL } from 'node:url';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

for (const name of ['admin-store-order', 'whatsapp-api', 'customer-marketing',
  'store-return-requests', 'reward-expiry-notifications']) {
  test(`${name}: membership lookup fails closed in source`, () => {
    const source = read(`supabase/functions/${name}/index.ts`);
    assert.match(source, /auth\.getUser\(token\)/);
    assert.match(source, /if \(adminError\) throw adminError/);
    assert.match(source, /\(admins \?\? \[\]\)\.some|if \(!admins\?\.length\) return (?:null|false);/);
    assert.match(source, /!admin\.user_id && !!(?:userEmail|email)/);
  });
}

test('SQL membership requires an authenticated user and an explicit admin row', () => {
  const sql = read('supabase/migrations/202612130005_phase0_safety.sql');
  assert.match(sql, /auth\.uid\(\) is not null\s+and exists/);
  assert.doesNotMatch(sql, /not exists/i);
});

test('partial cleanup fails visibly and expired deletions can retry', () => {
  const cleanup = read('supabase/functions/print-file-cleanup/index.ts');
  assert.match(cleanup, /status\.eq\.expired,purge_reason\.eq\.draft_expired/);
  assert.match(cleanup, /failures\.length \? 500 : 200/);
});
