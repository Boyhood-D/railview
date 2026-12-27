// Timetable logic: what runs, where each train is, and what leaves a station. No page access here.
import {mercator,inside} from './geo.js';
import {sample} from './paths.js';

const formatter=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Zurich',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
export function timeNow(date=new Date()){
  const t=Object.fromEntries(formatter.formatToParts(date).map(v=>[v.type,v.value]));
  const day=[t.year,t.month,t.day].join('-');
  const yesterday=new Date(Date.parse(day+'T00:00:00Z')-86400000).toISOString().slice(0,10);
  return {day,yesterday,seconds:+t.hour*3600 + +t.minute*60 + +t.second};
}
export function clock(value){
  const minutes=((Math.floor(value/60)%1440)+1440)%1440;
  return String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
}
export function countdown(seconds){
  const minutes=Math.floor(seconds/60);
  if(minutes<1)return 'maintenant';
  if(minutes<60)return minutes+' min';
  return Math.floor(minutes/60)+' h '+String(minutes%60).padStart(2,'0');
}
export function runs(services,id,day){
  const [first,last,mask,exceptions]=services[id];
  const override=exceptions[day.replaceAll('-','')];
  if(override!==undefined)return override===1;
  const weekday=(new Date(day+'T00:00:00Z').getUTCDay()+6)%7;
  return day>=first&&day<=last&&Boolean(mask&(1<<weekday));
}
const longDistance=new Set(['IC','IR','EC','ICE','RJX','RJ','TGV','NJ','EN','GEX','BEX','GPX','PE']);
export function groupOf(line){
  const type=line.match(/^[A-Za-z]*/)[0].toUpperCase();
  return longDistance.has(type)?'long':type==='S'||type==='SN'?'suburban':'regional';
}
// Accents, case and the space in "IC 1" are ignored.
export function searchable(text){
  return text.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('fr').replace(/([a-z])\s+(?=\d)/g,'$1').trim();
}

export function createStations(index){
  if(index.places)return index.places;
  const {stations}=index;
  for(const station of stations)station[2]=mercator(station[2]);
  return index.places=stations;
}
// The files for the last half hour (late trains) and the next hour and a half (departures).
export function targetsFor(now,editions){
  const targets=[];
  for(const [day,offset] of [[now.day,0],[now.yesterday,86400]]){
    const edition=editions.find(e=>day>=e.first&&day<=e.last);
    if(!edition)continue;
    const seconds=now.seconds+offset;
    const buckets=[...new Set([seconds-1800,seconds,seconds+5400].map(time=>Math.floor(time/21600)))].filter(b=>edition.buckets[b]);
    if(buckets.length)targets.push({day,offset,year:edition.year,buckets});
  }
  return targets;
}

