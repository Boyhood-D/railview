import {limitedJSON} from './remote.js';
import {keyOf} from './trains.js';

// Live delays from transport.opendata.ch, a free service shared by many applications: one request at a
// time, a few stations only, nothing while the page is hidden, and longer pauses after an error.
const API='https://transport.opendata.ch/v1/',PAUSE=2000,FRESH=8*60e3;

export function secondsOf(iso,day){
  const [,date,h,m,s]=iso.match(/^(\d{4}-\d\d-\d\d)T(\d\d):(\d\d):(\d\d)/);
  return (Date.parse(date)-Date.parse(day))/1000+h*3600+m*60+ +s;
}
// Expected calls: each stop takes its own delay, or the nearest one known. Times never go backwards.
export function shift(calls,delays){
  const result=calls.slice(),known=[];
  delays.forEach((delay,i)=>{if(delay!=null)known.push(i);});
  if(!known.length)return result;
  let last=-Infinity;
  for(let i=0,k=0;i<calls.length/3;i++){
    while(k+1<known.length&&Math.abs(known[k+1]-i)<=Math.abs(known[k]-i))k++;
    const delay=delays[known[k]]*60;
    result[3*i+1]=last=Math.max(last,calls[3*i+1]+delay);
    result[3*i+2]=last=Math.max(last,calls[3*i+2]+delay);
  }
  return result;
}
// Nothing from the network is trusted: a delay is a number of minutes, a platform a short text.
const minutes=value=>Number.isFinite(value)&&value>=-30&&value<=600?value:null;
const load=value=>value===1||value===2||value===3?value:0;
const track=value=>typeof value==='string'||typeof value==='number'?String(value).slice(0,8):'';
export function matchBoard(entries,sessions,station){
  // Only the trains whose number is in the answer can match.
  const rows=Array.isArray(entries)?entries.slice(0,320):[],numbers=new Set(rows.flatMap(entry=>[Number(entry?.name),Number(entry?.number)])),scheduled=new Map(),result=[];
  for(const {day,index,trips} of sessions){
    const ids=new Set(index.stations.flatMap((s,id)=>s[4]===station?[id]:[]));
    if(ids.size)for(const trip of trips)if(numbers.has(trip[2]))for(let i=0;i<trip[4].length;i+=3)
      if(ids.has(trip[4][i]))scheduled.set(day+'|'+trip[2]+'|'+trip[4][i+2],[keyOf(day,trip),trip,i/3,index]);
  }
  for(const entry of rows){
    const {name,number,stop}=entry??{};
    if(typeof stop?.departure!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d/.test(stop.departure))continue;
    for(const {day} of sessions){
      const time=secondsOf(stop.departure,day),found=scheduled.get(day+'|'+Number(name)+'|'+time)??scheduled.get(day+'|'+Number(number)+'|'+time);
      if(!found)continue;
      const [key,trip,at,index]=found,delays=Array(trip[4].length/3).fill(null);
      const delay=delays[at]=minutes(stop.delay);
      result.push({key,delay,at,planned:trip[4],calls:shift(trip[4],delays),platforms:{[index.stations[trip[4][3*at]][0]]:track(stop.prognosis?.platform||stop.platform)},load:load(stop.prognosis?.capacity2nd)});
      break;
    }
  }
  return result;
}
export function matchTrip(trips,train){
  const {calls,index,day}=train,stops=[];
  for(let i=0;i<calls.length;i+=3)stops.push([index.stations[calls[i]][4],calls[i+1],calls[i+2]]);
  for(const found of Array.isArray(trips)?trips.slice(0,100):[]){
    const {passList,cancelled}=found??{};
    if(cancelled!==undefined&&typeof cancelled!=='boolean')continue;
    const passes=(Array.isArray(passList)?passList.slice(0,512):[]).filter(p=>p?.station&&typeof (p.departure??p.arrival)==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d/.test(p.departure??p.arrival)).map(p=>({number:Number(p.station.id),time:secondsOf(p.departure??p.arrival,day),delay:minutes(p.delay),platform:track(p.prognosis?.platform||p.platform)}));
    const matched=stops.map(([number,arrival,departure])=>passes.find(p=>p.number===number&&(p.time===departure||p.time===arrival)));
    if(matched.filter(Boolean).length*2<=stops.length)continue;
    const delays=matched.map(p=>p?.delay??null),platforms={};
    matched.forEach((p,i)=>{if(p?.platform)platforms[index.stations[calls[3*i]][0]]=p.platform;});
    return {key:train.key,cancelled:cancelled===true,delay:delays.find(d=>d!=null)??null,calls:shift(calls,delays),platforms,complete:true};
  }
  return null;
}

