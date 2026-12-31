import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {decodeNetwork,decodeTrips,loadFile} from '../web/data.js';
import {createBorder} from '../web/geo.js';
import {createGround} from '../web/ground.js';
import {preparePlanner} from '../web/journeys.js';
import {servicesOn} from '../web/trains.js';
import {beforeRows,reflow} from '../web/motion.js';
import {fill} from '../web/dom.js';

test('bad coordinates never reach the band loop',()=>{
  for(const line of [[0,-90e6,1,1],[0,0,0,90e6],[180e6,0,1,1],[0,0,1,NaN],[0,0,1],[0,0,1,'2']])
    assert.throws(()=>decodeNetwork({b:[line],l:[],r:[]}));
  for(const y of [-Infinity,1e30,NaN])assert.throws(()=>createBorder([[0,y,1,0]]));
});

test('a truncated service column cannot silently hide trips',()=>{
  const columns=[[1],[0],[12],[],[0],[3600],[0]];
  assert.throws(()=>decodeTrips({columns},service=>service===1),/Invalid trip columns/);
});

test('startup retries invalid manifests and compressed networks',async t=>{
  const modes=[];
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    modes.push(options.cache);
    if(url.endsWith('.json'))return Response.json(modes.length===1?{}:{files:{network:'map.0000000000.gz','trips-1':'part.0000000000.gz'},editions:[]});
    if(url.endsWith('part.0000000000.gz'))return new Response(gzipSync(JSON.stringify({columns:modes.length===5?[]:Array.from({length:7},()=>[])})));
    return new Response(gzipSync(JSON.stringify(modes.length===3?{l:[],r:[]}:{b:[[0,0,1,1]],l:[],r:[]})));
  });
  await assert.rejects(loadFile('network'));
  await assert.rejects(loadFile('network'));
  const network=await loadFile('network');
  assert.equal(network.border.length,1);
  assert.equal(await loadFile('network'),network);
  assert.deepEqual(modes,['no-cache','no-cache','default','reload']);
  await assert.rejects(loadFile('trips-1'));
  await loadFile('trips-1');
  assert.deepEqual(modes.slice(-2),['default','reload']);
});

test('an evicted planner stops before starting or resuming work',async()=>{
  assert.equal(await preparePlanner([null],'2026-12-01',()=>false),undefined);
  let checks=0;
  assert.equal(await preparePlanner([],'2026-12-01',()=>++checks===1),undefined);
  assert.equal(checks,2);
});

test('service dates keep recently reused days',()=>{
  const index={services:[['2026-01-01','2026-12-31',127,{}]]},day=n=>'2026-12-0'+n;
  const first=servicesOn(index,day(1));
  for(let i=2;i<=6;i++)servicesOn(index,day(i));
  assert.equal(servicesOn(index,day(1)),first);
  servicesOn(index,day(7));
  assert.equal(index.days.size,6);
  assert.ok(index.days.has(day(1))&&!index.days.has(day(2)));
});

test('each ground sheet requests a redraw after restoration',t=>{
  const sheets=[],canvas=()=>{const sheet=Object.assign(new EventTarget(),{getContext:()=>({})});sheets.push(sheet);return sheet;};
  const world={insertBefore(){},append(){},prepend(){}};
  globalThis.document={getElementById:id=>id==='still'?canvas():world,createElement:tag=>tag==='canvas'?canvas():{}};
  t.after(()=>{delete globalThis.document;});
  let calls=0;
  createGround(()=>calls++);
  for(const sheet of sheets)sheet.dispatchEvent(new Event('contextrestored'));
  assert.equal(calls,3);
});

test('unchanged stops need no measurement and edits measure only nearby rows',t=>{
  globalThis.document={documentElement:{dataset:{}}};
  t.after(()=>{delete globalThis.document;});
  let reads=0;
  const page={offsetParent:{},contains:()=>true,parentElement:{getBoundingClientRect:()=>({top:0,bottom:400})},
    querySelectorAll:selector=>selector.startsWith('.rows')?[list]:[]};
  const list={parentElement:page,closest:()=>null,getBoundingClientRect:()=>({top:-2000,height:5000})};
  const keys=Array.from({length:100},(_,i)=>i);
  list.children=keys.map(i=>({parentElement:list,rowKey:i,signature:i,getBoundingClientRect(){
    reads++;const top=i*50-2000;return {top,bottom:top+50,height:50};
  }}));
  list.rows=new Map(list.children.map(row=>[row.rowKey,row]));
  list.firstChild=list.children[0];
  list.children.forEach((row,i)=>row.nextSibling=list.children[i+1]);
  reflow(page,()=>fill(list,keys,i=>i,i=>({signature:i})),true);
  assert.equal(reads,0);
  reflow(page,()=>beforeRows(list),true);
  assert.ok(reads>0&&reads<50);
});

