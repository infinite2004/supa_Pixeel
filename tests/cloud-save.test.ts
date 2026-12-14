import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalizeSupabaseUrl,isSafeBrowserKey} from '../src/lib/supabase';
const origin='https://fixture.supabase.co';
const jwt=(role:string,ref='fixture')=>'e30.'+Buffer.from(JSON.stringify({role,iss:'supabase',ref})).toString('base64url')+'.fixture';
test('only supported origins and publishable browser key types',()=>{
  assert.equal(normalizeSupabaseUrl(origin+'/rest/v1/'),origin);
  for(const url of ['http://fixture.supabase.co','https://fixture.supabase.co.example.test',origin+'/auth/v1',origin+'/?token=fixture','https://user@fixture.supabase.co']) assert.equal(normalizeSupabaseUrl(url),'');
  assert(isSafeBrowserKey(jwt('anon'),origin));
  assert(!isSafeBrowserKey(jwt('service_role'),origin));
  assert(!isSafeBrowserKey(jwt('anon','another'),origin));
  assert(!isSafeBrowserKey('sb_'+'secret_'+'a'.repeat(32),origin));
  assert(isSafeBrowserKey('sb_'+'publishable_'+'z'.repeat(32),origin));
});
test('save source has only one write and preserves complete payload; migration closes direct path',()=>{
  const source=readFileSync(new URL('../src/services/charmService.ts',import.meta.url),'utf8').split('async function attachSignedUrls')[0];
  assert.equal([...source.matchAll(/functions\.invoke/g)].length,1);
  assert.doesNotMatch(source,/\.insert\(|\.upload\(|\.remove\(/);
  for(const field of ['enclosure_spec','use_case','is_public','bitmap_rle','preview_base64']) assert(source.includes(field));
  const migration=readFileSync(new URL('../supabase/migrations/007_authoritative_charm_save.sql',import.meta.url),'utf8');
  assert.match(migration,/revoke insert, update on public\.charms/);
  assert.match(migration,/drop policy if exists "Upload PNG into own user folder"/);
});
