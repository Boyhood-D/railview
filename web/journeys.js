// Finds journeys between two stations: every ride of the day in order of time, read once forwards for the earliest
// arrival and once backwards for the latest departure that still makes it. No page access here.
import {displayedDelay,groupOf,keyOf,runs,timeNow} from './trains.js';

const NEVER=0x3fffffff,RIDES=7,AHEAD=12*3600,PATIENCE=20*60;
// Minutes needed to change trains. The large stations take longer than the usual three.
const changeMinutes={'Zürich HB':7,'Bern':6,'Basel SBB':6,'Genève':5,'Lausanne':5,'Luzern':5,'Winterthur':5,'Olten':4,'Zürich Oerlikon':4,'Zürich Flughafen':5,'Genève-Aéroport':5,'St. Gallen':5,'Biel/Bienne':4,'Zürich Stadelhofen':4};
export const changeTime=name=>(changeMinutes[name]??3)*60;

// Stations with different names but a short walk apart, such as Zermatt and Zermatt GGB.
export function walkTime(dx,dy){
  const metres=Math.hypot(dx,dy)*.0762;
  return metres<450?Math.ceil((120+metres*1.3/1.15)/60)*60:null;
}
// Train-only links keep their original spelling. Walks also distinguish nearby endpoints.
const stationPart=name=>encodeURIComponent(name).replaceAll('~','%7E');
export const journeyId=legs=>legs.map(leg=>leg.walk?['w',stationPart(leg.from),stationPart(leg.to),leg.seconds].join('~'):[leg.key,leg.start,leg.end].join('~')).join('|');
function walks(places){
  const cells=new Map(),result=places.map(()=>[]),cell=v=>Math.floor(v/6000);
  places.forEach(({x,y},id)=>{const key=cell(x)+','+cell(y);if(!cells.has(key))cells.set(key,[]);cells.get(key).push(id);});
  places.forEach(({x,y},id)=>{
    for(let i=-1;i<2;i++)for(let j=-1;j<2;j++)for(const other of cells.get((cell(x)+i)+','+(cell(y)+j))??[]){
      const seconds=walkTime(places[other].x-x,places[other].y-y);
      if(other!==id&&seconds!==null)result[id].push([other,seconds]);
    }
  });
  return result;
}
// A trip with everything the pages need to show it. Times stay in seconds of the trip's own day.
export function describe({day,offset,index},trip){
  const [id,line,number,,calls,owner]=trip;
  return {key:keyOf(day,trip),id,day,offset,index,number,calls,owner,line:line||String(number||'Train'),group:groupOf(line||''),
    origin:index.stations[calls[0]][0],destination:index.stations[calls.at(-3)][0]};
}