test('a late 404 cannot evict files from a newer publication',async t=>{
  const {loadFile,loadManifest,renewManifest}=await import('../web/data.js?publication');
  let version=1,reads=0,finish;
  const pending=new Promise(resolve=>{finish=resolve;});
  t.mock.method(globalThis,'fetch',async url=>{
    if(url.endsWith('.json')){
      reads++;
      return Response.json({files:{network:'map.0000000000.gz',part:'part.000000000'+version+'.gz'},editions:[]});
    }
    if(url.endsWith('1.gz'))return pending;
    return new Response(gzipSync('{"ready":true}'));
  });
  await loadManifest();
  const old=loadFile('part');
  version=2;
  assert.equal(await renewManifest(),true);
  const current=await loadFile('part');
  finish(new Response(null,{status:404}));
  await assert.rejects(old,{status:404});
  assert.equal(await loadFile('part'),current);
  assert.equal(reads,2);
});

test('offline index links use the home copy and fast replies disarm the fallback',async()=>{
  const {runInNewContext}=await import('node:vm'),{readFileSync}=await import('node:fs');
  const home='https://example.org/map/',listeners={},timers=new Set(),reads=[];
  let online=false;
  runInNewContext(readFileSync(new URL('../web/sw.js',import.meta.url),'utf8'),{
    URL,Response,self:{location:home+'sw.js',addEventListener(type,fn){listeners[type]=fn;}},
    caches:{keys:async()=>['railview'],match(url){reads.push(url);return new Response('saved');}},
    fetch:async()=>{if(online==='slow')return new Promise(()=>{});if(!online)throw Error('offline');return new Response('fresh');},
    setTimeout(fn,ms){assert.equal(ms,3500);timers.add(fn);return fn;},clearTimeout(fn){timers.delete(fn);}
  });
  const navigate=async()=>{
    let reply;
    listeners.fetch({request:{method:'GET',mode:'navigate',url:home+'index.html?source=bookmark'},respondWith(value){reply=value;}});
    return (await reply).text();
  };
  assert.equal(await navigate(),'saved');
  assert.equal(timers.size,0);
  online=true;
  assert.equal(await navigate(),'fresh');
  assert.equal(timers.size,0);
  assert.deepEqual(reads,[home]);
  function get(path,cache){
    let reply;
    listeners.fetch({request:{method:'GET',url:home+path,cache},respondWith(value){reply=value;}});
    return reply;
  }
  const css=()=>get('app.css?v=abcd','reload');
  assert.equal(await (await css()).text(),'fresh');
  online=false;
  assert.equal(await (await css()).text(),'saved');
  assert.equal(await (await get('data/manifest.json','no-cache')).text(),'saved');
  assert.equal(get('data/manifest.json','no-store'),undefined);
  let result;
  await new Promise((resolve,reject)=>listeners.message({data:'refresh',source:{postMessage(data){result=data;}},waitUntil(task){task.then(resolve,reject);}}));
  assert.equal(result.ready,false);
  online='slow';
  const pending=css();
  for(const fire of timers)fire();
  assert.equal(await (await pending).text(),'saved');
  assert.equal(timers.size,0);
});

test('an offline renewal keeps the manifest already on screen',async t=>{
  const {loadManifest,renewManifest}=await import('../web/data.js?offline');
  const modes=[];
  t.mock.method(globalThis,'fetch',async (url,{cache})=>{
    modes.push(cache);
    if(cache==='no-store')throw Error('offline');
    return Response.json({files:{network:modes.length===1?'new.0000000000.gz':'old.0000000000.gz'},editions:[]});
  });
  const current=await loadManifest();
  assert.equal(await renewManifest(),false);
  assert.equal(await loadManifest(),current);
  assert.deepEqual(modes,['no-cache','no-store']);
});

test('unsafe names anywhere in a manifest stop all file requests',async t=>{
  const {loadFile}=await import('../web/data.js?paths');
  let bad;
  t.mock.method(globalThis,'fetch',async url=>{
    assert.equal(url,'data/manifest.json');
    return Response.json({files:{network:'network.1234567890.gz',other:bad},editions:[]});
  });
  for(bad of ['../other.1234567890.gz','%2fmap.1234567890.gz','map.gz','map.1234567890.gz?x',null])
    await assert.rejects(loadFile('network'),/Invalid manifest/);
});
