import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const script=readFileSync(new URL('../web/sw.js',import.meta.url),'utf8');
test('offline copies migrate, commit last and survive failed publications and restarts',async()=>{
  const home='https://example.org/map/',manifest=home+'data/manifest.json',fixed=home+'data/map.1234567890.gz';
  const files=new Map([[home,'<script src="app.js"></script>'],[manifest,JSON.stringify({files:{network:'map.1234567890.gz'}})],
    [home+'app.js','first'],[home+'icons/icon-192.png','icon'],[fixed,'map']]);
  const other='railview:https://example.org/game/:1',all=new Map([[other,new Map()],['railview',new Map(files)]]);
  let fail,lists=0,opens=0,requests=[],listeners;
  const caches={
    keys(){lists++;return [...all.keys()];},has:name=>all.has(name),delete:name=>all.delete(name),
    match(url,{cacheName}){const body=all.get(cacheName)?.get(url);if(body!==undefined)return new Response(body);},
    open(name){
      opens++;
      const rows=new Map();all.set(name,rows);
      return {async put(url,response){
        if(url===fail)throw Error('quota');
        rows.set(url,await response.text());
      }};
    }
  };
  function restart(){
    listeners={};
    runInNewContext(script,{URL,Response,crypto,caches,setTimeout,clearTimeout,
      self:{location:home+'sw.js',addEventListener(type,fn){listeners[type]=fn;}},
      async fetch(url){
        requests.push(url);
        if(fail==='offline'||fail==='network'&&url===home+'app.js'||!files.has(url))throw Error('offline');
        return new Response(files.get(url));
      }});
  }
  async function refresh(){
    let task,ready;requests=[];
    listeners.message({data:'refresh',waitUntil(value){task=value;},source:{postMessage(data){ready=data.ready;}}});
    await task;return ready;
  }
  async function read(url){
    let result;
    listeners.fetch({request:{method:'GET',url,mode:url===home?'navigate':'cors'},respondWith(value){result=value;}});
    return (await result).text();
  }
  restart();fail='offline';
  assert.equal(await read(home),files.get(home));
  fail=null;assert.equal(await refresh(),true);
  assert.deepEqual(requests,[home,manifest]);
  assert.equal(all.has('railview'),false);
  const old=[...all.keys()].at(-1),original=all.get(old);
  assert.equal([...original.keys()].at(-1),home+'.complete');
  assert.equal(await refresh(),true);
  assert.equal(opens,1);
  files.set(home,'new '+files.get(home));files.set(home+'app.js','second');
  for(fail of [manifest,home+'.complete','network','offline']){
    assert.equal(await refresh(),true);
    assert.deepEqual([...all.keys()],[other,old]);
    restart();fail='offline';
    assert.equal(await read(home),original.get(home));
    const before=lists;
    assert.equal(await read(home+'app.js'),'first');
    assert.equal(await read(fixed),'map');
    assert.equal(lists,before);
  }
  fail=null;assert.equal(await refresh(),true);
  assert.ok(!requests.includes(fixed));
  assert.ok(all.has(other)&&!all.has(old));
  assert.equal(all.size,2);
  restart();fail='offline';
  assert.equal(await read(home+'app.js'),'second');
  assert.equal(await read(home),files.get(home));
  const latest=[...all.keys()].at(-1);
  all.get(latest).delete(fixed);
  fail=null;assert.equal(await refresh(),true);
  assert.ok(requests.includes(fixed));
  assert.ok(!all.has(latest));
  fail='offline';assert.equal(await read(fixed),'map');
});