// A new platform must neither erase nor refresh an earlier delay.
export function mergeLive(old,entry,now){
  const tracks=Object.entries(entry.platforms).filter(([,value])=>value);
  const platforms={...old?.platforms,...Object.fromEntries(tracks)};
  if(entry.delay===null&&!entry.cancelled){
    if(old?.cancelled&&entry.complete)return {...old,platforms,cancelled:false};
    if(!tracks.length)return old;
    if(old)return {...old,platforms,time:old.delay===null&&!old.cancelled?now:old.time};
  }
  if(old?.complete&&old.delay!==null&&!entry.complete&&now-old.time<90e3)return {...old,platforms};
  const result={...entry,platforms,cancelled:entry.complete?entry.cancelled:Boolean(old?.cancelled),load:entry.load||old?.load||0,time:now};
  // Each station keeps its own observation until it expires.
  if(entry.planned&&entry.delay!==null){
    result.stops=new Map([...old?.stops??[]].filter(([,known])=>now-known.time<FRESH)).set(entry.at,{delay:entry.delay,time:now});
    const delays=Array(entry.planned.length/3).fill(null);for(const [at,{delay}] of result.stops)delays[at]=delay;
    result.calls=shift(entry.planned,delays);
  }
  return result;
}

export function createLive({sessions,wanted,onChange}){
  // `ground` is what the file of the whole country says; a direct answer covers it until it is too old or older than the file.
  const values=new Map(),asked=new Map();let ground=new Map(),until=0;
  let busy=false,wait=0,failures=0,next=0,silent=false;
  async function ask(path){
    const response=await fetch(API+path,{signal:AbortSignal.timeout(15000),referrerPolicy:'no-referrer'});
    if(!response.ok)throw Object.assign(Error('Live request failed'),{answered:true,wait:Math.min(3600,Number(response.headers.get('Retry-After'))||0)});
    return limitedJSON(response,2<<20);
  }
  const fields=(...names)=>names.map(name=>'&fields[]='+name).join('');
  function store(entry){
    if(!entry)return;
    const value=mergeLive(values.get(entry.key),entry,Date.now());
    if(value)values.set(entry.key,value);
  }
  async function run(job){
    asked.set(job.id,Date.now());
    if(asked.size>400)for(const [id,time] of asked)if(Date.now()-time>3600e3)asked.delete(id);
    if(job.train){
      const {trips}=await ask('trip?number='+job.train.number+'&date='+job.train.day);
      // A new timetable clears pending requests along with the old train numbers.
      if(!asked.has(job.id))return;
      store(matchTrip(trips??[],job.train));
    }else{
      const from=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Zurich',dateStyle:'short',timeStyle:'short'}).format(Date.now()-(job.past??25)*60e3);
      const {stationboard}=await ask('stationboard?id='+job.station+'&limit=160&datetime='+encodeURIComponent(from)
        +fields('stationboard/name','stationboard/number','stationboard/stop/departure','stationboard/stop/delay','stationboard/stop/platform','stationboard/stop/prognosis/platform','stationboard/stop/prognosis/capacity2nd'));
      if(!asked.has(job.id))return;
      for(const entry of matchBoard(stationboard??[],sessions(),job.station))store(entry);
    }
  }
  async function step(){
    clearTimeout(wait);
    if(Date.now()>until)ground.clear();
    let changed=false;
    for(const [key,value] of values)if(value.ground?!ground.has(key):Date.now()-value.time>FRESH){changed=true;const below=ground.get(key);if(below)values.set(key,below);else values.delete(key);}
    if(changed)onChange();
    if(busy||document.hidden||!navigator.onLine||Date.now()<next){schedule();return;}
    // Whatever goes wrong in the page, the next question comes.
    let job;
    try{job=wanted().find(({id,every})=>Date.now()-(asked.get(id)??0)>=every*1000);}finally{if(!job)schedule();}
    if(!job)return;
    busy=true;let told=false;
    try{await run(job);failures=0;next=Date.now()+PAUSE;told=true;}
    catch(error){
      // Without any answer the network is the likely cause: the pause stays short, and ends when the network returns.
      failures++;silent=!error.answered;
      next=Date.now()+Math.max((error.wait??0)*1000,Math.min(silent?2*60e3:15*60e3,30e3*2**(failures-1))*(.8+Math.random()*.4));
    }finally{busy=false;schedule();}
    // A problem while drawing is not one of the network: it must not make the pauses longer.
    if(told)onChange();
  }
  function schedule(){clearTimeout(wait);if(!document.hidden)wait=setTimeout(step,Math.max(PAUSE,Math.min(60e3,next-Date.now())));}
  document.addEventListener('visibilitychange',()=>{if(document.hidden)clearTimeout(wait);else step();});
  globalThis.addEventListener?.('online',()=>{if(silent){silent=false;failures=0;next=0;}step();});
  // The trains of the whole country, known at `time`, for `lasting` milliseconds. Platforms and crowding only come from the direct answers.
  function lay(entries,time,lasting){
    ground=new Map();until=time+lasting;
    for(const entry of entries){
      const old=values.get(entry.key);
      ground.set(entry.key,{...entry,cancelled:entry.cancelled||Boolean(old?.cancelled&&!old.ground),platforms:old?.platforms??{},load:old?.load??0,ground:true,time});
    }
    for(const [key,value] of values)if(value.ground&&!ground.has(key))values.delete(key);
    for(const [key,value] of ground){const old=values.get(key);if(!old||old.ground||old.delay===null||old.time<time)values.set(key,value);}
  }
  return {values,now:step,lay,forget(){values.clear();ground.clear();asked.clear();}};
}
