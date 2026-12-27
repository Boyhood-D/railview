import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync,mkdtempSync,readFileSync,readdirSync,rmSync} from 'node:fs';
import {get} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {after,before,test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {gunzipSync} from 'node:zlib';
import {compactServices,editionDays,operatingDays} from '../scripts/compact-services.mjs';
import {site} from '../scripts/serve.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const read=file=>readFileSync(join(root,file),'utf8');
const data=name=>JSON.parse(gunzipSync(readFileSync(join(root,'web/data',name+'.gz'))));
const html=read('web/index.html'),app=read('web/app.js'),editions=JSON.parse(read('web/data/editions.json'));

// app.js starts on load, so its pure functions are taken from the source by name.
function fromApp(...names){
  const sources=names.map(name=>app.match(new RegExp('^function '+name+'\\(.*?^}|^function '+name+'\\(.*}$','ms'))[0]);
  return Function(sources.join('\n')+'\nreturn {'+names+'};')();
}

test('every id used by the app exists once in the page',()=>{
  const ids=[...html.matchAll(/ id="([^"]+)"/g)].map(match=>match[1]);
  assert.equal(new Set(ids).size,ids.length);
  for(const [,id] of app.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(id),id);
});

test('local assets and the social image exist',()=>{
  const assets=[...html.matchAll(/(?:href|src)="([^":#]+)"/g)].map(match=>match[1]);
  assert.deepEqual(assets.sort(),['app.css','app.js']);
  for(const file of assets)assert.ok(existsSync(join(root,'web',file)),file);
  const image=html.match(/og:image" content="https:\/\/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/main\/([^"]+)"/)[1];
  assert.ok(existsSync(join(root,image)));
  assert.match(html,/<meta name="description" content="[^"]{50,}">/);
  assert.match(html,/<link rel="icon" href="data:image\/svg\+xml,/);
});

test('the standalone page contains everything it needs',()=>{
  const directory=mkdtempSync(join(tmpdir(),'railview-'));
  try{
    const output=join(directory,'RailView.html');
    execFileSync(process.execPath,[join(root,'scripts/bundle-web.mjs'),join(root,'web'),output]);
    const page=readFileSync(output,'utf8');
    assert.doesNotMatch(page,/fetch\('data\/|src="app\.js"|href="app\.css"/);
    assert.equal(page.match(/<script/g).length,1);
    const embedded=JSON.parse(page.match(/const embedded = (\{.*\});/)[1]);
    assert.deepEqual(Object.keys(embedded).sort(),readdirSync(join(root,'web/data')).sort());
    for(const [name,content] of Object.entries(embedded))
      assert.ok(Buffer.from(content,'base64').equals(readFileSync(join(root,'web/data',name))),name);
  }finally{rmSync(directory,{recursive:true,force:true});}
});

test('the map has a border and rail lines',()=>{
  const network=data('network');
  assert.ok(network.b.length>0&&network.r.length>3000);
  for(const line of [...network.b,...network.r])assert.ok(line.length>=4&&line.length%2===0);
});

for(const [position,edition] of editions.entries())test('timetable '+edition.year+' is coherent',()=>{
  if(position){
    const next=Date.parse(editions[position-1].last)+86400000;
    assert.equal(edition.first,new Date(next).toISOString().slice(0,10));
  }
  const {services,stations}=data('index-'+edition.year);
  for(const [name,lon,lat] of stations)assert.ok(name&&Number.isInteger(lon)&&Number.isInteger(lat));
  const used=new Set();
  edition.buckets.forEach((count,bucket)=>{
    const file='trips-'+edition.year+'-'+bucket;
    if(!count){assert.ok(!existsSync(join(root,'web/data',file+'.gz')));return;}
    const trips=data(file);
    assert.equal(trips.length,count);
    assert.equal(new Set(trips.map(trip=>trip[0])).size,count);
    for(const [id,,,service,calls] of trips){
      used.add(service);
      assert.ok(services[service],'service of trip '+id);
      assert.ok(calls.length>=6&&calls.length%3===0);
      assert.ok(Math.floor(calls[1]/21600)<=bucket&&Math.floor(calls.at(-1)/21600)>=bucket);
      for(let i=0;i<calls.length;i+=3)if(!stations[calls[i]])assert.fail('station of trip '+id);
    }
  });
  assert.equal(used.size,services.length,'unused services');
  const days=editionDays(edition.first,edition.last);
  assert.equal(new Set(services.map(service=>operatingDays(service,days).join(''))).size,services.length,'duplicate services');
});

test('exceptions override the weekly calendar',()=>{
  const {runs}=fromApp('runs');
  // Mondays and Sundays of January 2026, without Monday 12 and with Tuesday 13.
  const services=[['2026-01-01','2026-01-31',0b1000001,{'20260112':0,'20260113':1,'20260202':1}]];
  const on=day=>runs(services,0,day);
  assert.deepEqual(['2026-01-05','2026-01-11','2026-01-13','2026-02-02'].map(on),[true,true,true,true]);
  assert.deepEqual(['2026-01-06','2026-01-12','2026-02-01','2025-12-29'].map(on),[false,false,false,false]);
});

test('compacting services keeps every operating day',()=>{
  const {runs}=fromApp('runs');
  const [first,last]=['2025-12-14','2026-12-12'],days=editionDays(first,last);
  let seed=7;
  const random=limit=>(seed=seed*48271%2147483647)%limit;
  const services=Array.from({length:60},(_,n)=>{
    const exceptions={};
    for(let i=random(n%3?200:3);i--;)exceptions[days[random(days.length)].key]=random(2);
    return [days[random(180)].iso,days[180+random(180)].iso,random(128),exceptions];
  });
  services.push(['','',0,{}],services[0]);
  const trips=services.map((_,id)=>[id,'IR',id,id,[]]);
  const compact=compactServices(services,[trips,trips.slice(0,9)],first,last);
  assert.ok(compact.length<services.length);
  for(const [id,,,service] of trips)for(const {iso} of days)assert.equal(runs(compact,service,iso),runs(services,id,iso));
});

test('clock wraps after midnight and search ignores accents',()=>{
  const {clock,searchable}=fromApp('clock','searchable');
  assert.deepEqual([0,3599,86400+3660].map(clock),['00:00','00:59','01:01']);
  assert.equal(searchable('Zürich HB → Genève'),'zurich hb → geneve');
});

let base;
before(()=>new Promise(done=>site.listen(0,'127.0.0.1',()=>{base={host:'127.0.0.1',port:site.address().port};done();})));
after(()=>site.close());
const request=path=>new Promise((done,fail)=>get({...base,path,agent:false},response=>{
  response.resume();response.on('end',()=>done(response));}).on('error',fail));

test('the local server only exposes the site',async()=>{
  for(const [path,type] of [['/','text/html'],['/app.js?x=1','text/javascript'],['/app.css','text/css'],
    ['/data/editions.json','application/json'],['/data/network.gz','application/gzip']]){
    const response=await request(path);
    assert.equal(response.statusCode,200,path);
    assert.ok(response.headers['content-type'].startsWith(type),path);
    assert.equal(response.headers['content-encoding'],undefined);
  }
  for(const path of ['/../package.json','/..%2fpackage.json','/..%5cpackage.json','/%2e%2e/scripts/serve.mjs','/data','/missing.js','/%'])
    assert.equal((await request(path)).statusCode,404,path);
});
