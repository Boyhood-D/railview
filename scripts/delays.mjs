// Reads the delays of the whole country and keeps the trains, in a small file: node scripts/delays.mjs OUTPUT.json
// The key of opentransportdata.swiss comes from the environment (APIRT) and is never written anywhere.
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {stationOf} from './alerts.mjs';

const FEED='https://api.opentransportdata.swiss/la/gtfs-rt?format=JSON';
const seconds=text=>{const [,h,m,s]=String(text).match(/^(\d\d?):(\d\d):(\d\d)$/)??[];return h?h*3600+m*60+ +s:-1;};
// Delays are kept to the half minute. A stop is only written when its delay differs from the one before.
// A train may arrive early, but nobody should be told that it leaves before its time.
const half=value=>Number.isFinite(value)&&Math.abs(value)<=36000?Math.round(value/30):null;
// {time, trains: [[number, day, start, cancelled, station, arrival, departure, station, …]]}: start in seconds, delays in half minutes.
export function compactDelays(feed){
  const trains=[];
  for(const {tripUpdate} of feed.entity??[]){
    const {trip,stopTimeUpdate=[]}=tripUpdate??{};
    // Routes 91 are the railways.
    if(!/^91-/.test(trip?.routeId??''))continue;
    const [,number]=String(trip.originalTripId).match(/^ch:1:sjyid:\d+:(\d+)-/)??[],[,y,m,d]=String(trip.startDate).match(/^(\d{4})(\d\d)(\d\d)$/)??[],start=seconds(trip.startTime);
    if(!number||!y||start<0)continue;
    const row=[Number(number),[y,m,d].join('-'),start,Number(trip.scheduleRelationship==='CANCELED')];let last=null;
    for(const stop of stopTimeUpdate){
      const station=stationOf(stop.stopId),arrival=half(stop.arrival?.delay),departure=half(stop.departure?.delay),a=arrival??departure,b=Math.max(0,departure??arrival??0);
      if(!station||a===null||stop.scheduleRelationship==='SKIPPED'||a===last&&b===last)continue;
      row.push(station,a,b);last=b;
    }
    if(row[3]||row.length>4)trains.push(row);
  }
  return {time:Number(feed.header?.timestamp)||0,trains};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [output,sample]=process.argv.slice(2);
  if(!output)throw Error('Usage: node scripts/delays.mjs OUTPUT.json');
  let feed;
  if(sample)feed=JSON.parse(readFileSync(sample,'utf8'));
  else{
    const response=await fetch(FEED,{headers:{Authorization:'Bearer '+process.env.APIRT,'User-Agent':'RailView'},signal:AbortSignal.timeout(60000)});
    if(!response.ok)throw Error('The delays did not come: '+response.status);
    feed=await response.json();
  }
  if(!Array.isArray(feed.entity)||!feed.entity.length)throw Error('Unknown answer');
  const result=compactDelays(feed);
  writeFileSync(output,JSON.stringify(result));
  console.log(result.trains.length+' trains from '+feed.entity.length+' trips');
}
