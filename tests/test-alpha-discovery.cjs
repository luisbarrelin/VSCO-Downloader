const fs=require('fs'), vm=require('vm'),assert=require('assert/strict');
const src=fs.readFileSync(process.argv[2],'utf8');new vm.Script(src);
let batch=src.slice(src.indexOf('// Módulo independente')).replace(/\s*if\(document\.readyState==='loading'\)document\.addEventListener\('DOMContentLoaded',tick,\{once:true\}\);else tick\(\);\s*setInterval\(tick,650\);/,"globalThis.test={state,discoverAPI,discover,checkpoint,pendingIDs,queueSummary,bindUI:(v)=>{ui=v;}};");
assert(batch.includes('globalThis.test'));
function fixture(kind){
 let calls=0,scrollWrites=0,now=100000;
 const root={get scrollTop(){return 320},set scrollTop(v){scrollWrites++}};
 const photo=i=>({type:'image',image:{_id:String(i).padStart(24,'0'),site_id:123,grid_name:'fixture',perma_subdomain:'fixture',responsive_url:'im.vsco.co/fixture/'+i+'.jpg',is_video:false,width:1536,height:2048}});
 const pages=[{media:[photo(1),photo(2)],next_cursor:'next'},{media:[photo(2),photo(3),{type:'video'}],next_cursor:null}];
 const c={console,URL,Blob,TextEncoder,Uint8Array,DataView,AbortController,Map,Set,Date:{now:()=>now},window:{},location:{pathname:'/fixture/gallery',href:'https://vsco.co/fixture/gallery',origin:'https://vsco.co'},document:{scrollingElement:root},performance:{getEntriesByType:()=>[{name:'https://vsco.co/api/3.0/medias/profile?site_id=123&limit=14&cursor=&include_ads_block=true'}]},setTimeout:(fn,ms)=>{if(ms<30000){now+=ms;queueMicrotask(fn)}return 1},clearTimeout(){},setInterval(){},GM_getValue:(k,d)=>d,fetch:async u=>{let n=calls++;let page=pages[Math.min(n,1)];if(kind==='repeat')page=pages[0];if(kind==='wrong')page={media:[{...photo(1),image:{...photo(1).image,grid_name:'other',perma_subdomain:'other'}}],next_cursor:null};if(kind==='missing')page={media:[photo(1)]};if(kind==='blocked')return {status:403,ok:false};return {status:200,ok:true,url:u,json:async()=>page}}};
 vm.runInNewContext(batch,c);const t=c.test;t.state.user='fixture';t.state.done=0;t.state.skipped=0;t.bindUI({method:{value:'api'},status:{},count:{},progress:{},progressText:{},evidence:{}});return {t,calls:()=>calls,scrollWrites:()=>scrollWrites};
}
(async()=>{let f=fixture('normal');await f.t.discoverAPI();assert.equal(f.t.state.items.size,3);assert.equal(f.t.state.complete,true);assert.equal(f.t.state.pages,2);assert.equal(f.scrollWrites(),0);console.log('PASS API two pages, dedup, video exclusion, zero scroll, explicit final cursor');
 f=fixture('repeat');await assert.rejects(f.t.discoverAPI(),/Cursor/);assert.equal(f.t.state.complete,false);console.log('PASS repeated cursor rejected');
 f=fixture('wrong');await assert.rejects(f.t.discoverAPI(),/perfil atual/);assert.equal(f.t.state.items.size,0);console.log('PASS mismatched profile rejected');
 f=fixture('missing');await assert.rejects(f.t.discoverAPI(),/indicador/);console.log('PASS missing end marker rejected');
 f=fixture('blocked');await assert.rejects(f.t.discover(),/403/);assert.equal(f.calls(),1);assert.equal(f.t.state.cancel,true);console.log('PASS 403 no fallback');
})().catch(e=>{console.error(e);process.exitCode=1});