// sessions: the trips of each day, as loaded for the map. Seconds count from midnight of `day`.
export function createPlanner(sessions,day){
  const work=plan(sessions,day);let step;
  do step=work.next();while(!step.done);
  return step.value;
}
// The same in several pieces, so the page goes on between them.
export async function preparePlanner(sessions,day,current=()=>true){
  const work=plan(sessions,day);
  while(current()){const {done,value}=work.next();if(done)return value;await new Promise(next=>setTimeout(next));}
}
function* plan(sessions,day){
  const ids=new Map(),places=[],owners=[],lists=[[],[],[],[],[]];
  const [from,to,leaves,arrives,trip]=lists,at=[];
  for(const session of sessions){
    const known=new Map(),{stations}=session.index,{offset}=session;
    const place=station=>{
      let id=known.get(station);
      if(id===undefined){
        const [name,x,y]=stations[station];
        if(!ids.has(name)){ids.set(name,places.length);places.push({name,x,y});}
        known.set(station,id=ids.get(name));
      }
      return id;
    };
    for(const row of session.trips){
      const calls=row[4],number=owners.push([session,row])-1;
      for(let i=3;i<calls.length;i+=3){
        from.push(place(calls[i-3]));to.push(place(calls[i]));leaves.push(calls[i-1]-offset);arrives.push(calls[i+1]-offset);trip.push(number);at.push(i);
      }
    }
  }
  yield;
  let extra=0; // Seconds the traveller wants on top of every change.
  const count=from.length,foot=walks(places),change=places.map(p=>changeTime(p.name));
  // Sorted by minute without comparisons. The rides of one trip keep their order, also when they take no time.
  function sorted(times,backwards){
    let low=Infinity,high=-Infinity;for(const t of times){if(t<low)low=t;if(t>high)high=t;}
    const starts=new Int32Array(Math.max(0,high-low)+2),order=new Int32Array(count);
    for(const t of times)starts[t-low+1]++;
    for(let i=1;i<starts.length;i++)starts[i]+=starts[i-1];
    for(let n=0;n<count;n++){const c=backwards?count-1-n:n;order[starts[times[c]-low]++]=c;}
    return order;
  }
  const negative=list=>{const result=new Int32Array(count);for(let i=0;i<count;i++)result[i]=-list[i];return result;},array=list=>Int32Array.from(list);
  const F=array(from),T=array(to),D=array(leaves),A=array(arrives),trips=array(trip);
  yield;
  const forward={F,T,D,A,order:count?sorted(D,false):[]},back={F:T,T:F,D:negative(arrives),A:negative(leaves)};
  yield;
  back.order=count?sorted(back.D,true):[];

  function scan({F,T,D,A,order},source,target,start,rides,patience,skip){
    const width=rides+1,ready=new Int32Array(places.length*width).fill(NEVER),via=new Int32Array(ready.length).fill(-1);
    const boarded=new Int32Array(owners.length*width).fill(-1),done=new Int32Array(width).fill(NEVER),last=new Int32Array(width).fill(-1);
    // Stations already reached and trips with the traveller aboard: every other ride is passed over at once.
    const reached=new Uint8Array(places.length),aboard=new Uint8Array(owners.length);reached[source]=1;
    ready[source*width]=start;for(const [near,time] of foot[source]){ready[near*width]=start+time;reached[near]=1;}
    let best=NEVER,low=0,high=order.length;
    while(low<high){const middle=(low+high)>>1;if(D[order[middle]]<start)low=middle+1;else high=middle;}
    for(let n=low;n<order.length;n++){
      const c=order[n],leave=D[c];
      if(leave>best+patience||leave>start+AHEAD)break;
      const t=trips[c];
      if(!aboard[t]&&!reached[F[c]])continue;
      if(skip?.has(t))continue;
      const a=F[c]*width,b=T[c]*width,seat=t*width,arrive=A[c];
      for(let k=1;k<width;k++){
        if(boarded[seat+k]<0){if(ready[a+k-1]>leave)continue;boarded[seat+k]=c;aboard[t]=1;}
        const next=arrive+change[T[c]]+extra;
        if(next<ready[b+k]){ready[b+k]=next;via[b+k]=c;reached[T[c]]=1;}
        if(T[c]===target&&arrive<done[k]){done[k]=arrive;last[k]=c;if(arrive<best)best=arrive;}
        for(const [near,time] of foot[T[c]]){
          const there=arrive+time;
          if(there+extra<ready[near*width+k]){ready[near*width+k]=there+extra;via[near*width+k]=c;reached[near]=1;}
          if(near===target&&there<done[k]){done[k]=there;last[k]=c;if(there<best)best=there;}
        }
      }
    }
    // The rides of the way with k trains: [first, last] from the end to the start.
    const path=k=>{const legs=[];for(let c=last[k];k>0;k--){const first=boarded[trips[c]*width+k];legs.push([first,c]);if(k>1)c=via[F[first]*width+k-1];}return legs;};
    return {done,best,path};
  }
  // The trips that do not run, looked for once for all the questions of a journey.
  const barred=new WeakMap();
  function skipped(cancelled){
    if(!cancelled?.size)return null;
    if(!barred.has(cancelled))barred.set(cancelled,new Set(owners.flatMap(([{day},row],n)=>cancelled.has(keyOf(day,row))?[n]:[])));
    return barred.get(cancelled);
  }
  function build(rides,source,target){
    const legs=[];
    let here=source;
    const walk=there=>{if(here!==there)legs.push({walk:true,from:places[here].name,to:places[there].name,seconds:foot[here].find(([near])=>near===there)?.[1]??0});};
    for(const [first,last] of rides){
      const [session,row]=owners[trips[first]],train=describe(session,row),start=at[first]-3,end=at[last];
      walk(from[first]);here=to[last];
      legs.push({train,key:train.key,start,end,from:places[from[first]].name,to:places[here].name,departure:leaves[first],arrival:arrives[last]});
    }
    walk(target);
    const trains=legs.filter(leg=>!leg.walk),before=legs[0].walk?legs[0].seconds:0,after=legs.at(-1).walk?legs.at(-1).seconds:0;
    return {id:journeyId(legs),day,legs,trains,from:places[source].name,to:places[target].name,
      departure:trains[0].departure-before,arrival:trains.at(-1).arrival+after,changes:trains.length-1};
  }
  return {day,has:name=>ids.has(name),size:count,
    // A better arrival at the stop says nothing about staying aboard beyond it.
    continuing(from,via,to,time,arrive,cancelled){
      const source=ids.get(from),middle=ids.get(via),target=ids.get(to),skip=skipped(cancelled),result=[];
      if(source===undefined||middle===undefined||target===undefined)return result;
      const starts=new Set([source,...foot[source].map(([id])=>id)]),ends=new Set([target,...foot[target].map(([id])=>id)]);
      for(let c=0;c<count;c++){
        if(T[c]!==middle||skip?.has(trips[c]))continue;
        for(let i=c;i>=0&&trips[i]===trips[c];i--){
          if(!starts.has(F[i]))continue;
          for(let j=c+1;j<count&&trips[j]===trips[c];j++){
            if(!ends.has(T[j]))continue;
            const journey=build([[i,j]],source,target),gap=arrive?time-journey.arrival:journey.departure-time;
            if(gap>=0&&gap<=AHEAD)result.push({...journey,via});
          }
        }
      }
      return result;
    },
    // The next journeys from `start`. `cancelled` holds the keys of trains that do not run.
    search(fromName,toName,start,{count:wanted=5,cancelled,margin=0,changes=RIDES-1}={}){
      const most=Math.min(RIDES,changes+1);extra=margin;
      const source=ids.get(fromName),target=ids.get(toName),found=new Map();
      if(source===undefined||target===undefined||source===target)return [];
      const skip=skipped(cancelled);
      for(let tries=0;tries<wanted*3&&found.size<wanted+2;tries++){
        const {done,best}=scan(forward,source,target,start,most,PATIENCE,skip);
        if(best===NEVER)break;
        let next=Infinity,limit=NEVER;
        // The earliest arrival, and ways with fewer changes that arrive a little later.
        for(let k=1;k<=most;k++){
          if(done[k]>=limit||done[k]>best+PATIENCE)continue;
          limit=done[k];
          const late=scan(back,target,source,-done[k],k,0,skip),rides=late.done.indexOf(late.best);
          if(rides<1)continue;
          const journey=build(late.path(rides).map(([first,last])=>[last,first]),source,target);
          found.set(journey.id,journey);next=Math.min(next,journey.departure);
        }
        if(next===Infinity)break;
        start=Math.max(start,next)+60;
      }
      const all=[...found.values()],worse=(a,b)=>a!==b&&b.departure>=a.departure&&b.arrival<=a.arrival&&b.changes<=a.changes&&(b.departure>a.departure||b.arrival<a.arrival||b.changes<a.changes);
      return all.filter(a=>!all.some(b=>worse(a,b))).sort((a,b)=>a.departure-b.departure||a.arrival-b.arrival).slice(0,wanted);
    },
    // The last journeys that arrive by `end`, the latest departure first: the same two readings, in the other order.
    before(fromName,toName,end,{count:wanted=5,cancelled,margin=0,changes=RIDES-1}={}){
      const most=Math.min(RIDES,changes+1);extra=margin;
      const source=ids.get(fromName),target=ids.get(toName),found=new Map();
      if(source===undefined||target===undefined||source===target)return [];
      const skip=skipped(cancelled);
      for(let tries=0;tries<wanted*3&&found.size<wanted+2;tries++){
        const {done,best}=scan(back,target,source,-end,most,PATIENCE,skip);
        if(best===NEVER)break;
        let next=-Infinity,limit=NEVER;
        for(let k=1;k<=most;k++){
          if(done[k]>=limit||done[k]>best+PATIENCE)continue;
          limit=done[k];
          const early=scan(forward,source,target,-done[k],k,0,skip),rides=early.done.indexOf(early.best);
          if(rides<1||early.best>end)continue;
          const journey=build(early.path(rides).reverse(),source,target);
          found.set(journey.id,journey);next=Math.max(next,journey.arrival);
        }
        if(next===-Infinity)break;
        end=Math.min(end,next)-60;
      }
      const all=[...found.values()],worse=(a,b)=>a!==b&&b.departure>=a.departure&&b.arrival<=a.arrival&&b.changes<=a.changes&&(b.departure>a.departure||b.arrival<a.arrival||b.changes<a.changes);
      return all.filter(a=>!all.some(b=>worse(a,b))).sort((a,b)=>b.departure-a.departure||a.arrival-b.arrival).slice(0,wanted);
    }};
}

