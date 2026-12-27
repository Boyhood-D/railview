// Rebuilds web/data from the official timetable.
//   node scripts/update-data.mjs                 downloads the current timetable (and the next one when it exists)
//   node scripts/update-data.mjs timetable.zip   uses local GTFS archives instead
import {createWriteStream,mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {fileURLToPath} from 'node:url';
import {gunzipSync} from 'node:zlib';
import {compactServices} from './compact-services.mjs';
import {readRail} from './gtfs.mjs';
import {buildPaths} from './paths.mjs';
import {encodeNetwork,encodeTrips,simplify,writeSite} from './web-data.mjs';
import {createBorder,inside} from '../web/geo.js';
import {timeNow} from '../web/trains.js';

const root=fileURLToPath(new URL('../',import.meta.url));
const network={borders:[],lakes:[],lines:[]};
for(const row of gunzipSync(readFileSync(join(root,'source/network.gz'))).toString().split('\n')){
  const [kind,points,start,end,startNumber,endNumber]=row.split('\t'),line=simplify(points.split(' ').map(Number),1);
  if(kind==='B')network.borders.push(line);
  else if(kind==='L')network.lakes.push(line);
  else network.lines.push({points:line,start,end,startNumber:Number(startNumber),endNumber:Number(endNumber)});
}
const border=createBorder(network.borders);

function bucketsOf(trips){
  const buckets=Array.from({length:8},()=>[]);
  for(const trip of trips)for(let a=Math.floor(trip[4][1]/21600);a<=Math.min(7,Math.floor(trip[4].at(-1)/21600));a++)buckets[a].push(trip);
  return buckets;
}
// A trip matters when a stop, or the way between two stops, is in Switzerland.
function crossesSwitzerland(stations){
  const at=stations.map(({row,number})=>inside(border,row[1],row[2])||String(number).startsWith('85')&&number>=8500000),pairs=new Map();
  return ({4:calls})=>{
    for(let i=0;i<calls.length;i+=3)if(at[calls[i]])return true;
    for(let i=3;i<calls.length;i+=3){
      const key=calls[i-3]*65536+calls[i];
      if(!pairs.has(key)){
        const a=stations[calls[i-3]].row,b=stations[calls[i]].row,steps=60;
        pairs.set(key,Array.from({length:steps},(_,n)=>n/steps).some(f=>inside(border,a[1]+(b[1]-a[1])*f,a[2]+(b[2]-a[2])*f)));
      }
      if(pairs.get(key))return true;
    }
    return false;
  };
}
function edition(archive,data){
  return readRail(archive).then(({first,last,services,stations,trips})=>{
    const swiss=trips.filter(crossesSwitzerland(stations)),used=new Map();
    for(const trip of swiss){
      for(let i=0;i<trip[4].length;i+=3){
        const id=trip[4][i];
        if(!used.has(id))used.set(id,used.size);
        trip[4][i]=used.get(id);
      }
    }
    swiss.forEach((trip,id)=>{trip[0]=id;});
    const kept=[...used.keys()].map(id=>stations[id]),year=Number(last.slice(0,4)),buckets=bucketsOf(swiss);
    const {paths,pairs,matched,total}=buildPaths(kept,swiss,network.lines);
    data['index-'+year]={services:compactServices(services,buckets,first,last),stations:kept.map(({row,number})=>[...row,number])};
    data['paths-'+year]={paths,pairs};
    buckets.forEach((rows,i)=>{if(rows.length)data['trips-'+year+'-'+i]=encodeTrips(rows);});
    console.log(year+':',first,'to',last+',',swiss.length+' of '+trips.length+' trips,',kept.length+' stops,',matched+' of '+total+' stop pairs on the rails');
    if(swiss.length<20000)throw Error('Far fewer trains than expected: the timetable was not replaced');
    return {year,first,last,buckets:buckets.map(rows=>rows.length)};
  });
}
async function download(year,directory){
  const response=await fetch('https://data.opentransportdata.swiss/en/dataset/timetable-'+year+'-gtfs2020/permalink',{signal:AbortSignal.timeout(600000)});
  if(response.status===404)return null; // The next timetable is not published yet.
  if(!response.ok)throw Error('Timetable '+year+': the server answered '+response.status);
  if(!response.url.startsWith('https://'))throw Error('The timetable must come over HTTPS');
  const file=join(directory,year+'.zip');
  await pipeline(Readable.fromWeb(response.body),createWriteStream(file));
  return file;
}

const directory=mkdtempSync(join(tmpdir(),'railview-'));
try{
  let archives=process.argv.slice(2);
  if(!archives.length){
    // A timetable year starts on the Sunday after the second Saturday of December: around it, both are needed.
    const now=new Date(),year=now.getUTCFullYear(),month=now.getUTCMonth(),day=now.getUTCDate();
    const years=month<10?[year]:month===10||day<21?[year,year+1]:[year+1];
    for(const wanted of years){
      const file=await download(wanted,directory);
      if(file)archives.push(file);
      else if(wanted===years[0])throw Error('Timetable '+wanted+' is not available');
    }
  }
  const data={network:encodeNetwork({b:network.borders,l:network.lakes,r:network.lines.map(line=>line.points)},0)},editions=[];
  for(const archive of archives)editions.push(await edition(archive,data));
  editions.sort((a,b)=>a.year-b.year);
  const today=timeNow().day;
  if(process.argv.length<3&&!editions.some(e=>today>=e.first&&today<=e.last))throw Error('No timetable covers today: nothing was replaced');
  writeSite(join(root,'web/data'),data,editions);
}finally{rmSync(directory,{recursive:true,force:true});}
