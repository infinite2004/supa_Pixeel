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
const input={charmLabel:'QA Bot',animation:'drift',bitmapRle:'synthetic',enclosure:{},quantity:1,paymentMethod:'cod',customerName:'Test Person',customerEmail:'qa@example.test',phone:'5550100100',city:'Test City',postalCode:'10001',address:'123 Test Street'};
async function bundle(file,name,enabled){
 await esbuild.build({absWorkingDir:path,entryPoints:[file],outfile:pathModule.join(temp,name+'.cjs'),bundle:true,platform:'node',format:'cjs',plugins:[resolveMock],define:{'import.meta.env.VITE_ENABLE_LIVE_ORDERS': JSON.stringify(enabled)}});
 return require(pathModule.join(temp,name+'.cjs'));
}
(async()=>{
 let inserts=0;
 let dbError={message:'offline'};
 globalThis.__supabase={auth:{getUser: async()=>({data:{user:null},error:{name:'AuthSessionMissingError'}})},from:(table)=>({insert:async(p)=>{assert.equal(table,'orders');assert.equal(p.user_id,null);assert.match(p.order_code,/^SPX-[A-F0-9]{6}$/);assert.equal(p.total_cents,10000);inserts++;return {error:dbError}}})};
 const off=await bundle('src/services/orderService.ts','px-order-off','false');
 await assert.rejects(off.submitKeychainOrder(input),/not open|aren’t open/);assert.equal(inserts,0);
 const on=await bundle('src/services/orderService.ts','px-order-on','true');
 assert.deepEqual([1,2].map(q=>on.calculateOrderTotals(q).totalCents),[10000,20000]);
 await assert.rejects(on.submitKeychainOrder({...input,quantity:2}),/one charm/);assert.equal(inserts,0);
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
 const pixels=Uint8Array.from({length:8192},(_,i)=>i%7===0?1:0);
 const shell={finish:'clear-dev',silhouette:'beveled',lanyardMount:'top-loop',buttonAccent:'orange',showScrews:true,engraving:'QA'};
 for(const label of ['Miso.v1','QA...Bot.','Miso 🐈','Café 星',"Kaiju! (artist’s #2)"]) {
   const encoded=png.encodeCharmPayload(pixels,'bounce',label,shell);
   assert.match(encoded,/^[A-Za-z0-9._~%-]+$/);
   for(const sample of [encoded,encoded.replace(/%2E/g,'.')]) {
     const roundTrip=png.decodeCharmPayload(sample);
     assert.equal(roundTrip.label,label);assert.equal(roundTrip.animation,'bounce');
     assert.deepEqual(roundTrip.buffer,pixels);assert.equal(roundTrip.enclosure.engraving,'QA');
   }
 }
 const old=png.encodeCharmPayload(pixels,'drift','Legacy Charm');
 assert.deepEqual(png.decodeCharmPayload(old).buffer,pixels);
 assert.equal(png.decodeCharmPayload(old.slice(0,-6)),null);
 assert.equal(png.decodeCharmPayload('3'+old.slice(1)),null);
 assert.equal(png.decodeCharmPayload(old+'~'),null);
 const hw=await bundle('src/services/hardwareBridge.ts','px-hardware','false');
 assert.match(hw.formatArduinoHeader(pixels,'2 Cats','bounce'),/uint8_t SUPA_PIXEL_2_CATS_BITMAP\[1024\]/);
 const frame=hw.buildKeychainPacket(pixels,'bounce');
 assert.equal(frame.length,1028);assert.equal(frame[2],2);
 assert.equal(frame.at(-1),frame.slice(2,-1).reduce((checksum,byte)=>checksum^byte,0));
 console.log('PASS: new and legacy dotted share links; Unicode; bitmap and shell round-trip; Arduino symbol and transfer packet.');
 console.log('PASS: checkout gate; pricing; failed insert (no receipt or retry); persisted insert and reduced browser receipt; PNG signature; invalid PNG rejection.');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(temp,{recursive:true,force:true}));
