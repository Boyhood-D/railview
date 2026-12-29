// Where a train is for someone who waits at one of its stops, and the address that shares an arrival. No page access here.
import {offsetOf} from './trains.js';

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
// A shared arrival is the list of its trains: day_number_start_line~from~to, joined by "|". Null for anything else.
export function readArrival(text){
  const legs=String(text).split('|').map(part=>part.match(/^(\d{4}-\d\d-\d\d_\d{1,7}_\d{1,6}_[^~|]{0,20})~(\d{1,3})~(\d{1,3})$/)?.slice(1)).map(leg=>leg&&{key:leg[0],start:+leg[1],end:+leg[2]});
  return legs.length<=7&&legs.every(leg=>leg&&leg.start%3===0&&leg.end%3===0&&leg.start<leg.end)?legs:null;
}
// The journey of that address, from the trips of its trains. Null when they do not follow each other any more.
export function compose(legs,trains,today){
  const result=[];
  for(const [i,{key,start,end}] of legs.entries()){
    const found=trains[i];
    if(!found||end>found.calls.length-3)return null;
    // Times count from midnight today, whatever the page that knew this train.
    const train={...found,offset:offsetOf(today,found.day)},name=at=>train.index.stations[train.calls[at]][0],before=result.at(-1),from=name(start);
    if(before&&before.to!==from)result.push({walk:true,from:before.to,to:from,seconds:0});
    result.push({train,key,start,end,from,to:name(end),departure:train.calls[start+2]-train.offset,arrival:train.calls[end+1]-train.offset});
  }
  const rides=result.filter(leg=>!leg.walk);
  return {id:legs.map(({key,start,end})=>[key,start,end].join('~')).join('|'),day:today,legs:result,trains:rides,from:rides[0].from,to:rides.at(-1).to,departure:rides[0].departure,arrival:rides.at(-1).arrival,changes:rides.length-1};
}
