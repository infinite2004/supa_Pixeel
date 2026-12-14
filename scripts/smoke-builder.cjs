const fs=require('node:fs');
const os=require('node:os');
const pathModule=require('node:path');
const assert=require('node:assert/strict');
const path=pathModule.resolve(__dirname,'..');
const temp=fs.mkdtempSync(pathModule.join(os.tmpdir(),'pixel-qa-'));
const esbuild=require('esbuild');
const resolveMock={name:'mock-supabase',setup(build){
  build.onResolve({filter:/^\.\.\/lib\/supabase$/},()=>({path:'mock',namespace:'qa'}));
  build.onLoad({filter:/.*/,namespace:'qa'},()=>({contents:'export const supabase = globalThis.__supabase;',loader:'js'}));
}};
const store = new Map();
globalThis.localStorage = {getItem: k=>store.get(k)??null, setItem:(k,v)=>store.set(k,v)};
const input={charmLabel:'QA Bot',animation:'drift',bitmapRle:'synthetic',enclosure:{},quantity:2,paymentMethod:'cod',customerName:'Test Person',customerEmail:'qa@example.test',phone:'5550100100',city:'Test City',postalCode:'10001',address:'123 Test Street'};
async function bundle(file,name,enabled){
 await esbuild.build({absWorkingDir:path,entryPoints:[file],outfile:pathModule.join(temp,name+'.cjs'),bundle:true,platform:'node',format:'cjs',plugins:[resolveMock],define:{'import.meta.env.VITE_ENABLE_LIVE_ORDERS': JSON.stringify(enabled)}});
 return require(pathModule.join(temp,name+'.cjs'));
}
(async()=>{
 let inserts=0;
 let dbError={message:'offline'};
 globalThis.__supabase={auth:{getUser: async()=>({data:{user:null},error:{name:'AuthSessionMissingError'}})},from:(table)=>({insert:async(p)=>{assert.equal(table,'orders');assert.equal(p.user_id,null);assert.match(p.order_code,/^SPX-[A-F0-9]{6}$/);assert.equal(p.total_cents,5800);inserts++;return {error:dbError}}})};
 const off=await bundle('src/services/orderService.ts','px-order-off','false');
 await assert.rejects(off.submitKeychainOrder(input),/not open|aren’t open/);assert.equal(inserts,0);
 const on=await bundle('src/services/orderService.ts','px-order-on','true');
 assert.deepEqual([1,2].map(q=>on.calculateOrderTotals(q).totalCents),[3500,5800]);
 await assert.rejects(on.submitKeychainOrder(input),/could not confirm/);
 assert.equal(inserts,1);assert.equal(store.size,0);
 dbError=null;
 const order=await on.submitKeychainOrder(input);
 assert.equal(order.persistedToCloud,true); assert.equal(inserts,2);
 const saved=[...store.values()][0];assert(!saved.includes(input.customerEmail));assert(!saved.includes(input.customerName));assert(!saved.includes(input.postalCode));assert(!saved.includes(input.phone));
 const png=await bundle('src/utils/oledProcessor.ts','px-oled','false');
 const fixture='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jqJEAAAAASUVORK5CYII=';
 const blob=png.dataUrlToPngBlob(fixture);
 assert.equal(blob.type,'image/png');assert.deepEqual([...new Uint8Array(await blob.arrayBuffer()).slice(0,8)],[137,80,78,71,13,10,26,10]);
 assert.throws(()=>png.dataUrlToPngBlob('data:image/png;base64,aGVsbG8='));
 console.log('PASS: checkout gate; pricing; failed insert (no receipt or retry); persisted insert and reduced browser receipt; PNG signature; invalid PNG rejection.');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(temp,{recursive:true,force:true}));
