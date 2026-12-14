import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {pathToFileURL} from 'node:url';

const moduleUrl = process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : '@electric-sql/pglite';
const { PGlite } = await import(moduleUrl);

test('private requests are free, deduplicated, and only approvals use capacity', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create table public.first_charm_batch (id boolean primary key, committed_pieces integer not null, capacity integer not null, accepting_orders boolean not null);
      insert into public.first_charm_batch values(true,0,20,false);
      create function public.check_and_increment_rate_limit(text,text,integer,integer) returns boolean language sql as 'select true';
    `);
    await db.exec(readFileSync(new URL('../supabase/migrations/011_first_batch_requests.sql', import.meta.url), 'utf8'));
    const submit = async (email, trap='') => (await db.query(
      "select public.submit_first_charm_request($1,'Art','1.Art.QA','', $2) as result",[email,trap])).rows[0].result;
    const read = async (q) => (await db.query(q)).rows[0];
    assert.deepEqual(await read("select has_table_privilege('anon','public.first_charm_requests','SELECT') as can_read, has_table_privilege('authenticated','public.first_charm_requests','UPDATE') as can_approve"), {can_read:false, can_approve:false});
    await db.exec('set role anon');
    assert.equal(await submit('synthetic-01@example.invalid'),'received');
    assert.equal(await submit('SYNTHETIC-01@example.invalid'),'received');
    assert.equal(await submit('bot@example.invalid','https://example.invalid'),'received');
    assert.equal(await submit('bad-email'),'invalid');
    assert.deepEqual(await read('select public.first_charm_request_status() as status'), {status:{full:false}});
    for(let i=2;i<=22;i++) assert.equal(await submit('synthetic-'+i+'@example.invalid'),'received');
    await db.exec('reset role');
    assert.equal(Number((await read('select count(*) as n from public.first_charm_requests')).n),22);
    assert.equal((await read('select committed_pieces from public.first_charm_batch')).committed_pieces,0);
    await db.exec("update public.first_charm_requests set status='declined' where email='synthetic-22@example.invalid'");
    assert.equal((await read('select committed_pieces from public.first_charm_batch')).committed_pieces,0);
    for(let i=1;i<=20;i++) {
      const email='synthetic-'+(i===1?'01':i)+'@example.invalid';
      await db.query("update public.first_charm_requests set status='approved' where email=$1",[email]);
    }
    await assert.rejects(db.exec("update public.first_charm_requests set status='approved' where email='synthetic-21@example.invalid'"),/20 approvals/);
    assert.equal((await read('select committed_pieces from public.first_charm_batch')).committed_pieces,20);
    assert.deepEqual(await read("select accepting_orders from public.first_charm_batch"),{accepting_orders:false});
    assert.deepEqual(await read('select public.first_charm_request_status() as status'), {status:{full:true}});
    assert.equal(await submit('late@example.invalid'),'full');
  } finally {await db.close();}
});