// Two journeys that follow each other at a station, as one. The same train can go on through it. Null when the change is too short.
function join(a,b,margin){
  const last=a.trains.at(-1),next=b.trains[0];let legs=[...a.legs,...b.legs];
  if(last.key===next.key){
    if(last.end!==next.start||a.legs.at(-1)!==last||b.legs[0]!==next)return null;
    legs=[...a.legs.slice(0,-1),{...last,end:next.end,to:next.to,arrival:next.arrival},...b.legs.slice(1)];
  }else if(b.departure-a.arrival<changeTime(b.from)+margin)return null;
  const trains=legs.filter(leg=>!leg.walk);
  return {id:journeyId(legs),day:a.day,legs,trains,from:a.from,to:b.to,via:b.from,departure:a.departure,arrival:b.arrival,changes:trains.length-1};
}
// Journeys that stop at a station on the way: the first half is found, then the best second half for each.
export function through(planner,from,via,to,time,{arrive=false,count=5,...rules}={}){
  const {margin=0,changes:most=Infinity}=rules,found=new Map(),wait=changeTime(via)+margin;
  for(const journey of planner.continuing(from,via,to,time,arrive,rules.cancelled))found.set(journey.id,journey);
  function complete(half){
    // A train that goes on needs no time to change; any other does.
    // Reserve one change at the via stop when looking beyond the minimum wait.
    const remaining=most-half.changes-1,transfer={...rules,changes:remaining,count:1};
    const others=arrive?planner.before(from,via,half.departure,{...rules,count:3}):planner.search(via,to,half.arrival,{...rules,count:3});
    if(remaining>=0)others.push(...(arrive?planner.before(from,via,half.departure-wait,transfer):planner.search(via,to,half.arrival+wait,transfer)));
    const best=others.map(other=>arrive?join(other,half,margin):join(half,other,margin)).filter(whole=>whole&&whole.changes<=most).sort((a,b)=>(arrive?b.departure-a.departure:a.arrival-b.arrival)||a.changes-b.changes)[0];
    if(best)found.set(best.id,best);
  }
  // Only widen a short result. A larger search can reorder the first choices.
  if(most>0&&count>0){
    const seen=new Set();
    for(let size=count;size<=count*4;size*=2){
      const halves=arrive?planner.before(via,to,time,{...rules,count:size}):planner.search(from,via,time,{...rules,count:size});
      for(const half of halves){
        if(size>count&&found.size>=count)break;
        if(!seen.has(half.id)){seen.add(half.id);complete(half);}
      }
      if(found.size>=count||halves.length<size)break;
    }
  }
  const all=[...found.values()],worse=(a,b)=>a!==b&&b.departure>=a.departure&&b.arrival<=a.arrival&&b.changes<=a.changes&&(b.departure>a.departure||b.arrival<a.arrival);
  return all.filter(a=>!all.some(b=>worse(a,b))).sort((a,b)=>arrive?b.departure-a.departure:a.departure-b.departure).slice(0,count);
}

