// Where a train is for someone who waits at one of its stops, and the address that shares an arrival. No page access here.
import {journeyId,walkTime} from './journeys.js';
import {offsetOf,validDay} from './trains.js';

// `at` is the place of the stop in the calls of the train, `times` its expected calls, `seconds` count in the day of the train.
// Gives {state, metres, stops, part, near, wait}: `state` is far, here or gone; `stops` are the halts before this one; `part` is
// the share of the way already made; `near` is the last station of the train, and whether it still stands there.
export function approach({calls,index},times,at,seconds){
  let pos=0;while(pos+3<times.length&&times[pos+2]<=seconds)pos+=3;
  const last=at===calls.length-3,name=i=>index.stations[calls[i]][0];
  if(pos>at||seconds>=times[at+(last?1:2)])return {state:'gone'};
  const halted=!pos||seconds>=times[pos+1],wait=times[at+(at?1:2)]-seconds;
  if(pos===at&&halted&&(at||wait<=300))return {state:'here',metres:0,stops:0,part:1,near:[name(at),true],wait:times[at+2]-seconds};
  const length=i=>{
    const way=index.path?.(calls[i-3],calls[i]),[a,b]=[index.stations[calls[i-3]],index.stations[calls[i]]];
    // Units of the map to metres, at the latitude of Switzerland.
    return (way?.along.at(-1)??Math.hypot(b[1]-a[1],b[2]-a[2]))*.0762;
  };
  let total=0,done=0;
  for(let i=3;i<=at;i+=3){
    const part=length(i);total+=part;
    if(i<pos||i===pos&&halted)done+=part;
    else if(i===pos)done+=part*Math.max(0,Math.min(1,(seconds-times[pos-1])/Math.max(1,times[pos+1]-times[pos-1])));
  }
  return {state:'far',metres:total-done,stops:Math.max(0,(at-pos)/3-Number(halted)),part:total?done/total:0,near:[name(halted?pos:pos-3),halted],wait};
}
// The sectors where the open coaches of the train stop, as "B" or "B–E".
export function sectorsOf(stop,platform){
  const digits=value=>String(value).match(/\d+/)?.[0]??'';
  if(!stop?.track||digits(stop.track)!==digits(platform))return [];
  const letters=[...stop.sectors].filter((letter,i)=>letter!=='-'&&!(stop.set[3*i+2]&32)).sort();
  return letters.length?[...new Set([letters[0],letters.at(-1)])]:[];
}
// Walks precede the next ride, except for the walk home after the last one.
export function readArrival(text){
  const legs=[];let walks=[];
  for(const part of String(text).split('|')){
    const walk=part.match(/^w~([^~]{1,720})~([^~]{1,720})~\d{1,4}$/);
    if(walk){
      if(walks.length>=2)return null;
      try{walks.push({from:decodeURIComponent(walk[1]),to:decodeURIComponent(walk[2])});}catch{return null;}
      continue;
    }
    const match=part.match(/^(\d{4}-\d\d-\d\d_\d{1,7}_\d{1,6}_[^~|]{0,20})~(\d{1,3})~(\d{1,3})$/);
    if(!match||legs.length>=7||!validDay(match[1].slice(0,10)))return null;
    const leg={key:match[1],start:+match[2],end:+match[3]};
    if(leg.start%3||leg.end%3||leg.start>=leg.end)return null;
    if(walks.length)leg.before=walks;
    legs.push(leg);walks=[];
  }
  if(!legs.length)return null;
  if(walks.length)legs.at(-1).after=walks;
  return legs;
}
// Never trust a shared duration. Older links leave the walk between rides implicit.
export function compose(legs,trains,today){
  const result=[],rides=[];
  const station=name=>{
    for(const train of trains){
      const row=train?.index.stations.find(s=>s[0]===name);
      if(row)return row;
    }
  };
  function walk({from,to}){
    if(from===to||result.length&&result.at(-1).to!==from)return false;
    const a=station(from),b=station(to);
    if(!a||!b)return false;
    const seconds=walkTime(a[1]-b[1],a[2]-b[2]);
    if(seconds===null)return false;
    result.push({walk:true,from,to,seconds});return true;
  }
  let departure,arrival;
  for(const [i,{key,start,end,before,after}] of legs.entries()){
    const found=trains[i];
    if(!found||end>found.calls.length-3)return null;
    const train={...found,offset:offsetOf(today,found.day)},name=at=>train.index.stations[train.calls[at]][0],from=name(start),previous=result.at(-1)?.to;
    const walks=before??(previous&&previous!==from?[{from:previous,to:from}]:[]),at=result.length;
    if(!walks.every(walk)||result.length&&result.at(-1).to!==from)return null;
    const ride={train,key,start,end,from,to:name(end),departure:train.calls[start+2]-train.offset,arrival:train.calls[end+1]-train.offset};
    const leave=ride.departure-result.slice(at).reduce((sum,w)=>sum+w.seconds,0);
    if(i&&leave<arrival)return null;
    if(!i)departure=leave;
    arrival=ride.arrival;result.push(ride);rides.push(ride);
    for(const part of after??[]){if(!walk(part))return null;arrival+=result.at(-1).seconds;}
  }
  return {id:journeyId(result),day:today,legs:result,trains:rides,from:result[0].from,to:result.at(-1).to,departure,arrival,changes:rides.length-1};
}
