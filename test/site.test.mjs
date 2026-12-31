import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {get} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {after,before,test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {gunzipSync} from 'node:zlib';
import {compact,stationOf} from '../scripts/alerts.mjs';
import {compactDelays} from '../scripts/delays.mjs';
import {collect,readFormation,split} from '../scripts/sectors.mjs';
import {stopOf,todayUnits} from '../web/sectors.js';
import {apply,matchNation} from '../web/nation.js';
import {readAlerts,tell} from '../web/alerts.js';
import {compactServices,editionDays,operatingDays} from '../scripts/compact-services.mjs';
import {parseRow} from '../scripts/gtfs.mjs';
import {site} from '../scripts/serve.mjs';
import {encodeTrips,simplify,delta} from '../scripts/web-data.mjs';
import {companyOf,liveryOf,trainArt,windowsOf} from '../web/art.js';
import {companies,liveries} from '../web/liveries.js';
import {replaceTile,tileAt,tileStations} from '../web/touch.js';
import {journeyLimits} from '../web/lang.js';
import {words} from '../web/words.js';
import {decodeNetwork,decodeTrips,undelta} from '../web/data.js';
import {createBorder,inside,mercator} from '../web/geo.js';
import {calendar,changeTime,createPlanner,expect,instant,nextRun,preparePlanner,stepNow,through} from '../web/journeys.js';
import {crowdOf,sectionOf,unitsOf} from '../web/formation.js';
import {coaches,formations,toilets} from '../scripts/rolling-stock.mjs';
import {encodeFormations,encodeOccupancy,periodStart,planFormations} from '../scripts/train-data.mjs';
import {createLive,matchBoard,matchTrip,secondsOf,shift} from '../web/live.js';
import {pathIndex,sample} from '../web/paths.js';
import {createSlides} from '../web/slides.js';
import {approach,compose,readArrival,sectorsOf} from '../web/waiting.js';
import {alternatives,arrivals,calculate,clock,countdown,createStations,departures,greeting,groupOf,rankStations,runs,momentOf,offsetOf,searchRoute,searchable,searchStations,searchTrains,targetsFor,timeNow,towards,watchList} from '../web/trains.js';

test('journey tiles keep commute and favourite order, skip unknown stations and fill eight places',()=>{
  const lists={commute:{home:'Thun',work:'Bern'},stations:['Bern','Zug','Missing','Aarau'],recent:[{from:'Zug',to:'Chur'}],routes:[{from:'Biel/Bienne',to:'Thun',via:'Olten'}]};
  assert.deepEqual(tileStations(lists,name=>name!=='Missing'),['Thun','Bern','Zug','Aarau','Chur','Biel/Bienne','Zürich HB','Genève']);
  const empty={commute:{},stations:[],recent:[],routes:[]};
  assert.deepEqual(tileStations(empty,()=>true),['Zürich HB','Bern','Genève','Lausanne','Basel SBB','Luzern','Winterthur','Olten']);
  assert.deepEqual(tileStations(empty,()=>false),[]);
});

test('custom tiles keep up to eight valid unique names without filling gaps',()=>{
  const lists={commute:{},stations:['Thun'],recent:[],routes:[]};
  const names=tileStations(lists,name=>name!=='Missing',[42,{},'Bern','Missing','Bern','Zug']);
  assert.deepEqual(names,['Bern','Zug']);
  assert.deepEqual(tileStations(lists,()=>true,[]),[]);
  assert.deepEqual(tileStations(lists,()=>false,['Missing']),[]);
  const full=tileStations(lists,()=>true);
  assert.deepEqual(tileStations(lists,()=>true,[...full,'Chur']),full);
  assert.equal(replaceTile(full,8,'Chur'),full);
  lists.stations=['Chur'];
  assert.deepEqual(tileStations(lists,()=>true,names),names);
  assert.deepEqual(tileStations(lists,()=>true,'Bern'),tileStations(lists,()=>true));
  assert.deepEqual(replaceTile([],0,'Bern'),['Bern']);
  assert.deepEqual(replaceTile(names,2,'Thun'),['Bern','Zug','Thun']);
  assert.equal(replaceTile(names,2,'Bern'),names);
  assert.deepEqual(replaceTile(names,0,'Zug'),['Zug','Bern']);
  assert.deepEqual(replaceTile(names,1,'Chur'),['Bern','Chur']);
  assert.equal(replaceTile(names,0,'Bern'),names);
});

test('a stroke must finish inside a tile, excluding the gap and outside edges',()=>{
  const boxes=[{left:10,top:20,right:110,bottom:90},{left:118,top:20,right:218,bottom:90}];
  assert.equal(tileAt(boxes,10,20),0);assert.equal(tileAt(boxes,160,45),1);
  for(const [x,y] of [[110,40],[114,40],[20,90],[9,40],[180,19],[218,80]])assert.equal(tileAt(boxes,x,y),-1);
});

const root=fileURLToPath(new URL('../',import.meta.url));
const read=file=>readFileSync(join(root,file),'utf8');
const manifest=JSON.parse(read('web/data/manifest.json')),{files,editions}=manifest;
test('Every published data file matches its content fingerprint',()=>{
  for(const [name,path] of Object.entries(files)){
    assert.match(path,/^[\w-]+\.[a-f0-9]{10}\.gz$/);
    const hash=createHash('sha256').update(readFileSync(join(root,'web/data',path))).digest('hex').slice(0,10);
    assert.equal(path,name+'.'+hash+'.gz');
  }
});
const data=name=>JSON.parse(gunzipSync(readFileSync(join(root,'web/data',files[name]))));
const html=read('web/index.html'),modules=readdirSync(join(root,'web')).filter(name=>name.endsWith('.js')&&name!=='sw.js');

test('every id used by the scripts exists once in the page',()=>{
  const ids=[...html.matchAll(/ id="([^"]+)"/g)].map(match=>match[1]);
  assert.equal(new Set(ids).size,ids.length);
  for(const name of modules)for(const [,id] of read('web/'+name).matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(id),name+': '+id);
});

test('local assets, icons and the social image exist',()=>{
  const assets=[...html.matchAll(/(?:href|src)="([^":#]+)"/g)].map(match=>match[1]);
  const icons=JSON.parse(read('web/app.webmanifest')).icons.map(icon=>icon.src);
  assert.ok(assets.includes('app.webmanifest')&&icons.length>2);
  for(const file of [...assets,...icons])assert.ok(existsSync(join(root,'web',file)),file);
  const image=html.match(/og:image" content="https:\/\/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/main\/([^"]+)"/)[1];
  assert.ok(existsSync(join(root,image)));
  assert.match(html,/<meta name="description" content="[^"]{50,}">/);
  assert.match(html,/Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self';/);
});

test('both themes define the same colours with enough contrast',()=>{
  const css=read('web/app.css'),tokens=block=>Object.fromEntries([...block.matchAll(/--([\w-]+):(#[0-9a-f]{6})\b/g)].map(([,name,value])=>[name,value]));
  const light=tokens(css.match(/:root\{([^}]*)\}/)[1]),dark=tokens(css.match(/:root\[data-theme=dark\]\{([^}]*)\}/)[1]);
  assert.deepEqual(Object.keys(light).sort(),Object.keys(dark).sort());
  const luminance=color=>[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4).reduce((sum,c,i)=>sum+c*[.2126,.7152,.0722][i],0);
  const contrast=(a,b)=>{const [x,y]=[luminance(a),luminance(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05);};
  for(const [theme,t] of [['light',light],['dark',dark]]){
    for(const ink of ['text','muted','good','late'])for(const ground of ['panel','raised'])assert.ok(contrast(t[ink],t[ground])>=4.5,theme+' '+ink+' on '+ground+': '+contrast(t[ink],t[ground]).toFixed(2));
    assert.ok(contrast(t.text,t.selected)>=4.5,theme+' selection');
    if(theme==='dark')assert.ok(contrast(t.muted,t.selected)>=3,'outline of selected controls');
    for(const group of ['long','regional','suburban'])assert.ok(contrast(t[group],t.casing)>=4.5&&contrast(t[group],t.land)>=4.5&&contrast(t[group],t.water)>=3,theme+' '+group);
    assert.ok(contrast(t['on-action'],t.action)>=4.5&&contrast(t.text,t.halo)>=4.5&&contrast(t.muted,t.halo)>=4.5&&contrast(t.muted,t.outside)>=4.5,theme);
  }
});

test('the standalone page contains everything it needs',()=>{
  const directory=mkdtempSync(join(tmpdir(),'railview-'));
  try{
    const output=join(directory,'RailView.html');
    execFileSync(process.execPath,[join(root,'scripts/bundle-web.mjs'),join(root,'web'),output]);
    const page=readFileSync(output,'utf8');
    assert.doesNotMatch(page,/ src="[^"]+\.js"|href="app\.css"|^import /m);
    const policy=page.match(/Content-Security-Policy" content="([^"]+)"/)[1];
    assert.doesNotMatch(policy,/unsafe|'self'/);assert.equal(policy.match(/'sha256-[\w+/=]+'/g).length,3);
    const embedded=JSON.parse(page.match(/const embedded = (\{.*\});/)[1]);
    assert.deepEqual(Object.keys(embedded).sort(),readdirSync(join(root,'web/data')).sort());
    for(const [name,content] of Object.entries(embedded))
      assert.ok(Buffer.from(content,'base64').equals(readFileSync(join(root,'web/data',name))),name);
    for(const name of ['pour','preparePlanner'])assert.ok(new RegExp('const [{][^}]*\\b'+name+'\\b[^}]*[}]=\\(').test(page),name);
    const script=join(directory,'page.mjs');
    writeFileSync(script,page.match(/<script type="module">([\s\S]*)<\/script>/)[1]);
    execFileSync(process.execPath,['--check',script]);
  }finally{rmSync(directory,{recursive:true,force:true});}
});

test('published scripts carry one shared version',()=>{
  const directory=mkdtempSync(join(tmpdir(),'railview-'));
  try{
    execFileSync(process.execPath,[join(root,'scripts/stamp.mjs'),join(root,'web'),directory]);
    const versions=new Set();
    for(const name of ['index.html',...modules])
      for(const [,file,version] of readFileSync(join(directory,name),'utf8').matchAll(/["']\.?\/?([\w-]+\.(?:js|css))(\?v=\w+)?["']/g))if(file!=='sw.js'){assert.ok(version,name+': '+file);versions.add(version);}
    assert.equal(versions.size,1);
  }finally{rmSync(directory,{recursive:true,force:true});}
});

test('each settings row opens one view with its own back button and focusable title',()=>{
  const index=html.match(/<section id="options"[^>]*>([\s\S]*?)<\/section>/)[1];
  const names=[...index.matchAll(/data-options="([^"]+)"/g)].map(match=>match[1]);
  assert.deepEqual(names,['options-appearance','options-language','options-commute','options-journeys','options-alerts','options-privacy','options-about']);
  assert.equal(index.match(/class="group choices"/g).length,3);
  for(const name of names){
    const pages=html.split('<section id="'+name+'"');
    assert.equal(pages.length,2);
    assert.match(pages[1].split('</section>')[0],/<header class="head">.*data-back.*<h2 tabindex="-1">[^<]+<\/h2>/);
  }
});

test('About opens with the version and its date',()=>{
  const {version}=JSON.parse(readFileSync(join(root,'package.json'),'utf8')),page=readFileSync(join(root,'web/index.html'),'utf8');
  assert.equal(page.match(/class="note version"/g).length,1);
  const shown=[...page.matchAll(/<section id="options-about"[^>]*>\s*<header[^>]*>.*?<\/header>\s*<p class="note version">RailView ([\d.]+), <time datetime="([\d-]+)">([^<]+)<\/time><\/p>/g)];
  assert.equal(shown.length,1);
  for(const [,number,date,words] of shown){
    assert.equal(number,version);
    assert.equal(words,new Date(date+'T12:00:00Z').toLocaleDateString('fr-CH',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}));
  }
  assert.ok(readFileSync(join(root,'CHANGELOG.md'),'utf8').includes('\n## '+version+'\n'));
});

const network=decodeNetwork(data('network')),border=createBorder(network.border);
test('the map has a border, lakes and rail lines',()=>{
  assert.ok(network.border.length>0&&network.lakes.length>50&&network.rails.length>3000);
  for(const line of [...network.border,...network.lakes,...network.rails])assert.ok(line.length>=4&&line.length%2===0&&line.every(Number.isFinite));
  const at=(lon,lat)=>inside(border,lon*1e6,mercator(lat*1e6));
  assert.deepEqual([at(7.4391,46.9488),at(6.1424,46.2102),at(8.9396,46.0055),at(7.7528,48.585),at(9.19,45.4642)],[true,true,true,false,false]);
});

test('simplified lines keep their ends and stay within the tolerance',()=>{
  const line=[];for(let i=0;i<400;i++)line.push(8000000+i*40,47000000+Math.round(Math.sin(i/25)*900));
  const short=simplify(line,1);
  assert.ok(short.length<line.length/2);
  assert.deepEqual([...short.slice(0,2),...short.slice(-2)],[...line.slice(0,2),...line.slice(-2)]);
  for(let i=0;i<line.length;i+=2){
    let best=Infinity;
    for(let j=2;j<short.length;j+=2){
      const kx=.1113*Math.cos(47*Math.PI/180),ky=.1111,ax=(line[i]-short[j-2])*kx,ay=(line[i+1]-short[j-1])*ky,bx=(short[j]-short[j-2])*kx,by=(short[j+1]-short[j-1])*ky;
      const t=Math.max(0,Math.min(1,(ax*bx+ay*by)/(bx*bx+by*by)));best=Math.min(best,Math.hypot(ax-t*bx,ay-t*by));
    }
    assert.ok(best<1.05,'point '+i/2+' moved by '+best);
  }
  assert.deepEqual(undelta(delta(line)),line);
});

for(const [position,edition] of editions.entries())test('timetable '+edition.year+' is coherent',()=>{
  if(position){
    const next=Date.parse(editions[position-1].last)+86400000;
    assert.equal(edition.first,new Date(next).toISOString().slice(0,10));
  }
  const {services,stations}=data('index-'+edition.year);
  for(const [name,lon,lat,platform,number] of stations)assert.ok(name&&name.length<=120&&platform.length<=20&&Number.isInteger(lon)&&Number.isInteger(lat)&&typeof platform==='string'&&Number.isInteger(number));
  const used=new Set();
  edition.buckets.forEach((count,bucket)=>{
    const name='trips-'+edition.year+'-'+bucket;
    if(!count){assert.ok(!files[name]);return;}
    const trips=decodeTrips(data(name));
    assert.equal(trips.length,count);
    assert.equal(new Set(trips.map(trip=>trip[0])).size,count);
    for(const [id,line,,service,calls] of trips){
      if(line.length>40)assert.fail('line of trip '+id);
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

test('trip tables decode to the original rows',()=>{
  const rows=[[3,'IC1',713,0,[0,100,160,1,400,400,2,900,960],'11'],[4,'S3',18300,1,[2,86300,86400,1,86700,86710],'33'],[9,'IC1',715,0,[0,3700,3760,1,4000,4000,2,4500,4560],'11']];
  const encoded=JSON.parse(JSON.stringify(encodeTrips(rows)));
  assert.equal(encoded.routes.length,2);assert.equal(encoded.rhythms.length,2);
  assert.deepEqual(decodeTrips(encoded),rows);
  assert.deepEqual(decodeTrips(encoded,service=>service===1),[rows[1]]);
});

test('timetable rows with quotes and commas are read',()=>{
  assert.deepEqual(parseRow('"8503000:0:3","Zürich, HB",8.54,"a ""b"""'),['8503000:0:3','Zürich, HB','8.54','a "b"']);
  assert.equal(parseRow('"open'),null);
});

test('exceptions override the weekly calendar',()=>{
  // Mondays and Sundays of January 2026, without Monday 12 and with Tuesday 13.
  const services=[['2026-01-01','2026-01-31',0b1000001,{'20260112':0,'20260113':1,'20260202':1}]];
  const on=day=>runs(services,0,day);
  assert.deepEqual(['2026-01-05','2026-01-11','2026-01-13','2026-02-02'].map(on),[true,true,true,true]);
  assert.deepEqual(['2026-01-06','2026-01-12','2026-02-01','2025-12-29'].map(on),[false,false,false,false]);
});

test('compacting services keeps every operating day',()=>{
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

test('times, search and train kinds',()=>{
  assert.deepEqual([0,3599,86400+3660].map(clock),['00:00','00:59','01:01']);
  assert.deepEqual([-5,59,60,3599,3660].map(countdown),['maintenant','maintenant','1\u00a0min','59\u00a0min','1\u00a0h\u00a001']);
  assert.equal(searchable('Zürich HB, Genève-Aéroport'),'zurich hb geneve aeroport');
  assert.equal(searchable('Saint-Gall'),searchable('St. Gall'));
  assert.equal(searchable('IC 1'),'ic1');
  assert.deepEqual(['IC1','RE33','S3','R70','PE','TER','4012'].map(groupOf),['long','regional','suburban','regional','long','regional','regional']);
  const winter=timeNow(new Date('2026-12-27T23:30:00Z')),summer=timeNow(new Date('2027-07-01T10:00:00Z'));
  assert.deepEqual([winter.day,winter.yesterday,winter.tomorrow,winter.seconds],['2026-12-28','2026-12-27','2026-12-29',1800]);
  assert.deepEqual([summer.day,summer.seconds],['2027-07-01',43200]);
});

test('every train is drawn with the vehicle and colours of its company',()=>{
  for(const [key,livery] of Object.entries(liveries)){
    const art=trainArt(key),windows=windowsOf(key);
    // Every coach of a train has as many windows as the others.
    assert.equal(new Set(windows).size,livery.glass?0:1,key+' '+windows);
    assert.match(art,/^<svg[\s\S]*<\/svg>$/,key);assert.doesNotMatch(art,/\sstyle=|undefined|NaN|<script|\son\w+=/,key);assert.ok(livery.name,key);
  }
  const used=new Set(['plain']);
  for(const {lines} of Object.values(companies)){assert.equal(lines.at(-1)[0],null);for(const [,key] of lines){assert.ok(liveries[key],key);used.add(key);}}
  assert.deepEqual(Object.keys(liveries).filter(key=>!used.has(key)),[]);
  for(const [owner,line,stops,expected] of [['11','IC5','','icn'],['11','IC1','','fvdosto'],['11','EC','Zürich HB|St. Margrethen','astoro'],['11','EC','Zürich HB|Lugano','giruno'],['11','S3','Zürich HB','dpz'],['11','S3','Basel SBB','flirt'],
    ['11','S10','Bellinzona','tilo'],['33','S21','','lotschberger'],['65','S10','','thurbo'],['72','BEX','','bernina'],['86','S4','','spatz'],['none','','','plain']])assert.equal(liveryOf(owner,line,stops),expected,owner+' '+line);
  assert.equal(companyOf('33'),'BLS');assert.equal(companyOf('none'),'');
  // Every company with a regular service is known, so no train falls back to the neutral drawing by mistake.
  const counts={};for(const name of Object.keys(files).filter(name=>name.startsWith('trips-')))for(const [,,,,,owner] of decodeTrips(data(name)))counts[owner]=(counts[owner]??0)+1;
  assert.deepEqual(Object.entries(counts).filter(([owner,count])=>count>50&&!companies[owner]).map(([owner])=>owner),[]);
});

test('a complete day can be shown: trains on rails, stations, departures and live delays',()=>{
  const edition=editions.at(-1),now={day:'',yesterday:'',seconds:17.25*3600};
  now.day=new Date(Date.parse(edition.first)+40*86400000).toISOString().slice(0,10);now.yesterday=new Date(Date.parse(now.day)-86400000).toISOString().slice(0,10);now.tomorrow=new Date(Date.parse(now.day)+86400000).toISOString().slice(0,10);
  const index=data('index-'+edition.year);createStations(index);
  const path=pathIndex(data('paths-'+edition.year),network.rails);
  const at=seconds=>targetsFor({...now,seconds},editions).map(({day,offset,buckets})=>{
    const trips=new Map();
    for(const b of buckets)for(const trip of decodeTrips(data('trips-'+edition.year+'-'+b),service=>runs(index.services,service,day)))trips.set(trip[0],trip);
    return {day,offset,index,path,trips:[...trips.values()]};
  });
  const sessions=at(now.seconds),trains=calculate(sessions,now,border);
  assert.ok(trains.length>400&&trains.length<1200,String(trains.length));
  assert.equal(new Set(trains.map(t=>t.key)).size,trains.length);
  assert.ok(trains.every(t=>Number.isFinite(t.x)&&Number.isFinite(t.y)&&Number.isFinite(t.angle)&&t.destination&&t.next));
  assert.ok(trains.filter(t=>t.way).length>trains.length*.9,'trains on rails');
  // A decoded way starts and ends close to its stops: at most about a kilometre and a half, a large station.
  for(const t of trains)if(t.way&&t.pos){
    const [x,y]=sample(t.way,1);assert.ok(Math.hypot(x-t.to[1],y-t.to[2])<20000,t.line+' '+t.to[0]);
  }
  assert.ok(trains.every(t=>t.owner),'every train has a company');
  // Just before midnight the departures of the next day are there, and at midnight nothing disappears.
  const late=86400-300,before=departures(at(late),{...now,seconds:late},'Lausanne');
  assert.ok(before.some(d=>d.time>=86400),'departures after midnight');
  const next={day:now.tomorrow,yesterday:now.day,seconds:60},kept=at(86399).map(s=>({...s,offset:offsetOf(next.day,s.day)}));
  assert.deepEqual(calculate(kept,next,border).map(t=>t.key).sort(),calculate(at(60).length?targetsFor({...next,tomorrow:''},editions).map(({day,offset,buckets})=>{
    const trips=new Map();for(const b of buckets)for(const trip of decodeTrips(data('trips-'+edition.year+'-'+b),service=>runs(index.services,service,day)))trips.set(trip[0],trip);
    return {day,offset,index,path,trips:[...trips.values()]};}):[],next,border).map(t=>t.key).sort());
  const night=calculate(at(600),{...now,seconds:600},border);
  assert.ok(night.some(t=>t.day===now.yesterday),'trains of the day before after midnight');

  const places=rankStations(sessions,border);
  assert.equal(places[0].name,'Zürich HB');
  for(const [query,name] of Object.entries({geneve:'Genève','bâle':'Basel SBB',berne:'Bern',lucerne:'Luzern',soleure:'Solothurn',coire:'Chur','saint gall':'St. Gallen','st gallen':'St. Gallen','st maurice':'St-Maurice',
    'chaux de fonds':'La Chaux-de-Fonds','geneve aeroport':'Genève-Aéroport','zurich aeroport':'Zürich Flughafen','zürich hbf':'Zürich HB','yverdon les bains':'Yverdon-les-Bains'}))assert.equal(searchStations(places,query)[0]?.name,name,query);
  assert.ok(searchTrains(trains,'IC 1').slice(0,3).every(t=>t.line==='IC1'));
  const list=departures(sessions,now,'Lausanne');
  assert.ok(list.length>10&&list.every((d,i)=>d.time>=now.seconds&&(!i||d.time>=list[i-1].time)));

  const train=trains.find(t=>t.line==='IC1'&&t.pos>3&&t.pos+6<t.calls.length),i=train.pos,station=index.stations[train.calls[i]];
  const iso=seconds=>train.day+'T'+new Date(seconds*1000).toISOString().slice(11,19)+'+0100';
  const [found]=matchBoard([{name:String(train.number).padStart(6,'0'),number:'1',stop:{departure:iso(train.calls[i+2]),delay:4,platform:'9',prognosis:{platform:null}}}],sessions,station[4]);
  assert.equal(found.key,train.key);assert.equal(found.platforms[station[0]],'9');
  const delayed=calculate(sessions,now,border,new Map([[train.key,found]])).find(t=>t.key===train.key);
  assert.equal(delayed.times[delayed.pos+1]-delayed.calls[delayed.pos+1],240);
  const passList=[];for(let j=0;j<train.calls.length;j+=3)passList.push({station:{id:String(index.stations[train.calls[j]][4])},departure:iso(train.calls[j+2]),arrival:null,delay:j<i?0:2,platform:'1',prognosis:{platform:null}});
  // One bad entry does not cost the others, and an absurd delay is ignored.
  const entry={name:String(train.number),number:'1',stop:{departure:iso(train.calls[i+2]),delay:4}};
  assert.equal(matchBoard([null,5,{},{stop:{departure:7}},entry],sessions,station[4]).length,1);
  assert.equal(matchBoard([{...entry,stop:{...entry.stop,delay:1439}}],sessions,station[4])[0].delay,null);
  assert.deepEqual(matchBoard({},sessions,station[4]),[]);assert.equal(matchTrip([null,{},{passList:[null,{station:{id:'1'}}]}],train),null);
  // The chosen boards name far more trains than the few largest stations would.
  const watched=watchList(trains,now.seconds);
  assert.equal(new Set(watched).size,30);
  // Another way to the same place, after the given station.
  const others=alternatives(sessions,now,'Lausanne','Genève','none',new Map());
  assert.ok(others.length===3&&others.every(d=>d.expected>=now.seconds));
  for(const cancelled of ['false','true',0,1,null])assert.equal(matchTrip([{passList,cancelled}],train),null);
  const complete=matchTrip([{passList:passList.slice(0,1)},{passList,cancelled:'false'},{passList,cancelled:false}],train);
  assert.equal(complete.cancelled,false);
  assert.equal(complete.calls[1]-train.calls[1],0);assert.equal(complete.calls.at(-1)-train.calls.at(-1),120);
  assert.equal(calculate(sessions,now,border,new Map([[train.key,{...complete,cancelled:true}]])).some(t=>t.key===train.key),false);
});

test('journeys are possible, as early as they can be, and react to live data',()=>{
  const edition=editions.at(-1),day=new Date(Date.parse(edition.first)+29*86400000).toISOString().slice(0,10),now=momentOf(day,8*3600),index=data('index-'+edition.year);createStations(index);
  const sessions=targetsFor(now,editions,12*3600).map(({day,offset,buckets})=>{
    const trips=new Map();
    for(const b of buckets)for(const trip of decodeTrips(data('trips-'+edition.year+'-'+b),service=>runs(index.services,service,day)))trips.set(trip[0],trip);
    return {day,offset,index,trips:[...trips.values()]};
  }),planner=createPlanner(sessions,day),name=id=>index.stations[id][0];
  // The earliest arrival found in the plainest way: ride after ride, without counting changes or walks.
  const rides=[];
  for(const {offset,trips} of sessions)for(const trip of trips)for(let i=3,c=trip[4];i<c.length;i+=3)rides.push([c[i-1]-offset,c[i+1]-offset,name(c[i-3]),name(c[i]),trip,rides.length]);
  rides.sort((a,b)=>a[0]-b[0]||a[5]-b[5]);
  const earliest=(from,to,start)=>{
    const ready=new Map([[from,start]]),on=new Set();let best=Infinity;
    for(const [leaves,arrives,a,b,trip] of rides){
      if(leaves<start)continue;if(leaves>best)break;
      if(!on.has(trip)&&!((ready.get(a)??Infinity)<=leaves))continue;
      on.add(trip);ready.set(b,Math.min(ready.get(b)??Infinity,arrives+changeTime(b)));if(b===to)best=Math.min(best,arrives);
    }
    return best;
  };
  for(const [from,to] of [['Bern','Genève'],['Genève','St. Moritz'],['Porrentruy','Zermatt'],['Basel SBB','Lugano'],['Schaffhausen','Sion'],['Appenzell','Interlaken Ost'],['La Chaux-de-Fonds','Davos Platz']]){
    const list=planner.search(from,to,now.seconds),title=from+' '+to;
    assert.equal(list.length,5,title);
    assert.ok(Math.min(...list.map(j=>j.arrival))<=earliest(from,to,now.seconds),title);
    list.forEach((journey,n)=>{
      assert.ok(journey.departure>=now.seconds&&(!n||journey.departure>=list[n-1].departure)&&journey.arrival>journey.departure,title);
      let here=from,time=journey.departure,rode=false;
      for(const leg of journey.legs){
        assert.equal(leg.from,here,title);
        if(leg.walk){assert.ok(leg.seconds>=120);time+=leg.seconds;rode=false;}
        else{
          const {calls,index}=leg.train;
          assert.ok(leg.departure>=time+(rode?changeTime(here):0),title+' change at '+here);
          assert.equal(index.stations[calls[leg.start]][0],leg.from);assert.equal(index.stations[calls[leg.end]][0],leg.to);assert.ok(leg.end>leg.start);
          time=leg.arrival;rode=true;
        }
        here=leg.to;
      }
      assert.equal(here,to);assert.equal(time,journey.arrival);
    });
  }
  assert.ok(planner.search('Lausanne','Zermatt GGB',now.seconds)[0].legs.at(-1).walk,'a short walk to the next station');
  assert.deepEqual([planner.search('Bern','Bern',0),planner.search('Bern','Nowhere',0)],[[],[]]);
  // A cancelled train is left out, a delay can break a change.
  // The settings of the traveller: fewer changes, or more time for each.
  for(const [a,b] of [['Lausanne','Zermatt'],['Bern','Lugano'],['Genève','St. Gallen']]){
    for(const changes of [0,1])assert.ok(planner.search(a,b,now.seconds,{changes}).every(j=>j.changes<=changes));
    const usual=planner.search(a,b,now.seconds)[0],calm=planner.search(a,b,now.seconds,{margin:360});
    for(const j of calm)j.trains.slice(1).forEach((leg,n)=>assert.ok(leg.departure-j.trains[n].arrival>=9*60||j.legs.some(l=>l.walk)));
    assert.ok(calm.length&&calm[0].arrival>=usual.arrival-20*60);assert.deepEqual(planner.search(a,b,now.seconds)[0].id,usual.id);
  }
  const journey=planner.search('Lausanne','Zermatt',now.seconds)[0],[first,second]=journey.trains,late=minutes=>new Map([[first.key,{calls:shift(first.train.calls,first.train.calls.filter((_,i)=>i%3===0).map(()=>minutes))}]]);
  assert.ok(!planner.search('Lausanne','Zermatt',now.seconds,{cancelled:new Set([first.key])}).some(j=>j.trains.some(leg=>leg.key===first.key)));
  const gap=(second.departure-first.arrival)/60;
  assert.deepEqual([expect(journey,new Map()).problem,expect(journey,late(gap-1)).tight,expect(journey,late(gap-1)).problem,expect(journey,late(gap+1)).problem],['',true,'','missed']);
  assert.equal(expect(journey,new Map([[first.key,{cancelled:true,calls:first.train.calls}]])).problem,'cancelled');
  assert.equal(expect(planner.search('Bern','Genève',now.seconds)[0],new Map()).late,0);
  // A saved train is found again on its next day, and on the same day until it arrives.
  const {train}=journey.trains[0],trip=sessions.find(s=>s.day===train.day).trips.find(t=>t[0]===train.id),run=seconds=>nextRun([trip],index,'Lausanne',momentOf(day,seconds),edition);
  assert.deepEqual([run(now.seconds).days,run(journey.departure+60).days,run(now.seconds).train.key],[0,0,train.key]);
  assert.ok(run(23*3600).days>0);
  // The same row on two days has two names, and a late train stays until it really arrives.
  const next=run(23*3600).train;assert.ok(next.key!==train.key&&next.key.startsWith(next.day));assert.equal(run(now.seconds).train.key,train.key);
  const end=trip[4].at(-1)+60,delayed=new Map([[train.key,{calls:shift(trip[4],trip[4].filter((_,i)=>i%3===0).map(()=>30))}]]);
  assert.ok(run(end).days>0);assert.equal(nextRun([trip],index,'Lausanne',momentOf(day,end),{...edition,live:delayed}).days,0);assert.equal(nextRun([trip],index,'Nowhere',now,edition),null);
});

test('coaches follow the official lists',()=>{
  const seats=name=>formations[name].reduce(([first,second],key)=>[first+coaches[key][1],second+coaches[key][2]],[0,0]);
  for(const [name,list] of Object.entries(formations))for(const key of list)assert.equal(coaches[key]?.length,11,name+' '+key);
  for(const name of Object.keys(toilets))assert.ok(formations[name]);
  assert.deepEqual([seats('RABe501'),seats('RABDe502_IC'),seats('RABe502_IR-L'),seats('RABe502_IR')],[[117,288],[176,401],[181,501],[47,283]]);
  assert.deepEqual(['RABe501','ICN: Bt B WRA A AD B Bt','RABe503','RABe524-L','RABe512'].map(name=>formations[name].length),[11,7,7,6,6]);
  assert.deepEqual([2026,2027,2028].map(year=>new Date(periodStart(year)).toISOString().slice(0,10)),['2025-12-14','2026-12-13','2027-12-12']);
  const row=(zug,tl,tl_vp,block_bezeichnung,von='08:00:12',bis='09:30:00',von0=null,bis0=null)=>({zug,umlauf:'1',tl,tl_vp,von,bis,von0,bis0,block_bezeichnung});
  const plans=planFormations([
    row(7,1,15,'RABe514'),row(7,2,15,'RABe514'),row(7,2,15,'RABe514','08:00:42'), // Two coupled sets, one of them listed twice.
    row(7,1,67,'RABe514'),row(7,3,66,'RABe511-SBZ-L','08:00:12','09:30:00','2026-05-01 00:00:00','2026-06-01 00:00:00'), // A short season does not count.
    row(8,1,17,'Re460'),row(8,2,17,'A4(LBT)','1 00:10:00','1 01:00:00'),row(9,1,17,'Unknown block'),row(10,1,-4154,'RABe514'),row(11,1,17,'Re460')
  ],2026);
  assert.deepEqual([...plans],[[7,[[31,['RABe514',480,570],['RABe514',480,570]],[96,['RABe514',480,570]]]],[8,[[127,['A4(LBT)',1450,1500]]]]]);
  const index={stations:[['A',0,0,'',1],['B',0,0,'',2],['C',0,0,'',3]]},calls=[0,28800,28860,1,31000,31060,2,34200,34200],trip=[1,'S1',7,0,calls,'11'],file=encodeFormations(plans,[trip],2026);
  assert.deepEqual(Object.keys(file.trains),['7']);assert.deepEqual([sectionOf(calls,480,570),sectionOf(calls,470,570),sectionOf(calls,480,590),sectionOf([0,0,0,1,60,60,2,150,150,3,240,240],1,2.6)],[{from:0,to:6},null,null,{from:3,to:6}]);
  const train={owner:'11',number:7,day:'2027-01-04',calls,index};
  assert.deepEqual([train,{...train,day:'2027-01-09'},{...train,owner:'33'},{...train,number:8},{...train,calls:[0,0,0,1,60,60]}].map(t=>unitsOf(file,t)?.map(u=>u.coaches.length)??null),[[4,4],[4],null,null,null]);
  const section=(id,first,second)=>({departureStationId:String(id),expectedDepartureOccupancies:[{fareClass:'firstClass',occupancyLevel:first},{fareClass:'secondClass',occupancyLevel:second}]});
  const forecast={11:encodeOccupancy([{trainNumber:'7',sections:[section(1,'manySeatsAvailable','standingRoomOnly'),section(2,'unknown','fewSeatsAvailable')]},{trainNumber:'x',sections:[section(1,'unknown','fewSeatsAvailable')]}])};
  assert.deepEqual(forecast,{11:{7:[1,7,2,2]}});assert.deepEqual(crowdOf(forecast,train),[[1,3],[0,2],[0,2]]);assert.equal(crowdOf(forecast,{...train,number:8}),null);assert.equal(crowdOf(null,train),null);
  for(const {year} of editions){
    if(!files['formation-'+year])continue;
    const plan=data('formation-'+year);
    for(const [number,days] of Object.entries(plan.trains))for(const [mask,...units] of days)assert.ok(mask>0&&mask<128&&units.length&&units.every(([block,a,b])=>plan.blocks[block]&&b>a),number);
  }
});

test('delays shift stops without going back in time',()=>{
  const calls=[0,0,0,1,600,660,2,900,900];
  assert.deepEqual(shift(calls,[null,null,null]),calls);
  assert.deepEqual(shift(calls,[null,2,null]),[0,120,120,1,720,780,2,1020,1020]);
  const result=shift(calls,[10,0,0]);
  assert.deepEqual(result,[0,600,600,1,600,660,2,900,900]);
  assert.ok(shift(calls,[20,0,0]).filter((_,i)=>i%3).every((time,i,all)=>!i||time>=all[i-1]));
  assert.equal(secondsOf('2026-12-28T00:10:00+0100','2026-12-27'),87000);
});

let base;
before(()=>new Promise(done=>site.listen(0,'127.0.0.1',()=>{base={host:'127.0.0.1',port:site.address().port};done();})));
after(()=>site.close());
const request=path=>new Promise((done,fail)=>get({...base,path,agent:false},response=>{
  response.resume();response.on('end',()=>done(response));}).on('error',fail));

test('the local server only exposes the site',async()=>{
  for(const [path,type] of [['/','text/html'],['/app.js?x=1','text/javascript'],['/app.css','text/css'],
    ['/data/manifest.json','application/json'],['/data/'+files.network,'application/gzip'],['/icons/icon.svg','image/svg+xml'],['/app.webmanifest','application/manifest+json']]){
    const response=await request(path);
    assert.equal(response.statusCode,200,path);
    assert.ok(response.headers['content-type'].startsWith(type),path);
    assert.equal(response.headers['content-encoding'],undefined);
  }
  for(const path of ['/../package.json','/..%2fpackage.json','/..%5cpackage.json','/%2e%2e/scripts/serve.mjs','/data','/missing.js','/%'])
    assert.equal((await request(path)).statusCode,404,path);
});

// The first script of the page, run with what a device and its storage say.
function theme(kept,languages=['fr-CH']){
  const code=readFileSync(new URL('../web/theme.js',import.meta.url),'utf8');
  const dataset={},waiting=new Set(),classList={add:name=>waiting.add(name),remove:name=>waiting.delete(name),contains:name=>waiting.has(name)},storage={getItem:name=>name==='railview-settings'?kept:null,setItem(_,value){kept=value;}},window={};
  const document={documentElement:{dataset,classList},visibilityState:'visible',querySelector:()=>({}),addEventListener(){},removeEventListener(){}};
  // A device that asks for fewer movements.
  new Function('window','document','localStorage','matchMedia','dispatchEvent','setTimeout','addEventListener','navigator',code)(window,document,storage,()=>({matches:true,addEventListener(){}}),()=>{},()=>{},()=>{},{languages});
  return {recall(value){kept=JSON.stringify(value);window.railviewSettings.recall();return dataset;},motion:dataset.motion,language:window.railviewSettings.language(),waits:waiting.has('translating'),set:window.railviewSettings.set,kept:()=>JSON.parse(kept)};
}
test('settings from another tab apply to the document',()=>{
  const page=theme('{}');
  const {text,motion}=page.recall({text:'large',motion:'reduced'});
  assert.deepEqual([text,motion],['large','reduced']);
});
test('commute and notice settings validate old data and keep valid choices',()=>{
  const page=theme('{"outward":5,"inward":"10","notice":"3","weekday6":false,"returnHour":"25","platformSound":true}');
  page.set('weekday0','off');
  const {outward,inward,notice,weekday0,weekday6,returnHour,platformSound}=page.kept();
  assert.deepEqual([outward,inward,notice,weekday0,weekday6,returnHour,platformSound],['0','10','2','off','on','12','off']);
  page.set('notice','10');page.set('platformSound','on');
  assert.equal(page.kept().notice,'10');assert.equal(page.kept().platformSound,'on');
});
test('shows the movements on every device until someone reduces them',()=>{
  assert.equal(theme(null).motion,'full');
  assert.equal(theme('{"motion":"auto"}').motion,'full');
  assert.equal(theme('{"motion":"reduced"}').motion,'reduced');
});
test('speaks the language of the device until someone chooses another one',()=>{
  const first=(...languages)=>theme(null,languages).language;
  assert.deepEqual([first('fr-CH'),first('de-AT','fr'),first('it'),first('en-US'),first('es-ES'),first('rm-CH','de-CH'),first('gsw-CH'),first()],['fr','de','it','en','en','de','de','en']);
  assert.deepEqual([theme(null,['fr']).waits,theme(null,['de']).waits],[false,true]);
  assert.equal(theme('{"lang":"it"}',['de-CH']).language,'it');assert.equal(theme('{"lang":"xx"}',['de-CH']).language,'de');
  const page=theme(null,['de-CH']);page.set('lang','fr');page.set('lang','nl');assert.equal(page.language,'de');assert.equal(page.kept().lang,'fr');assert.equal(theme(JSON.stringify(page.kept()),['de-CH']).language,'fr');
});
test('the welcome follows the moment of the day',()=>{
  assert.deepEqual([0,4.99,5,10.99,11,13.99,14,17.99,18,22.99,23].map(greeting),['Belle nuit','Belle nuit','Belle matinée','Belle matinée','Bonjour','Bonjour','Bel après-midi','Bel après-midi','Bonsoir','Bonsoir','Belle nuit']);
});

test('a decoration never keeps the browser drawing without end',()=>{
  // One endless animation makes the browser blur the glass sixty times a second: only the opening and the open train may have one.
  const css=read('web/app.css').replace(/\/\*[\s\S]*?\*\//g,''),endless=[...css.matchAll(/([^{}]+)\{[^{}]*animation:[^;}]*infinite/g)].map(([,selector])=>selector.trim());
  assert.deepEqual(endless.filter(selector=>!/^(\.runs g|\.express>svg)$/.test(selector)),[]);
  assert.equal([...read('web/app.js').matchAll(/iterations:Infinity/g)].length,1);assert.match(read('web/app.js'),/if\(!shown\('train'\)\)park\(\);/);
});

test('a journey plan made in pieces is the same as one made at once',async()=>{
  const edition=editions.at(-1),day=new Date(Date.parse(edition.first)+29*86400000).toISOString().slice(0,10),now=momentOf(day,8*3600),index=data('index-'+edition.year);createStations(index);
  const sessions=targetsFor(now,editions).map(({day,offset,buckets})=>({day,offset,index,trips:buckets.flatMap(b=>decodeTrips(data('trips-'+edition.year+'-'+b),service=>runs(index.services,service,day)))}));
  const ids=planner=>planner.search('Bern','Luzern',now.seconds,{count:3}).map(j=>j.id),expected=ids(createPlanner(sessions,day)),work=preparePlanner(sessions,day);
  // The page may correct the offset meanwhile.
  for(const session of sessions)session.offset+=86400;
  const planner=await work;for(const session of sessions)session.offset-=86400;
  assert.ok(expected.length);assert.deepEqual(ids(planner),expected);
});

test('a train that comes back to a station shows its next departure',()=>{
  const index={stations:[['A',0,0,'',1],['B',0,0,'',2],['C',0,0,'',3]]},trip=[1,'R1',5,0,[0,0,100,1,200,210,0,300,310,2,400,400],'11'],sessions=[{day:'2027-01-13',offset:0,index,trips:[trip]}];
  const at=seconds=>departures(sessions,momentOf('2027-01-13',seconds),'A').map(d=>d.time);
  assert.deepEqual([at(50),at(150),at(350)],[[100],[310],[]]);
});

test('a cancelled train stays cancelled when a station board mentions it',async t=>{
  const day='2027-01-13',index={stations:[['A',0,0,'',1],['B',0,0,'',2]]},trip=[1,'R1',5,0,[0,36000,36000,1,36600,36600],'11'],session={day,offset:0,index,trips:[trip]};
  let clock=Date.parse(day+'T08:00:00Z'),job;t.mock.method(Date,'now',()=>clock);t.mock.method(AbortSignal,'timeout',()=>undefined);
  t.mock.method(globalThis,'setTimeout',()=>0);
  Object.defineProperty(globalThis,'document',{value:{hidden:false,addEventListener(){}},configurable:true});
  Object.defineProperty(globalThis,'navigator',{value:{onLine:true},configurable:true});
  const stop=(id,time)=>({station:{id},departure:day+time,delay:0});
  t.mock.method(globalThis,'fetch',async url=>Response.json(String(url).includes('trip?')?{trips:[{cancelled:true,passList:[stop(1,'T10:00:00'),stop(2,'T10:10:00')]}]}:{stationboard:[{name:'5',stop:{departure:day+'T10:00:00',delay:0}}]}));
  const live=createLive({sessions:()=>[session],wanted:()=>job?[job]:[],onChange(){}}),key=[day,5,36000,'R1'].join('_');
  try{
    job={id:'t',train:{key,number:5,day,calls:trip[4],index},every:1};await live.now();
    assert.equal(live.values.get(key).cancelled,true);
    clock+=140e3;job={id:'s1',station:1,every:1};await live.now();
    assert.equal(live.values.get(key).cancelled,true);
    clock+=140e3;
    const pending=live.now();
    live.forget();await pending;
    assert.equal(live.values.size,0);
  }finally{delete globalThis.document;delete globalThis.navigator;}
});

test('the last journeys before an hour are really the last ones',()=>{
  const edition=editions.at(-1),index=data('index-'+edition.year);createStations(index);
  // A Wednesday and a Friday, whose night has more trains: from four in the afternoon to four in the morning.
  for(const day of ['2027-01-13','2027-01-15']){
    const now=momentOf(day,16*3600),end=28*3600,sessions=targetsFor(now,editions,12*3600).map(({day,offset,buckets})=>({day,offset,index,trips:[...new Map(buckets.flatMap(b=>decodeTrips(data('trips-'+edition.year+'-'+b),service=>runs(index.services,service,day))).map(trip=>[trip[0],trip])).values()]})),planner=createPlanner(sessions,day);
    for(const [from,to] of [['Lausanne','Bern'],['Genève','Zürich HB'],['Zermatt','St. Gallen'],['Olten','Luzern']])for(const limit of [end,19*3600]){
      const title=[day,from,to,limit].join(' '),list=planner.before(from,to,limit,{count:3}),[best]=list;
      assert.ok(list.length,title);
      list.forEach((j,n)=>assert.ok(j.arrival<=limit&&j.departure<j.arrival&&j.from===from&&j.to===to&&(!n||j.departure<=list[n-1].departure),title));
      // Leaving a minute later never arrives in time.
      assert.ok(planner.search(from,to,best.departure+60).every(j=>j.arrival>limit),title+' could leave later');
      for(const j of planner.before(from,to,limit,{changes:0}))assert.equal(j.changes,0);
      const without=planner.before(from,to,limit,{cancelled:new Set([best.trains[0].key])});
      assert.ok(without.every(j=>j.trains.every(leg=>leg.key!==best.trains[0].key)),title);
    }
  }
});

test('a journey says what to do next',()=>{
  const leg=(from,to,line)=>({from,to,train:{line}}),trains=[{leg:leg('A','B','IR15'),departure:100,arrival:200,board:{platform:'4'},leave:{platform:'7'}},{leg:leg('B','C','S1'),departure:300,arrival:400,board:{platform:'1'},leave:{platform:''}}];
  const at=seconds=>{const step=stepNow({trains,problem:''},seconds);return step&&[step.kind,step.at,step.platform,step.wait];};
  assert.deepEqual([at(40),at(150),at(250),at(350),at(400)],[['leave','A','4',60],['off','B','7',50],['change','B','1',50],['off','C','',50],null]);
  assert.equal(stepNow({trains,problem:'missed'},150),null);
  // Before getting off, the next train is known; at the end there is none.
  assert.deepEqual(stepNow({trains,problem:''},150).next,{line:'S1',at:'B',platform:'1',departure:300});assert.equal(stepNow({trains,problem:''},350).next,null);
});

test('a board shows the direct trains to a place, with their arrival there',()=>{
  const index={stations:[['Bern',0,0,'',1],['Olten',0,0,'',2],['Basel SBB',0,0,'',3],['Thun',0,0,'',4],['Olten Hammer',0,0,'',5]]},trip=(number,calls)=>[number,'IC'+number,number,0,calls,'11'];
  const sessions=[{day:'2027-01-13',offset:0,index,trips:[trip(1,[0,50,100,4,150,150,1,200,210,2,300,300]),trip(2,[0,50,120,3,200,200]),trip(3,[2,10,20,0,130,140,3,220,220])]}],list=departures(sessions,momentOf('2027-01-13',90),'Bern');
  const found=query=>towards(list,query).map(d=>[d.number,d.stop,d.arrival]);
  assert.deepEqual(found('Olten'),[[1,'Olten',200]]);assert.deepEqual(found('ham'),[[1,'Olten Hammer',150]]);assert.deepEqual(found('Bâle'),[[1,'Basel SBB',300]]);assert.deepEqual(found('Thoune').map(d=>d[0]),[2,3]);assert.deepEqual(found('Genève'),[]);
});

test('two stations in one question are a journey',()=>{
  const places=['Bern','Lausanne','St. Gallen','Thun','Bern Bümpliz Nord'].map(name=>({name,search:searchable(name)}));
  assert.deepEqual(['lausanne bern','Saint-Gall à Thoune','Berne → st gallen','lausanne','lausanne xyz','bern bern'].map(q=>searchRoute(places,q)),[['Lausanne','Bern'],['St. Gallen','Thun'],['Bern','St. Gallen'],null,null,null]);
});

test('every text exists in the four languages',()=>{
  const plain=text=>text.replaceAll('\u00a0',' ').trim(),rows=new Map(words.map(row=>[row[0],row])),marks=text=>[...text.matchAll(/\{(?:de )?(\d)\}/g)].map(([,n])=>n).sort().join();
  assert.equal(rows.size,words.length,'a text is there twice');
  for(const row of words){
    assert.equal(row.length,4,row[0]);assert.equal(row[0],plain(row[0]),'the key has ordinary spaces');
    for(const text of row){assert.ok(text,row[0]);assert.equal(marks(text),marks(row[0]),row[0]);assert.doesNotMatch(text,/ß| {2}|'/,text);}
    // French writes a space before these signs, the others do not.
    for(const text of row.slice(1))assert.doesNotMatch(text,/ [:;?!]|« /,text);
    for(const n of [1,2,3])assert.equal(/[.…?]$/.test(row[n]),/[.…?]$/.test(row[0]),row[n]);
  }
  const used=new Set();
  for(const name of modules)for(const [,args] of read('web/'+name).matchAll(/\b(?:say|many)\(((?:'(?:[^'\\]|\\.)*',?)+)/g))for(const [,text] of args.matchAll(/'((?:[^'\\]|\\.)*)'/g))used.add(plain(text.replaceAll('\\u00a0',' ')));
  assert.ok(used.size>150);
  for(let hour=0;hour<24;hour++)used.add(greeting(hour));
  for(const [,text] of read('web/app.js').matchAll(/problem=(?:targets\.length\?''\:)?'([^']+)'/g))used.add(text);
  const page=html.slice(html.indexOf('<main')).replace(/<div id="intro"[\s\S]*?<p id="status"/,'<p id="status"').replace(/<(svg|time|noscript)[\s\S]*?<\/\1>/g,'');
  for(const [,,inside,between] of page.matchAll(/ (aria-label|title|placeholder)="([^"]*)"|>([^<>]+)</g)){const text=plain(inside??between);if(/\p{L}/u.test(text))used.add(text);}
  const same=/^(FR|DE|IT|EN|Français|Deutsch|Italiano|English|S-Bahn|RailView \d.*)$/;
  assert.deepEqual([...used].filter(text=>!rows.has(text)&&!same.test(text)),[],'without translation');
  const names=[...Object.values(liveries).map(l=>l.name),...Object.values(companies).map(c=>c.name)];
  assert.deepEqual(names.filter(name=>/^(Automotrice|Chemins|Rame|Train|Tram|Voitures|Petit)\b|, (train|voitures)|étage/.test(name)&&!/^Tramlink/.test(name)&&!rows.has(name)),[]);
  const known=new Set([...used,...names]);assert.deepEqual([...rows.keys()].filter(text=>!known.has(text)&&text!=='RailView : carte des trains en Suisse'),[],'no longer used');
});

test('disruptions keep the trains and the stations they name, in four languages',()=>{
  const say=(de,fr)=>({translation:[{language:'de',text:de},{language:'fr',text:fr}]}),trip=(number,agencyId='11',startDate='20270113')=>({agencyId,trip:{originalTripId:'ch:1:sjyid:100001:'+number+'-001',startDate}});
  const now=Date.parse('2027-01-13T12:00:00Z')/1000,entity=(alert,over={})=>({alert:{activePeriod:[{start:String(now-60),end:String(now+3600)}],cause:'TECHNICAL_PROBLEM',...alert,...over}});
  const feed={header:{timestamp:String(now)},entity:[
    entity({informedEntity:[trip(779),{agencyId:'11',stopId:'ch:1:sloid:3000:4:7'},{agencyId:'nobody',stopId:'8501000'}],headerText:say('Unterbruch <b>A</b> &amp; B','Interruption A & B'),descriptionText:say('Der <a href="x">Link</a>.','Le lien.')}),
    entity({informedEntity:[trip(781)],headerText:say('Unterbruch <b>A</b> &amp; B','Interruption A & B'),descriptionText:say('Der <a href="x">Link</a>.','Le lien.')}),
    entity({informedEntity:[trip(1)],headerText:say('Information','Information'),descriptionText:say('Voll','Com<scr<b>ipt>plet &amp;lt;')},{cause:'CONSTRUCTION'}),
    entity({informedEntity:[trip(2)],headerText:say('Alt','Vieux'),descriptionText:say('Alt','Vieux')},{activePeriod:[{start:'1',end:String(now-1)}]}),
    entity({informedEntity:[{agencyId:'801',routeId:'96-300-4',stopId:'ch:1:sloid:3000'}],headerText:say('Bus','Bus'),descriptionText:say('Bus','Bus')}),{},{alert:{}}]};
  const {time,alerts}=compact(feed,now);
  assert.equal(time,now);assert.equal(alerts.length,2);
  assert.deepEqual([alerts[0].trains,alerts[0].stations,alerts[0].title[0],alerts[0].title[2],alerts[0].text[1]],[['11:779:2027-01-13','11:781:2027-01-13'],[8503000],'Interruption A & B','Unterbruch A & B','Der Link.']);
  assert.deepEqual([alerts[1].title,alerts[1].works],[null,true]);
  assert.deepEqual([stationOf('8503000:0:7'),stationOf('ch:1:sloid:82929'),stationOf('Parent8503000'),stationOf(null)],[8503000,8582929,0,0]);
  // The page believes nothing that does not have the right form.
  const read=readAlerts({time:now,alerts:[...alerts,null,{},{text:['a'],start:1,end:2,trains:['x']},{...alerts[0],trains:7,stations:[1.5,'x']}]});
  assert.equal(read.trains.get('11:779:2027-01-13').length,1);assert.equal(read.stations.get(8503000).length,1);assert.equal(read.trains.size,3);assert.equal(readAlerts('no').trains.size,0);
  assert.deepEqual(tell(alerts[0],0),['Interruption A & B','Le lien.']);assert.deepEqual(tell(alerts[1],0),['Comscriptplet &lt;','']);
  const long={title:null,text:Array(4).fill('Une première phrase assez longue pour compter. '+'Encore des mots qui suivent. '.repeat(8))};assert.match(tell(long,0)[0],/[.…]$/);assert.ok(tell(long,0)[0].length<=141);
});

test('a train glides to its new place instead of jumping there',()=>{
  const index={stations:[['A',0,0,'',1],['B',1000,0,'',2],['C',2000,0,'',3]]},calls=[0,0,0,1,100,110,2,210,210],train=(times,pos=3,atPlatform=false)=>({key:'t',index,calls,times,offset:0,pos,atPlatform,from:index.stations[pos/3-1],to:index.stations[pos/3],start:times[pos-1],end:times[pos+1]});
  const slides=createSlides(1000),old=train(calls),late=train(calls.map((v,i)=>i>2&&i%3?v+100:v)),x=(t,time)=>slides.at(t,50,time)[0];
  assert.equal(x(old,0),500);assert.equal(x(late,0),250);
  slides.note([old],[late],50,1,0);
  const way=[0,100,200,300,400,500,600,700,800,900,999].map(time=>x(late,time));
  // From where it was, always the same way, without a leap, to where it is.
  assert.equal(way[0],500);assert.ok(Math.abs(way.at(-1)-250)<1);way.slice(1).forEach((v,i)=>assert.ok(v<=way[i]&&way[i]-v<75));
  assert.equal(slides.moving(999),true);assert.equal(slides.moving(1000),false);assert.equal(x(late,1000),250);
  // Another change on the way starts from what is on the screen.
  slides.note([old],[late],50,1,2000);const middle=x(late,2500);slides.note([late],[old],50,1,2500);assert.equal(x(old,2500),middle);
  // Nothing moves for a distance that does not show, or when nothing has changed.
  slides.clear();slides.note([old],[late],50,1000,3000);assert.equal(slides.moving(3000),false);slides.note([old],[{...old}],50,0,3000);assert.equal(slides.moving(3000),false);
  // Leaving a station between two calculations.
  const waits=train(calls,3,true),leaves=train(calls,6);slides.note([waits],[leaves],113,1,4000);assert.equal(slides.at(leaves,113,4000)[0],1000);
});

test('the delays of the whole country become expected times, and nothing strange gets in',()=>{
  const stop=(n,arrival,departure,more)=>({stopId:'ch:1:sloid:'+n+':1:2',...(arrival===null?{}:{arrival:{delay:arrival}}),...(departure===null?{}:{departure:{delay:departure}}),...more});
  const trip=(more,stops)=>({tripUpdate:{trip:{originalTripId:'ch:1:sjyid:100001:5-001',startTime:'10:00:00',startDate:'20270113',routeId:'91-5-j27-1',scheduleRelationship:'SCHEDULED',...more},stopTimeUpdate:stops}});
  const file=compactDelays({header:{timestamp:'1799999999'},entity:[trip({},[stop(1,null,-60),stop(2,125,130),stop(3,125,130),stop(4,30,null)]),trip({routeId:'92-5-j27-1'},[stop(1,0,60)]),trip({originalTripId:'87:87_LEX:5:000'},[stop(1,0,60)]),trip({scheduleRelationship:'CANCELED'},[]),{}]});
  // No early departure, no stop written twice for nothing, trains only.
  assert.deepEqual(file,{time:1799999999,trains:[[5,'2027-01-13',36000,0,8500001,-2,0,8500002,4,4,8500004,1,1],[5,'2027-01-13',36000,1]]});
  const stations=[1,2,3,4].map(n=>['S'+n,0,0,'',8500000+n]),calls=[0,36000,36000,1,36300,36360,2,36600,36660,3,36900,36900],row=file.trains[0];
  const times=apply(calls,stations,row);
  // The third stop keeps the delay of the second. Half a minute is told as no delay at all.
  assert.deepEqual(times,[0,35940,36000,1,36420,36480,2,36720,36780,3,36929,36929]);assert.equal(Math.round((times[10]-calls[10])/60),0);
  // Before the first stop that is named, its delay already counts; without any known stop there is nothing.
  assert.equal(apply(calls,stations,[5,'',0,0,8500003,4,4])[2],36120);assert.equal(apply(calls,stations,[5,'',0,0,99,4,4]),null);
  const session={day:'2027-01-13',offset:0,index:{stations},trips:[[7,'R1',5,0,calls,'x']]},key='2027-01-13_5_36000_R1',match=trains=>matchNation({time:1,trains},[session]);
  assert.equal(match([row])[0].key,key);assert.deepEqual(match([row])[0].calls,times);assert.equal(match([file.trains[1]])[0].cancelled,true);
  for(const bad of [null,7,[5],[...row,1],[5,'2027-01-13',36060,...row.slice(3)],[5,'2027-01-14',36000,...row.slice(3)],[5,'2027-01-13',36000,0,8500001,9999,9999],[5,'2027-01-13',36000,0,8500001,'<b>',0]])assert.deepEqual(match([bad]),[],String(bad));
  assert.deepEqual(matchNation(null,[session]),[]);assert.deepEqual(matchNation({time:1,trains:'x'},[session]),[]);
  // What was asked directly wins while it is more recent.
  const before=globalThis.document;globalThis.document={hidden:true,addEventListener(){}};let live;
  try{live=createLive({sessions:()=>[session],wanted:()=>[],onChange(){}});}finally{if(before===undefined)delete globalThis.document;else globalThis.document=before;}
  const entry=match([row])[0];
  live.lay([entry],Date.now()-60e3,3600e3);assert.equal(live.values.get(key).ground,true);
  live.values.set(key,{key,calls,platforms:{S1:'9'},load:2,time:Date.now()});
  live.lay([entry],Date.now()-30e3,3600e3);assert.equal(live.values.get(key).ground,undefined);
  live.lay([entry],Date.now()+1,3600e3);assert.deepEqual([live.values.get(key).ground,live.values.get(key).platforms.S1,live.values.get(key).load],[true,'9',2]);
  live.lay([],Date.now()+2,3600e3);assert.equal(live.values.size,0);
});

test('the coaches of the day are read with their platform sectors',()=>{
  // Two units, a restaurant that is not served, a closed coach, empty places before and after, and sectors in the other direction.
  const words='@D,F,[(1:18#VH;NF@C,%W2:14#BHP;NF,-2):11#BZ@B,(FA:8#KW,12):1],F@A,F',read=readFormation(words);
  assert.deepEqual(read,{coaches:[1,18,64+2,2,14,4+1+128,2,11,16+32,2,8,64+8,3,1,0],sectors:'DCCBB'});
  assert.equal(readFormation('@A,[LK,(2:1,2):2]').sectors,'AA');
  for(const bad of [null,'','@A,F,F','@A,[(CC:1)]','<b>','@A,[(2:1)@B@C]'])assert.equal(readFormation(bad),null,String(bad));
  const all=collect('2027-01-13'),stop=(uic,track,words)=>({scheduledStop:{stopPoint:{uic},track},formationShort:{formationShortString:words}});
  assert.equal(all.add('11:706',{formationsAtScheduledStops:[stop(1,'4',words),stop(2,null,null),stop(3,'7',words)]}),true);assert.equal(all.add('11:711',{}),false);all.add('33:712',{formationsAtScheduledStops:[stop(1,'2','@A,[(2:1,2):2]')]});
  const files=split(all.file),train={owner:'11',number:706,day:'2027-01-13'};
  assert.equal(files.length,100);assert.deepEqual(files[12].sets,[[2,1,64,2,2,0]]);assert.deepEqual(files[6].trains['11:706'],[1,'4',0,'DCCBB',3,'7',0,'DCCBB']);
  const at=stopOf(files[6],train,3);assert.equal(at.track,'7');
  assert.equal(stopOf(files[6],train,2),null);assert.equal(stopOf(files[6],{...train,day:'2027-01-14'},3),null);assert.equal(stopOf(null,train,3),null);assert.equal(stopOf(files[6],{...train,owner:'46'},3),null);
  for(const row of [[3,'7',9,'DCCBB'],[3,'7',0,'D'],[3,'7',0,'<b>BB'],[3,7,0,'DCCBB'],'x'])assert.equal(stopOf({...files[6],trains:{'11:706':row}},train,3),null,String(row));
  // The plan gives the seats, even written from the other end.
  const plan=[[3,9,9,0,0,0,1,0,0,20,0],[2,0,50,0,0,0,1,0,0,25,0],[2,0,60,0,0,0,1,0,0,25,0],[2,0,30,2,0,1,2,0,0,25,0],[1,40,0,0,0,0,1,0,0,25,1]],units=todayUnits(at,[{coaches:plan.slice(2)},{coaches:plan.slice(0,2)}],'7A-D');
  assert.deepEqual(units.map(u=>u.coaches.length),[3,2]);assert.deepEqual(units[0].coaches[0].slice(0,3),[1,40,0]);assert.equal(units[0].coaches[1][3],2);
  assert.deepEqual(units[0].places.slice(1),[{number:14,sector:'C',closed:false},{number:11,sector:'C',closed:true}]);
  // On another platform the letters mean nothing; without a plan nothing is invented.
  assert.equal(todayUnits(at,null,'8')[0].places[0].sector,'');assert.deepEqual(todayUnits(at,null,'7')[0].coaches[1],[2,0,0,-1,0,0,-1,0,0,0,0]);assert.equal(todayUnits(null,null,'7'),null);
});

test('a station also shows where the trains come from',()=>{
  const index={stations:[['A',0,0,'1',1],['B',0,0,'2',2],['C',0,0,'3',3]]},trip=(n,calls)=>[n,'IR'+n,n,0,calls,'11'],trips=[trip(1,[0,100,100,1,200,210,2,300,300]),trip(2,[1,150,150,2,250,250]),trip(3,[2,120,120,1,220,220])],sessions=[{day:'2027-01-13',offset:0,index,trips}],now=momentOf('2027-01-13',160);
  assert.deepEqual(arrivals(sessions,now,'B').map(d=>[d.number,d.destination,d.time,d.platform]),[[1,'A',200,'2'],[3,'C',220,'2']]);
  // The first stop of a train is no arrival, and its last one no departure.
  assert.deepEqual(arrivals(sessions,now,'A'),[]);assert.deepEqual(departures(sessions,now,'C'),[]);assert.deepEqual(arrivals(sessions,momentOf('2027-01-13',205),'B').map(d=>d.number),[3]);
  const live=new Map([['2027-01-13_1_100_IR1',{calls:[0,100,100,1,500,510,2,600,600],platforms:{B:'9'}}]]),late=arrivals(sessions,momentOf('2027-01-13',205),'B',live);
  assert.deepEqual(late.map(d=>[d.number,d.expected,d.platform,d.changed]),[[3,220,'2',false],[1,500,'9',true]]);
});

test('a journey can stop at a station on the way',()=>{
  const index={stations:[['A',0,0,'',1],['B',90000,0,'',2],['C',180000,0,'',3]]},trip=(n,calls)=>[n,'IR'+n,n,0,calls,'11'];
  // Train 1 goes through B. Train 2 leaves B too early to change; train 3 is the first that can be caught from train 4.
  const trips=[trip(1,[0,1000,1000,1,2000,2060,2,3000,3000]),trip(4,[0,4000,4000,1,5000,5000]),trip(2,[1,5060,5060,2,6000,6000]),trip(3,[1,5400,5400,2,6400,6400])],planner=createPlanner([{day:'2027-01-13',offset:0,index,trips}],'2027-01-13');
  const show=list=>list.map(j=>[j.departure,j.arrival,j.changes,j.via,j.trains.map(l=>l.train.number).join('+')]);
  const both=[[1000,3000,0,'B','1'],[4000,6400,1,'B','4+3']];
  assert.deepEqual(show(through(planner,'A','B','C',900)),both);
  assert.deepEqual(show(through(planner,'A','B','C',6500,{arrive:true})),both.toReversed());
  // The most changes allowed count for the whole journey.
  assert.deepEqual(show(through(planner,'A','B','C',900,{changes:0})),both.slice(0,1));assert.deepEqual(show(through(planner,'A','B','C',6500,{arrive:true,changes:0})),both.slice(0,1));
  // More time to change than there is: only the train that goes on remains.
  assert.deepEqual(show(through(planner,'A','B','C',900,{margin:600})),both.slice(0,1));
  assert.deepEqual(through(planner,'A','C','B',900),[]);
  const [one]=through(planner,'A','B','C',900);assert.deepEqual([one.legs.length,one.legs[0].from,one.legs[0].to,one.legs[0].start,one.legs[0].end],[1,'A','C',0,6]);
});

test('a journey becomes a calendar file',()=>{
  // Winter, summer, after midnight, and the nights when the hour changes.
  assert.deepEqual([['2027-01-13',30600],['2027-07-13',30600],['2027-01-13',90000],['2027-03-28',36000],['2027-10-31',36000]].map(([d,s])=>instant(d,s).toISOString()),['2027-01-13T07:30:00.000Z','2027-07-13T06:30:00.000Z','2027-01-14T00:00:00.000Z','2027-03-28T08:00:00.000Z','2027-10-31T09:00:00.000Z']);
  const file=calendar({id:'2027-01-13_5_1_IR15~0~6',day:'2027-01-13',departure:30600,arrival:34200},{title:'Zürich HB → Genève',place:'Zürich HB',notes:'08:30 Zürich HB, voie 4; IR15\n'+'Genève '.repeat(20)},new Date(0));
  assert.ok(file.startsWith('BEGIN:VCALENDAR\r\n')&&file.endsWith('END:VCALENDAR\r\n'));assert.match(file,/DTSTART:20270113T073000Z\r\nDTEND:20270113T083000Z/);assert.match(file,/voie 4\\; IR15\\nGen/);
  assert.ok(file.split('\r\n').every(line=>Buffer.byteLength(line)<=75));assert.doesNotMatch(file.replaceAll('\r\n',''),/\n/);
});

test('someone who waits knows how far the train is',()=>{
  const index={stations:[['A',0,0,'',1],['B',100000,0,'',2],['C',300000,0,'',3]]},calls=[0,1000,1000,1,2000,2100,2,3100,3100],at=(stop,seconds)=>{const r=approach({calls,index},calls,stop,seconds);return [r.state,r.metres===undefined?null:Math.round(r.metres),r.stops,r.near?.join(),r.wait];};
  // Not started, on its way, at the platform before, at mine, gone.
  assert.deepEqual([at(6,500),at(6,1500),at(6,2050),at(6,2600),at(6,3100)],[['far',22860,1,'A,true',2600],['far',19050,1,'A,false',1600],['far',15240,0,'B,true',1050],['far',7620,0,'B,false',500],['gone',null,undefined,undefined,undefined]]);
  assert.deepEqual([at(3,1500),at(3,2050),at(3,2100)],[['far',3810,0,'A,false',500],['here',0,0,'B,true',50],['gone',null,undefined,undefined,undefined]]);
  assert.deepEqual([at(0,100)[0],at(0,900)[0],at(0,1000)[0]],['far','here','gone']);
  const stop={track:'7',sectors:'-DCCBA',set:[2,1,64,2,2,0,2,3,0,2,4,0,2,5,0,2,6,32]};
  assert.deepEqual([sectorsOf(stop,'7A-D'),sectorsOf(stop,'8'),sectorsOf(null,'7')],[['B','D'],[],[]]);
});

test('a shared arrival is read again, and nothing else',()=>{
  const day='2027-01-13',one=day+'_5_1000_IR15~0~6',two=day+'_7_3500_S1~3~6';
  assert.deepEqual(readArrival(one+'|'+two),[{key:day+'_5_1000_IR15',start:0,end:6},{key:day+'_7_3500_S1',start:3,end:6}]);
  for(const bad of ['','x',one+'|',one.replace('~6','~5'),one.replace('~0~6','~6~0'),one.replace('IR15','<img src=x onerror=1>~'),Array(8).fill(one).join('|')])assert.equal(readArrival(bad),null,bad);
  const index={stations:[['A',0,0,'',1],['B',0,0,'',2],['C',0,0,'',3],['D',0,0,'',4]]},first={day,offset:9,index,line:'IR15',calls:[0,1000,1000,1,2000,2100,2,3100,3100]},second={day,offset:9,index,line:'S1',calls:[0,3500,3500,3,3600,3600,1,4000,4000]};
  const journey=compose(readArrival(one+'|'+two),[first,second],'2027-01-14');
  assert.deepEqual([journey.from,journey.to,journey.changes,journey.arrival,journey.legs.map(leg=>leg.walk?'walk':leg.from+leg.to)],['A','B',1,4000-86400,['AC','walk','DB']]);
  assert.equal(compose(readArrival(one),[{...first,calls:first.calls.slice(0,6)}],day),null);assert.equal(compose(readArrival(one),[null],day),null);
});

test('the screen that pours out of a button starts as the button and ends beyond the edges',async()=>{
  const {drop}=await import('../web/motion.js'),numbers=x=>drop({left:20,top:600,right:190,bottom:650},390,844,x),first=numbers(0),last=numbers(1);
  let previous=first;
  for(let i=1;i<=24;i++){
    const list=numbers(i/24);
    assert.equal(list.length,4);assert.ok(list.every(Number.isFinite));
    assert.ok(list[0]<=previous[0]&&list[1]<=previous[1]&&list[2]>=previous[2]&&list[3]>=previous[3]);
    previous=list;
  }
  const xs=list=>list.filter((_,i)=>i%2===0),ys=list=>list.filter((_,i)=>i%2===1);
  assert.deepEqual([Math.min(...xs(first)),Math.max(...xs(first)),Math.min(...ys(first)),Math.max(...ys(first))],[20,190,600,650]);
  assert.ok(Math.min(...xs(last))<-40&&Math.max(...xs(last))>430&&Math.min(...ys(last))<-40&&Math.max(...ys(last))>884);
});

test('a late train does not take the place of one that leaves before it',()=>{
  const index={stations:[['A',0,0,''],['B',0,0,'']],services:[]},trip=(id,time)=>[id,'S1',id,0,[0,time,time,1,time+600,time+600],''];
  const sessions=[{day:'2027-01-13',offset:0,index,trips:[trip(1,100),trip(2,200),trip(3,300)]}],now=momentOf('2027-01-13',50);
  const [first]=departures(sessions,now,'A'),live=new Map([[first.key,{calls:[0,900,900,1,1500,1500]}]]);
  assert.deepEqual(departures(sessions,now,'A',live,{limit:2}).map(d=>d.number),[2,3]);
  assert.deepEqual(departures(sessions,now,'A',live).map(d=>d.number),[2,3,1]);
});

test('settings index shows only active journey limits',()=>{
  assert.equal(journeyLimits('0','any'),'Standard');
  assert.equal(journeyLimits('3','any'),'+3\u00a0min');
  assert.equal(journeyLimits('0','0'),'Direct');
  assert.equal(journeyLimits('6','1'),'+6\u00a0min, 1 au plus');
});
