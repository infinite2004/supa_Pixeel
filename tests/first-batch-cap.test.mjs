import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {pathToFileURL} from 'node:url';

const pkg = process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : '@electric-sql/pglite';
const {PGlite} = await import(pkg);

test('first batch enforces closed state, one piece, $100, duplicate prevention and a twenty-piece ceiling', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create table public.orders (customer_email text not null, quantity integer, total_cents integer, status text);
      create function public.enforce_order_totals_and_defaults() returns trigger language plpgsql as $$begin return new; end;$$;
      create trigger enforce_order_totals_before_insert before insert on public.orders
        for each row execute function public.enforce_order_totals_and_defaults();
    `);
    await db.exec(readFileSync(new URL('../supabase/migrations/010_first_batch_cap.sql', import.meta.url), 'utf8'));
    const insert = (email,qty=1) => db.query('insert into public.orders values ($1,$2,1,null) returning total_cents,status',[email,qty]);
    const count = async () => Number((await db.query('select committed_pieces from public.first_charm_batch')).rows[0].committed_pieces);
    await assert.rejects(insert('test@example.invalid'), /closed or sold out/);
    assert.equal(await count(),0);
    await db.exec('update public.first_charm_batch set accepting_orders=true');
    await assert.rejects(insert('multiple@example.invalid',2), /one piece/);
    const result=await insert('one@example.invalid');
    assert.deepEqual(result.rows,[{total_cents:10000,status:'order_received'}]);
    await assert.rejects(insert(' One@EXAMPLE.invalid '), /duplicate key/);
    assert.equal(await count(),1);
    for(let i=2;i<=20;i++) await insert('customer'+i+'@example.invalid');
    await assert.rejects(insert('customer21@example.invalid'), /closed or sold out/);
    assert.equal(await count(),20);
    await db.query("delete from public.orders where customer_email='one@example.invalid'");
    assert.equal(await count(),20);
    assert.equal((await db.query("select has_table_privilege('authenticated','public.first_charm_batch','UPDATE') as can_write")).rows[0].can_write,false);
  } finally { await db.close(); }
});
