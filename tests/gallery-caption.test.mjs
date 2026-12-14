import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('caption migration preserves pre-existing visibility and constrains length', async()=>{
  const module = process.env.PGLITE_MODULE || '@electric-sql/pglite';
  const { PGlite } = await import(module);
  const db=new PGlite();
  try{
    await db.exec("create table public.charms (id text primary key, is_public boolean not null default false); insert into charms values ('private',false),('public',true);");
    const migration=await readFile(new URL('../supabase/migrations/009_gallery_caption.sql',import.meta.url),'utf8');
    await db.exec(migration);
    const {rows}=await db.query('select * from charms order by id');
    assert.deepEqual(rows,[{id:'private',is_public:false,caption:null},{id:'public',is_public:true,caption:null}]);
    await db.query('update charms set caption=$1 where id=$2',['😀'.repeat(280),'public']);
    await assert.rejects(db.query('update charms set caption=$1 where id=$2',['😀'.repeat(281),'public']),/charms_caption_length_check/);
  }finally{await db.close();}
});