// The moment in the world of a time counted from midnight in Switzerland.
export function instant(day,seconds){
  const civil=Date.parse(day)+seconds*1000;
  // Prefer the first occurrence in autumn. In the spring gap move forward by the gap.
  for(const hours of [2,1]){
    const date=new Date(civil-hours*3600000),local=timeNow(date);
    if(Date.parse(local.day)+local.seconds*1000===civil)return date;
  }
  return new Date(civil-3600000);
}
// A journey as a calendar file. Lines have at most 75 bytes, as the format asks.
export function calendar({id,day,departure,arrival},{title,place,notes,address=''},stamp=new Date()){
  const utc=date=>date.toISOString().replace(/[-:]|\.\d+/g,''),clean=value=>value.replace(/[\\;,]/g,'\\$&').replace(/\r\n?|\n/g,'\\n'),bytes=new TextEncoder();
  const fold=line=>{let result='',size=0;for(const letter of line){const n=bytes.encode(letter).length;if(size+n>74){result+='\r\n ';size=1;}result+=letter;size+=n;}return result;};
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//RailView//RailView//FR','BEGIN:VEVENT','UID:'+clean(id.replace(/[^\w|~-]/g,''))+'@railview','DTSTAMP:'+utc(stamp),'DTSTART:'+utc(instant(day,departure)),'DTEND:'+utc(instant(day,arrival)),
    'SUMMARY:'+clean(title),'LOCATION:'+clean(place),'DESCRIPTION:'+clean(notes),...(address?['URL:'+address]:[]),'END:VEVENT','END:VCALENDAR'].map(fold).join('\r\n')+'\r\n';
}

