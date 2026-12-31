// The delays of the whole country in one small file, written every few minutes by .github/workflows/alerts.yml. They are the ground
// that the direct questions about the open train or station then refine.
import {limitedJSON} from './remote.js';
import {keyOf} from './trains.js';

const FILE='https://raw.githubusercontent.com/Boyhood-D/railview/live/delays.json',OFTEN=2*60e3,AGAIN=2*60e3;
export const LASTS=35*60e3;
// The trips of a day by train number, found once.
const numbered=new WeakMap();
const byNumber=trips=>{let map=numbered.get(trips);if(!map){numbered.set(trips,map=new Map());for(const trip of trips){const list=map.get(trip[2]);if(list)list.push(trip);else map.set(trip[2],[trip]);}}return map;};
// Half a minute late is not yet a minute late: it must not be rounded up when it is told.
const seconds=halves=>halves*30-(halves&1);
// Expected calls from [station, arrival, departure, …] in half minutes: a stop that is not named keeps the delay before it. Times never go backwards.
export function apply(calls,stations,row,from=4){
  const result=calls.slice();let next=from,delay=null,last=-Infinity,found=0;
  const first=[];
  for(let i=0;i<calls.length;i+=3){
    let arrival=delay,departure=delay;
    // A stop outside the timetable of the page is passed over.
    let at=next;while(at<row.length&&row[at]!==stations[calls[i]][4])at+=3;
    if(at<row.length){arrival=row[at+1];departure=delay=row[at+2];next=at+3;found++;for(const j of first.splice(0)){result[j+1]+=seconds(arrival);result[j+2]+=seconds(Math.max(0,arrival));}}
    else if(delay===null){first.push(i);continue;}
    result[i+1]+=seconds(arrival);result[i+2]+=seconds(departure);
  }
  for(let i=0;i<calls.length;i+=3){result[i+1]=last=Math.max(last,result[i+1]);result[i+2]=last=Math.max(last,result[i+2]);}
  return found?result:null;
}
// Nothing from the network is trusted: a train counts when its number, its day and its first departure are those of the timetable.
export function matchNation(data,sessions){
  const entries=[];
  if(!Number.isFinite(data?.time)||!Array.isArray(data.trains))return entries;
  const days=new Map();for(const session of sessions){if(!days.has(session.day))days.set(session.day,[]);days.get(session.day).push(session);}
  for(const row of data.trains){
    if(!Array.isArray(row)||row.length>400||(row.length-4)%3||!row.every((v,i)=>i===1?typeof v==='string':Number.isInteger(v)))continue;
    for(const {day,index,trips} of days.get(row[1])??[]){
      const trip=byNumber(trips).get(row[0])?.find(t=>t[4][2]===row[2]);
      if(!trip)continue;
      const cancelled=row[3]===1,calls=row.slice(4).some((v,i)=>i%3&&Math.abs(v)>1200)?null:apply(trip[4],index.stations,row);
      if(cancelled||calls)entries.push({key:keyOf(day,trip),cancelled,delay:Math.round((row[5]??0)/2),calls:calls??trip[4],platforms:{},load:0});
      break;
    }
  }
  return entries;
}
export function createNation({onChange}){
  let data=null,next=0,busy=false;
  async function need(){
    if(busy||Date.now()<next||document.hidden||!navigator.onLine)return;
    busy=true;next=Date.now()+OFTEN;
    try{
      // The browser asks whether the file has changed: without a change the answer is empty.
      const response=await fetch(FILE,{cache:'no-cache',signal:AbortSignal.timeout(15000),referrerPolicy:'no-referrer',credentials:'omit'});
      if(!response.ok)throw Error('No delays');
      const latest=await limitedJSON(response,16<<20);if(!Number.isFinite(latest?.time)||latest.time>Date.now()/1000+300||!Array.isArray(latest.trains)||latest.trains.length>50000)throw Error('Unknown answer');
      if(latest.time!==data?.time){data=latest;onChange();}
    }catch{next=Date.now()+AGAIN;}
    finally{busy=false;}
  }
  return {need,data:()=>data,age:()=>data?Date.now()-data.time*1000:Infinity};
}