export function calculate(sessions,now,border,live=new Map()){
  const result=[];
  for(const {day,offset,index,trips,path} of sessions){
    const {stations}=index,seconds=now.seconds+offset;
    for(const [id,line,number,,calls] of trips){
      const key=day+':'+id,known=live.get(key),times=known?.calls??calls;
      if(known?.cancelled||seconds<times[1]||seconds>=times.at(-1))continue;
      let pos=0;
      while(pos+3<times.length&&times[pos+2]<=seconds)pos+=3;
      const previous=Math.max(0,pos-3),atPlatform=seconds>=times[pos+1];
      const train={key,id,day,offset,line:line||String(number||'Train'),number,calls,times,index,pos,live:known,atPlatform,
        from:stations[calls[previous]],to:stations[calls[pos]],
        way:pos?path?.(calls[previous],calls[pos]):path?.(calls[0],calls[3]),
        start:times[previous+2],end:Math.max(times[previous+2]+1,times[pos+1])};
      const [x,y,angle]=positionOf(train,now.seconds);
      if(!inside(border,x,y))continue;
      Object.assign(train,{x,y,angle,group:groupOf(train.line),origin:stations[calls[0]][0],destination:stations[calls.at(-3)][0],next:train.to[0]});
      result.push(train);
    }
  }
  return result;
}
// [x, y, angle] on the rails when the way is known, else on a straight line. Seconds count from midnight today.
export function positionOf(train,seconds){
  const {from,to,way,pos}=train;
  const share=!pos?0:train.atPlatform?1:Math.max(0,Math.min(1,(seconds+train.offset-train.start)/(train.end-train.start)));
  if(way)return sample(way,share);
  const next=pos?to:train.index.stations[train.calls[3]];
  return [from[1]+(to[1]-from[1])*share,from[2]+(to[2]-from[2])*share,Math.atan2(-(next[2]-from[2]),next[1]-from[1])];
}
// Stations are merged by name: Zürich HB alone has more than thirty platform records.
export function rankStations(sessions,border){
  const places=new Map();
  for(const {index,trips} of sessions){
    const weights=new Uint32Array(index.stations.length);
    for(const [,line,,,calls] of trips){
      const weight=groupOf(line||'')==='long'?5:1;
      for(let i=0;i<calls.length;i+=3)weights[calls[i]]+=weight;
    }
    index.stations.forEach(([name,x,y,,number],id)=>{
      const weight=weights[id];
      if(!weight)return;
      let place=places.get(name);
      if(!place){
        if(!inside(border,x,y))return;
        places.set(name,place={name,x,y,number:0,rank:0,best:0,search:searchable(name)});
      }
      place.rank+=weight;
      if(weight>place.best){place.best=weight;place.x=x;place.y=y;place.number=number;}
    });
  }
  return [...places.values()].sort((a,b)=>b.rank-a.rank);
}
export function departures(sessions,now,name,live=new Map(),limit=40){
  const found=new Map();
  for(const {day,offset,index,trips} of sessions){
    const ids=new Set(index.stations.flatMap((station,id)=>station[0]===name?[id]:[]));
    if(!ids.size)continue;
    for(const [id,line,number,,calls] of trips)for(let i=0;i<calls.length-3;i+=3){
      if(!ids.has(calls[i]))continue;
      const key=day+':'+id,known=live.get(key),time=calls[i+2]-offset,expected=(known?.calls??calls)[i+2]-offset;
      if(expected<now.seconds||time>now.seconds+5400)continue;
      const platform=index.stations[calls[i]][3];
      found.set(key,{key,line:line||String(number||'Train'),number,time,expected,live:known,platform:known?.platforms?.[name]||platform,
        changed:Boolean(known?.platforms?.[name]&&platform&&known.platforms[name]!==platform),
        destination:index.stations[calls.at(-3)][0],calls,index,day,offset});
    }
  }
  return [...found.values()].sort((a,b)=>a.time-b.time||collator.compare(a.line,b.line)).slice(0,limit);
}
const collator=new Intl.Collator('fr',{numeric:true});
export function searchTrains(trains,query){
  const text=searchable(query);
  if(!text)return [...trains].sort((a,b)=>collator.compare(a.line,b.line));
  const score=train=>{
    const line=searchable(train.line);
    if(line===text||String(train.number)===text)return 0;
    if(line.startsWith(text))return 1;
    if(searchable(train.destination).includes(text))return 2;
    for(let i=train.pos;i<train.calls.length;i+=3)
      if(searchable(train.index.stations[train.calls[i]][0]).includes(text))return 3;
    return -1;
  };
  return trains.map(train=>[score(train),train]).filter(([s])=>s>=0)
    .sort(([s,a],[t,b])=>s-t||collator.compare(a.line,b.line)).map(([,train])=>train);
}
export function searchStations(stations,query,limit=6){
  const text=searchable(query);
  if(!text)return [];
  const starts=[],words=[];
  for(const place of stations){
    if(place.search.startsWith(text))starts.push(place);
    else if(place.search.includes(' '+text)||place.search.includes('-'+text)||(text.length>2&&place.search.includes(text)))words.push(place);
  }
  return [...starts,...words].slice(0,limit);
}
