// Adds the planned coaches and the expected crowding of the trains to web/data:
// node scripts/train-data.mjs [--no-occupancy]
import {createWriteStream,mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {gunzipSync} from 'node:zlib';
import {decodeTrips} from '../web/data.js';
import {sectionOf} from '../web/formation.js';
import {timeNow} from '../web/trains.js';
import {coaches,formations as list,toilets} from './rolling-stock.mjs';
import {writeSite} from './web-data.mjs';
import {openZip} from './zip.mjs';

// Block names come from the network: only the names of the list count.
const formations=Object.assign(Object.create(null),list);
const root=fileURLToPath(new URL('..',import.meta.url)),DAY=86400000;
const FORMATIONS='https://data.sbb.ch/api/explore/v2.1/catalog/datasets/jahresformation/';
const OCCUPANCY='https://data.opentransportdata.swiss/en/dataset/occupancy-forecast-json-dataset/permalink';
export const OPERATORS=[11,33,65,82,86],DAYS=6;
const levels={unknown:0,manySeatsAvailable:1,fewSeatsAvailable:2,standingRoomOnly:3};

// A timetable year starts on the Sunday after the second Saturday of December before it.
export function periodStart(year){
  const first=new Date(Date.UTC(year-1,11,1)).getUTCDay();
  return Date.UTC(year-1,11,1+(6-first)+8);
}
const seconds=text=>{const [,days,h,m,s]=text?.match(/^(?:(\d+) )?(\d+):(\d+):(\d+)$/)??[];return h?((days??0)*24+ +h)*3600+m*60+ +s:null;};
const date=text=>text?Date.parse(text.slice(0,10)):null;

// Rows of the SBB list → {number: [[weekdays, [block, start, end]…]…]}, times in minutes.
// One row is one set of coaches on one weekday and season; coupled sets have different rotations.
export function planFormations(rows,year){
  const start=periodStart(year),end=periodStart(year+1),trains=new Map(),plans=new Map();
  for(const row of rows){const number=Math.round(row.zug);if(number>0)(trains.get(number)??trains.set(number,[]).get(number)).push(row);}
  for(const [number,list] of trains){
    // Rows bound to a written list of dates cannot be read safely: their trains are left out.
    if(list.some(row=>{const code=Math.round(row.tl_vp);return code<11||code>77||code%10<1||code%10>7;}))continue;
    const sets=list.map(row=>{
      const code=Math.round(row.tl_vp);
      return {from:Math.floor(code/10)-1,to:code%10-1,first:date(row.von0)??start,last:date(row.bis0)??end,a:seconds(row.von),b:seconds(row.bis),block:row.block_bezeichnung,id:row.umlauf+'|'+row.tl};
    });
    if(sets.some(set=>set.a===null||set.b===null||!set.block))continue;
    const days=new Map();
    for(let weekday=0;weekday<7;weekday++){
      const count=new Map(),today=sets.filter(({from,to})=>from<=to?weekday>=from&&weekday<=to:weekday>=from||weekday<=to);
      if(!today.length)continue;
      // The usual composition of that weekday is the one of most weeks.
      for(let day=start+(weekday+1)%7*DAY;day<end;day+=7*DAY){
        const found=new Map();
        for(const set of today)if(day>=set.first&&day<=set.last){
          const key=set.id+'|'+set.block,old=found.get(key);
          if(old&&set.a<=old.b+1200&&set.b>=old.a-1200){old.a=Math.min(old.a,set.a);old.b=Math.max(old.b,set.b);}
          else found.set(old?key+set.a:key,{block:set.block,a:set.a,b:set.b});
        }
        if(!found.size)continue;
        const plan=JSON.stringify([...found.values()].filter(({block})=>formations[block]?.length!==0).map(({block,a,b})=>[block,Math.round(a/60),Math.round(b/60)]).sort((x,y)=>x[1]-y[1]||y[2]-x[2]||(x[0]<y[0]?-1:1)));
        count.set(plan,(count.get(plan)??0)+1);
      }
      const usual=[...count].sort((a,b)=>b[1]-a[1])[0]?.[0];
      if(usual&&usual!=='[]'&&JSON.parse(usual).every(([block])=>formations[block]))days.set(usual,(days.get(usual)??0)|1<<weekday);
    }
    if(days.size)plans.set(number,[...days].map(([plan,mask])=>[mask,...JSON.parse(plan)]));
  }
  return plans;
}
// Keeps the plans that fit a train of the published timetable, with short numbers instead of names.
export function encodeFormations(plans,trips,year){
  const blocks=[],ids=new Map(),result={};
  const known=new Map();for(const trip of trips)if(trip[5]==='11'||trip[5]===11)(known.get(trip[2])??known.set(trip[2],[]).get(trip[2])).push(trip[4]);
  for(const [number,list] of plans){
    const trains=known.get(number)??[],kept=list.filter(([,...units])=>trains.some(calls=>units.every(([,a,b])=>sectionOf(calls,a,b))));
    if(!kept.length)continue;
    result[number]=kept.map(([mask,...units])=>[mask,...units.map(([block,a,b])=>{
      if(!ids.has(block)){ids.set(block,blocks.length);blocks.push([toilets[block]??0,...formations[block].map(name=>coaches[name])]);}
      return [ids.get(block),a,b];
    })]);
  }
  return {year,blocks,trains:result};
}
// One operator and day: train number → [station, level, station, level…], written only where the level changes.
// A level is 4 × first class + second class, from 0 (unknown) to 3 (standing room only).
export function encodeOccupancy(trains){
  const result={};
  for(const {trainNumber,sections} of trains){
    const number=Number(trainNumber),changes=[];
    if(!Number.isInteger(number)||number<=0)continue;
    for(const {departureStationId,expectedDepartureOccupancies=[]} of sections??[]){
      const of=fare=>levels[expectedDepartureOccupancies.find(o=>o.fareClass===fare)?.occupancyLevel]??0,level=4*of('firstClass')+of('secondClass');
      if(level!==(changes.at(-1)??0))changes.push(Number(departureStationId),level);
    }
    if(changes.length)result[number]=changes;
  }
  return result;
}

async function readFormations(){
  const get=async path=>{const response=await fetch(FORMATIONS+path,{signal:AbortSignal.timeout(180000)});if(!response.ok)throw Error('Formations: the server answered '+response.status);return response.json();};
  const {results}=await get('records?select=beginnfahrplanperiode&group_by=beginnfahrplanperiode&limit=100');
  const period=results.map(r=>r.beginnfahrplanperiode).filter(name=>/^Fpl-20\d\d(-\w+)?$/.test(name??'')).sort().at(-1);
  if(!period)throw Error('No formation list was found');
  const rows=await get('exports/json?'+new URLSearchParams({select:'zug,umlauf,tl,tl_vp,von,bis,von0,bis0,block_bezeichnung',where:"beginnfahrplanperiode='"+period+"'"}));
  if(rows.length<20000)throw Error('Far fewer formations than expected');
  return {year:Number(period.slice(4,8)),rows};
}
async function readOccupancy(){
  const directory=mkdtempSync(join(tmpdir(),'railview-')),file=join(directory,'occupancy.zip');
  try{
    const response=await fetch(OCCUPANCY,{signal:AbortSignal.timeout(300000)});
    if(!response.ok||!response.url.startsWith('https://'))throw Error('Occupancy: the server answered '+response.status);
    await pipeline(Readable.fromWeb(response.body),createWriteStream(file));
    const zip=await openZip(file),today=Date.parse(timeNow().day),files={};
    // Yesterday too: its night trains are still on their way.
    for(let n=-1;n<DAYS;n++){
      const day=new Date(today+n*DAY).toISOString().slice(0,10),operators={};
      for(const operator of OPERATORS){
        const stream=zip.stream(day+'/operator-'+operator+'.json',256*1024**2);
        if(!stream)continue;
        const parts=[];for await(const part of stream)parts.push(part);
        const {trains,opDate}=JSON.parse(Buffer.concat(parts));
        if(opDate===day)operators[operator]=encodeOccupancy(trains);
      }
      if(Object.keys(operators).length)files['occupancy-'+day]=operators;
    }
    if(!Object.keys(files).length)throw Error('Occupancy: no forecast for the next days');
    return files;
  }finally{rmSync(directory,{recursive:true,force:true});}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const directory=join(root,'web/data'),{files,editions}=JSON.parse(readFileSync(join(directory,'manifest.json'),'utf8')),data={};
  for(const [name,path] of Object.entries(files))if(!/^(formation|occupancy)-/.test(name))data[name]=JSON.parse(gunzipSync(readFileSync(join(directory,path))));
  // The timetable never waits for these extras: a source that fails is left out and reported.
  const [formation,occupancy]=await Promise.allSettled([readFormations().then(({rows,year:planned})=>{
    const plans=planFormations(rows,planned);
    return Object.fromEntries(editions.map(({year,buckets})=>['formation-'+year,encodeFormations(plans,buckets.flatMap((_,i)=>data['trips-'+year+'-'+i]?decodeTrips(data['trips-'+year+'-'+i]):[]),planned)]));
  }),process.argv.includes('--no-occupancy')?{}:readOccupancy()]);
  for(const [name,file] of Object.entries(formation.value??{})){data[name]=file;console.log(name+': coaches of',Object.keys(file.trains).length,'trains, planned in',file.year);}
  if(occupancy.status==='fulfilled'){Object.assign(data,occupancy.value);console.log('Crowding of',Object.keys(occupancy.value).length,'days');}
  writeSite(directory,data,editions);
  for(const {status,reason} of [formation,occupancy])if(status==='rejected'){console.error('::warning::'+String(reason?.message??reason).replace(/\s+/g,' '));process.exitCode=1;}
}