export const journeyMinutes=seconds=>Math.round(seconds/60);

// The fastest arrives early without a long ride: arriving a minute later must save more than three on board.
// So a shorter train an hour later never wins, and nobody leaves half an hour early to gain five minutes.
// With a time to arrive by, all are in time: leaving late takes the place of arriving early.
export function fastest(list,arriveBy=false,deadline=Infinity){
  let best=null,open=0;
  for(const {id,wait,e} of list){
    if(e.problem||wait<0||arriveBy&&wait+e.arrival-e.departure>deadline)continue;
    open++;
    const ride=e.arrival-e.departure,cost=(arriveBy?-wait:wait+ride)+ride/3;
    if(!best||cost<best.cost)best={id,cost};
  }
  return open>1?best.id:null;
}

// The same journey with what is known live: expected times, platforms, and changes that no longer work.
export function expect(journey,live){
  let problem='';
  const trains=journey.trains.map(leg=>{
    const {train:{calls,offset,index},start,end}=leg,known=live.get(leg.key),times=known?.calls??calls;
    const track=i=>{const [name,,,usual]=index.stations[calls[i]],now=known?.platforms?.[name]||usual;return {platform:now,changed:Boolean(usual&&now&&now!==usual)};};
    return {leg,live:known,cancelled:Boolean(known?.cancelled),departure:times[start+2]-offset,arrival:times[end+1]-offset,board:track(start),leave:track(end)};
  });
  // The first change that fails decides, because the rest of the journey depends on it.
  const walked=(a,b)=>journey.legs.slice(journey.legs.indexOf(a)+1,journey.legs.indexOf(b)).reduce((sum,leg)=>sum+leg.seconds,0)||undefined;
  let stuck=null;
  trains.forEach((train,i)=>{
    const before=trains[i-1];
    train.gap=before?train.departure-before.arrival:null;
    if(before){
      train.walk=walked(before.leg,train.leg);
      train.tight=train.gap<(train.walk??changeTime(train.leg.from));train.missed=train.gap<(train.walk??60);
    }
    if(!stuck&&(train.cancelled||train.missed)){stuck=train;problem=train.cancelled?'cancelled':'missed';}
  });
  const first=trains[0],last=trains.at(-1);
  return {trains,problem,stuck,tight:trains.some(t=>t.tight),known:trains.some(t=>t.live),arrivalKnown:Boolean(last.live?.calls&&last.live.delay!==null&&!last.cancelled),
    initial:journey.legs[0].walk?journey.legs[0]:null,
    departure:journey.departure+first.departure-first.leg.departure,arrival:journey.arrival+last.arrival-last.leg.arrival,
    late:displayedDelay(last.leg.arrival,last.arrival),lateStart:displayedDelay(first.leg.departure,first.departure)};
}

