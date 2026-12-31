// Reads the rail trips of a Swiss GTFS ZIP: route types 2 and 100 to 117, without metros, trams and funiculars.
import {openZip} from './zip.mjs';

export function parseRow(line){
  const fields=[];
  let p=0;
  for(;;){
    let value='';
    if(line[p]==='"'){
      for(p++;;){
        const quote=line.indexOf('"',p);
        if(quote<0)return null; // The quoted field continues on the next line.
        value+=line.slice(p,quote);p=quote+1;
        if(line[p]!=='"')break;
        value+='"';p++;
      }
    }
    const comma=line.indexOf(',',p);
    fields.push((value+line.slice(p,comma<0?undefined:comma)).trim());
    if(comma<0)return fields;
    p=comma+1;
  }
}
const LONGEST=1<<20;
async function* chunksOfLines(stream){
  const decoder=new TextDecoder(); // Drops the byte order mark.
  let rest='';
  for await(const chunk of stream){
    const text=rest+decoder.decode(chunk,{stream:true}),end=text.lastIndexOf('\n');
    rest=text.slice(end+1);
    // A damaged file must fail quickly instead of being read again and again.
    if(rest.length>LONGEST)throw Error('A line of the timetable is far too long');
    if(end>=0)yield text.slice(0,end).split('\n');
  }
  rest+=decoder.decode();
  if(rest)yield [rest];
}
// Calls visit(row) with the requested columns in order; missing columns are ''.
export async function readTable(zip,name,columns,visit,{required=true,skip}={}){
  const stream=zip.stream(name);
  if(!stream){if(required)throw Error('Missing file: '+name);return;}
  let picks,pending='';
  for await(const lines of chunksOfLines(stream))for(let line of lines){
    // The fast trip filter reads only the first CSV field.
    if(picks?.[0]===0&&!pending&&skip?.(line))continue;
    if(pending){line=pending+'\n'+line;pending='';}
    if(line.endsWith('\r'))line=line.slice(0,-1);
    if(!line)continue;
    const row=parseRow(line);
    if(!row){if(line.length>20000)throw Error('Unclosed quote in '+name);pending=line;continue;}
    if(!picks){
      picks=columns.map(column=>row.indexOf(column));
      if(required&&picks[0]<0)throw Error('Missing column '+columns[0]+' in '+name);
      continue;
    }
    visit(picks.map(index=>row[index]??''));
  }
  if(pending)throw Error('Unclosed quote in '+name);
}
export const isRail=type=>type===2||(type>=100&&type<=117);
function seconds(value){const [h,m,s]=value.split(':');return h*3600+m*60+ +s;}
const isoDate=value=>value.slice(0,4)+'-'+value.slice(4,6)+'-'+value.slice(6);

export async function readRail(path){
  const zip=await openZip(path),routes=new Map(),trips=new Map(),stops=new Map(),services=[],serviceIds=new Map();
  await readTable(zip,'routes.txt',['route_id','route_type','route_short_name','route_long_name','agency_id'],([id,type,short,long,agency])=>{
    if(type&&isRail(Number(type)))routes.set(id,[short||long,agency]);
  });
  const service=id=>{
    if(!serviceIds.has(id)){serviceIds.set(id,services.length);services.push(['','',0,{}]);}
    return serviceIds.get(id);
  };
  await readTable(zip,'trips.txt',['trip_id','route_id','service_id','trip_short_name'],([id,route,sid,number])=>{
    if(routes.has(route))trips.set(id,{line:routes.get(route)[0],owner:routes.get(route)[1],number:/^\d+$/.test(number)?Number(number):0,service:service(sid),calls:[]});
  });
  await readTable(zip,'stops.txt',['stop_id','stop_name','stop_lon','stop_lat','platform_code','didok'],([id,name,lon,lat,platform,didok])=>{
    if(lon&&lat)stops.set(id,{id,number:Number(didok)||0,row:[name,Math.round(lon*1e6),Math.round(lat*1e6),platform]});
  });
  let first='9999',last='';
  const include=(from,to)=>{if(from<first)first=from;if(to>last)last=to;};
  await readTable(zip,'calendar.txt',['service_id','start_date','end_date','monday','tuesday','wednesday','thursday','friday','saturday','sunday'],
    ([id,start,end,...days])=>{
      include(start,end);
      if(serviceIds.has(id))services[service(id)].splice(0,3,isoDate(start),isoDate(end),days.reduce((mask,on,i)=>mask|(on==='1')<<i,0));
    },{required:false});
  await readTable(zip,'calendar_dates.txt',['service_id','date','exception_type'],([id,date,type])=>{
    if(type==='1')include(date,date);
    if(serviceIds.has(id))services[service(id)][3][date]=type==='1'?1:0;
  },{required:false});
  // The file has tens of millions of rows, mostly buses: rows are only parsed when the trip is a train.
  let lastKey,lastKeep=false;
  await readTable(zip,'stop_times.txt',['trip_id','stop_id','arrival_time','departure_time','stop_sequence'],([id,stop,arrival,departure,order])=>{
    const trip=trips.get(id),station=stops.get(stop);
    if(trip&&station&&arrival&&departure)trip.calls.push([Number(order),station,seconds(arrival),seconds(departure)]);
  },{skip(line){
    const end=line.indexOf(',');
    if(line[0]==='"'&&(line[end-1]!=='"'||line.slice(1,end-1).includes('"')))return false;
    if(line[0]!=='"'||line[end-1]!=='"')return !trips.has(line.slice(0,end));
    if(line.length>end&&lastKey!==undefined&&line.startsWith(lastKey))return !lastKeep;
    lastKey=line.slice(0,end+1);lastKeep=trips.has(line.slice(1,end-1));
    return !lastKeep;
  }});
  const stations=new Map(),list=[];
  for(const {line,owner,number,service,calls} of trips.values()){
    if(calls.length<2)continue;
    calls.sort((a,b)=>a[0]-b[0]);
    const flat=[];
    for(const [,station,arrival,departure] of calls){
      if(!stations.has(station))stations.set(station,stations.size);
      flat.push(stations.get(station),arrival,departure);
    }
    list.push([list.length,line,number,service,flat,owner]);
  }
  if(!list.length||first>last)throw Error('No usable rail timetable in '+path);
  return {first:isoDate(first),last:isoDate(last),services,stations:[...stations.keys()],trips:list};
}
export function bucketsOf(trips){
  const buckets=Array.from({length:8},()=>[]);
  for(const trip of trips)for(let a=Math.floor(trip[4][1]/21600);a<=Math.min(7,Math.floor(trip[4].at(-1)/21600));a++)buckets[a].push(trip);
  return buckets;
}
