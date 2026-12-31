// Reads the coaches of today's trains and the platform sector where each one stops: node scripts/sectors.mjs FOLDER long|regional
// One question for each train, so slowly: the service allows 50 a minute and 20,000 a day. `most` keeps a day below that, whatever
// happens: six readings of long-distance trains and one of the others make 18,100 at the very most, about 13,000 in practice.
// The key of opentransportdata.swiss comes from the environment (TRAININFO) and is never written anywhere.
import {writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {pathToFileURL} from 'node:url';
import {decodeTrips} from '../web/data.js';
import {groupOf,runs} from '../web/trains.js';

const API='https://api.opentransportdata.swiss/formation/v2/formations_stop_based',SITE='https://boyhood-d.github.io/railview/data/',EVERY=1500;
// The companies of the timetable that publish their trains, with the name the service gives them. The others answer nothing.
export const readings={
  long:{most:1600,publishers:{11:'SBBP',33:'BLSP',82:'SOB',86:'ZB',72:'RhB'}},
  regional:{most:8500,publishers:{11:'SBBP',33:'BLSP',65:'THURBO',72:'RhB'}}
};
export const signs={wheelchair:1,bikes:2,food:4,family:8,business:16,closed:32,first:64,unserved:128};
const kinds={1:[1,0],2:[2,0],12:[3,0],W1:[1,signs.food],W2:[2,signs.food],WR:[0,signs.food],FA:[2,signs.family]},offers={BHP:signs.wheelchair,VH:signs.bikes,VR:signs.bikes,FZ:signs.family,BZ:signs.business};
// "@A,F,[(1:1#VH;NF@B,2):2],F": after @ the sector that begins, between [ and ] the train, between ( and ) the coaches one can walk through.
// Gives {coaches:[class, number, signs, …], sectors:'AB'}, or null for a vehicle the page cannot draw.
export function readFormation(words){
  const coaches=[];let sector='-',sectors='',inside=false;
  for(const part of String(words??'').split(',')){
    const [,body,next]=part.match(/^([^@]*)(?:@([A-Z]))?$/)??[];
    if(body===undefined)return null;
    if(body.includes('['))inside=true;
    const [,state,kind,number,more='']=body.replace(/[[\]()]/g,'').match(/^([-=>%]*)([A-Z0-9]*)(?::(\d{1,3}))?(?:#([A-Z;]*))?$/)??[];
    if(state===undefined)return null;
    if(inside&&kind&&!['F','LK','X'].includes(kind)){
      if(!kinds[kind])return null;
      let [type,sign]=kinds[kind];
      for(const offer of more.split(';'))sign|=offers[offer]??0;
      if(state.includes('-'))sign|=signs.closed;
      // The coach is open, its restaurant is not.
      if(state.includes('%'))sign|=signs.unserved;
      if(body.includes('(')||!coaches.length)sign|=signs.first;
      coaches.push(type,Number(number)||0,sign);sectors+=sector;
    }
    if(body.includes(']'))inside=false;
    if(next)sector=next;
  }
  return coaches.length?{coaches,sectors}:null;
}
// Two companies can use the same number on the same day, so a train is named "company:number".
// {day, sets:[[class, number, signs, …]…], trains:{name:[station, track, set, sectors, …]}}
export function collect(day){
  const sets=[],known=new Map(),trains={};
  return {
    file:{day,sets,trains},
    add(name,answer){
      const row=[];
      for(const {scheduledStop:stop,formationShort:short} of answer?.formationsAtScheduledStops??[]){
        const read=readFormation(short?.formationShortString),station=Number(stop?.stopPoint?.uic);
        if(!read||!station)continue;
        const key=read.coaches.join();
        if(!known.has(key)){known.set(key,sets.length);sets.push(read.coaches);}
        row.push(station,String(stop.track??'').slice(0,8),known.get(key),read.sectors);
      }
      if(row.length)trains[name]=row;
      return row.length>0;
    }
  };
}
// Trains are spread over a hundred files by the last two digits of their number, so a page reads only a few kilobytes.
export function split({day,sets,trains}){
  return Array.from({length:100},(_,part)=>{
    const used=new Map(),own={day,sets:[],trains:{}};
    for(const [name,row] of Object.entries(trains))if(Number(name.split(':')[1])%100===part)own.trains[name]=row.map((value,i)=>{
      if(i%4!==2)return value;
      if(!used.has(value)){used.set(value,own.sets.length);own.sets.push(sets[value]);}
      return used.get(value);
    });
    return own;
  });
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [folder,kind]=process.argv.slice(2),{most,publishers}=readings[kind]??{};
  if(!folder||!most)throw Error('Usage: node scripts/sectors.mjs FOLDER long|regional');
  const get=async name=>{const response=await fetch(SITE+name,{signal:AbortSignal.timeout(60000)});if(!response.ok)throw Error(name+': '+response.status);return Buffer.from(await response.arrayBuffer());};
  const manifest=JSON.parse(await get('manifest.json')),load=async name=>JSON.parse(gunzipSync(await get(manifest.files[name])));
  const [day,time]=new Date().toLocaleString('sv-SE',{timeZone:'Europe/Zurich'}).split(' '),[h,m]=time.split(':').map(Number),now=h*3600+m*60;
  const edition=manifest.editions.find(e=>day>=e.first&&day<=e.last);
  if(!edition)throw Error('No timetable for '+day);
  const index=await load('index-'+edition.year),wanted=new Map();
  for(const [bucket,exists] of edition.buckets.entries())if(exists)for(const [,line,number,,calls,owner] of decodeTrips(await load('trips-'+edition.year+'-'+bucket),service=>runs(index.services,service,day)))
    if(number&&publishers[owner]&&(groupOf(line||'')==='long')===(kind==='long')&&calls.at(-2)>now)wanted.set(owner+':'+number,calls[2]);
  // The next departures first: if the reading stops, what matters most is there.
  const list=[...wanted].sort((a,b)=>a[1]-b[1]).slice(0,most),result=collect(day);let found=0,failed=0;
  for(const [name] of list){
    const next=Date.now()+EVERY,[owner,number]=name.split(':');
    try{
      const response=await fetch(API+'?'+new URLSearchParams({evu:publishers[owner],operationDate:day,trainNumber:number}),{headers:{Authorization:'Bearer '+process.env.TRAININFO,'User-Agent':'RailView'},signal:AbortSignal.timeout(30000)});
      // Refused: asking again would only make it worse.
      if([401,403,429].includes(response.status)){console.log('::warning::Refused with '+response.status);break;}
      if(response.ok?result.add(name,await response.json()):(await response.text(),false))found++;else failed++;
    }catch{failed++;}
    await new Promise(done=>setTimeout(done,Math.max(0,next-Date.now())));
  }
  console.log(found+' trains of '+list.length+', '+failed+' without an answer');
  if(!found||found*4<list.length)throw Error('Too few trains');
  split(result.file).forEach((file,part)=>writeFileSync(folder+'/'+part+'.json',JSON.stringify(file)));
}