// Access and the first walk cover the same approach to the train.
export const leaveIn=(e,seconds,minutes)=>e.trains[0].departure-seconds-Math.max(minutes*60,e.initial?.seconds??0);
export const outward=(seconds,hour)=>seconds>=10800&&seconds<hour*3600;

// With no intermediate stop, leave time to board before sounding the reminder.
export function noticeAt({departure,arrival,leg,live},minutes){
  const at=arrival-minutes*60;
  if(at>departure)return at;
  if(leg.start==null||leg.end-leg.start<=3)return (departure+arrival)/2;
  const previous=(live?.calls??leg.train.calls)[leg.end-2]-leg.train.offset;
  // A large delay can flatten consecutive live calls to the same instant.
  return previous>=arrival?(departure+arrival)/2:Math.max(departure+1,previous);
}

// Only two observed tracks can establish a change. A gap is not a return to the timetable.
export function platformChange(previous,current){
  if(!current||current===previous?.track)return previous;
  const seen=previous?.seen??[],pair=previous&&previous.track+'→'+current;
  const changed=Boolean(pair&&!seen.includes(pair));
  return {track:current,seen:changed?[...seen,pair]:seen,changed};
}

// What the traveller has to do next, from an expected journey: leave, get off or change. Nothing once it is over or broken.
export function stepNow({trains,problem,initial},seconds,minutes=2){
  if(problem)return null;
  for(const [i,{leg,departure,arrival,board,leave}] of trains.entries()){
    if(!i&&initial&&seconds<departure){
      const wait=departure-initial.seconds-seconds;
      return {kind:wait<0?'lateWalk':'walk',at:initial.from,to:initial.to,wait};
    }
    const usual=at=>leg.train.index?.stations[leg.train.calls[at]][3];
    if(seconds<departure)return {usual:usual(leg.start),kind:i?'change':'leave',at:leg.from,line:leg.train.line,platform:board.platform,wait:departure-seconds};
    if(seconds<arrival){const next=trains[i+1];return {kind:'off',usual:usual(leg.end),ready:seconds>=noticeAt(trains[i],minutes),at:leg.to,platform:leave.platform,wait:arrival-seconds,key:leg.key+'~'+leg.end,next:next?{line:next.leg.train.line,at:next.leg.from,platform:next.board.platform,departure:next.departure}:null};}
  }
  return null;
}

// The next day a saved train runs, from the trips that carry its number: the one on its way counts until it arrives.
export function nextRun(rows,index,at,now,{days=14,first='',last='9999',live=new Map()}={}){
  for(let n=-1;n<days;n++){
    const day=new Date(Date.parse(now.day)+n*86400000).toISOString().slice(0,10),offset=-n*86400||0;
    if(day<first||day>last)continue;
    for(const row of rows){
      const calls=row[4];
      if(!runs(index.services,row[3],day))continue;
      const known=live.get(keyOf(day,row));
      const times=known?.calls??calls;
      if(times.at(-1)-offset<=now.seconds)continue;
      for(let i=0;i<calls.length-3;i+=3)if(index.stations[calls[i]][0]===at&&(!known?.cancelled||times[i+2]-offset>now.seconds))return {train:describe({day,offset,index},row),start:i,days:n};
    }
  }
  return null;
}
