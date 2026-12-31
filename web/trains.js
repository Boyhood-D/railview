// Timetable logic: what runs, where each train is, and what leaves a station. No page access here.
import {mercator,inside} from './geo.js';
import {say} from './lang.js';
import {sample} from './paths.js';

const formatter=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Zurich',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
export function timeNow(date=new Date()){
  const t=Object.fromEntries(formatter.formatToParts(date).map(v=>[v.type,v.value]));
  return momentOf([t.year,t.month,t.day].join('-'),+t.hour*3600 + +t.minute*60 + +t.second);
}
export function validDay(day){
  const time=Date.parse(day);
  return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===day;
}
export function momentOf(day,seconds){
  const near=days=>new Date(Date.parse(day+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);
  return {day,yesterday:near(-1),tomorrow:near(1),seconds};
}
// The welcome follows the moment of the day.
export const greeting=hour=>hour<5||hour>=23?'Belle nuit':hour<11?'Belle matinée':hour<14?'Bonjour':hour<18?'Bel après-midi':'Bonsoir';
// Seconds between midnight of a trip's day and midnight today: trips count from their own day.
export const offsetOf=(today,day)=>(Date.parse(today)-Date.parse(day))/1000;
// Names a trip in the same way after the timetable has been published again.
export function keyOf(day,trip){
  // The same row can serve several days: the last name is kept with its day.
  if(trip.day!==day){trip.day=day;trip.key=[day,trip[2],trip[4][2],trip[1]].join('_');}
  return trip.key;
}
export function clock(value){
  const minutes=((Math.floor(value/60)%1440)+1440)%1440;
  return String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
}
// Use the same minute boundaries as clock, including across midnight.
export function displayedDelay(planned,expected){
  const minutes=Math.floor(expected/60)-Math.floor(planned/60);
  return minutes%1440?minutes:0;
}
export function countdown(seconds){
  const minutes=Math.floor(seconds/60);
  if(minutes<1)return say('maintenant');
  if(minutes<60)return minutes+'\u00a0min';
  return Math.floor(minutes/60)+'\u00a0h\u00a0'+String(minutes%60).padStart(2,'0');
}
// Thousands of services are asked about the same day: what depends on the day alone is worked out once.
let ruled={};
export function runs(services,id,day){
  if(ruled.day!==day)ruled={day,compact:day.replaceAll('-',''),bit:1<<(new Date(day+'T00:00:00Z').getUTCDay()+6)%7};
  const [first,last,mask,exceptions]=services[id],override=exceptions[ruled.compact];
  if(override!==undefined)return override===1;
  return day>=first&&day<=last&&Boolean(mask&ruled.bit);
}
export function servicesOn(index,day){
  const days=index.days??=new Map(),today=days.get(day)??index.services.map((_,id)=>runs(index.services,id,day));
  // Keep nearby days for the map and the two most recent searches.
  days.delete(day);days.set(day,today);
  if(days.size>6)days.delete(days.keys().next().value);
  return today;
}
const longDistance=new Set(['IC','IR','EC','ICE','RJX','RJ','TGV','NJ','EN','GEX','BEX','GPX','PE']);
export function groupOf(line){
  const type=line.match(/^[A-Za-z]*/)[0].toUpperCase();
  return longDistance.has(type)?'long':type==='S'||type==='SN'?'suburban':'regional';
}
// Accents, case, punctuation, the space in "IC 1" and the spelling of Saint are ignored.
// The same few thousand names come back at each letter: what they become is remembered.
const plain=new Map();
export function searchable(text){
  let found=plain.get(text);
  if(found===undefined)plain.set(text,found=simplify(text));
  return found;
}
function simplify(text){
  return text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
    .replace(/\b(saint|sainte|sankt|santa|san|ste)\b/g,'st').replace(/\bhbf\b/g,'hb').replace(/([a-z]) (?=\d)/g,'$1');
}
// Names of Swiss cities in the other languages, and names people use instead of the official one.
const otherNames={'san gallo':'st gallen',sciaffusa:'schaffhausen',soletta:'solothurn',bale:'basel',basle:'basel',basilea:'basel',berne:'bern',berna:'bern',lucerne:'luzern',lucerna:'luzern',soleure:'solothurn',coire:'chur',coira:'chur','st gall':'st gallen',
  geneva:'geneve',genf:'geneve',ginevra:'geneve',cornavin:'geneve',zurigo:'zurich',winterthour:'winterthur',schaffhouse:'schaffhausen',thoune:'thun',brigue:'brig',viege:'visp',loeche:'leuk',
  sitten:'sion',siders:'sierre',zoug:'zug',glaris:'glarus',bellinzone:'bellinzona',morat:'murten',neuenburg:'neuchatel',delsberg:'delemont',losanna:'lausanne',milan:'milano',
  'zurich aeroport':'zurich flughafen','zurich airport':'zurich flughafen','geneva airport':'geneve aeroport'};
function spellings(query){
  const text=simplify(query);
  if(!text)return [];
  const others=Object.entries(otherNames).filter(([name])=>name===text||(text.length>2&&name.startsWith(text))||text.startsWith(name+' '))
    .map(([name,official])=>[name===text,text.startsWith(name)?official+text.slice(name.length):official]);
  // An exact name of a city goes before stations that only begin with the same letters.
  return [...new Set([...others.filter(([exact])=>exact).map(o=>o[1]),text,...others.map(o=>o[1])])];
}

export function createStations(index){
  if(index.places)return index.places;
  const {stations}=index;
  for(const station of stations)station[2]=mercator(station[2]);
  return index.places=stations;
}
// The files for the last half hour (late trains) and the next hour and a half (departures), or for a longer time.
export function targetsFor(now,editions,ahead=5400){
  const targets=[];
  for(const [day,offset] of [[now.day,0],[now.yesterday,86400],[now.tomorrow,-86400]]){
    const edition=editions.find(e=>day>=e.first&&day<=e.last);
    if(!edition)continue;
    const seconds=now.seconds+offset;
    const buckets=[];
    for(let b=Math.max(0,Math.floor((seconds-1800)/21600));b<=Math.floor((seconds+ahead)/21600);b++)if(edition.buckets[b])buckets.push(b);
    if(buckets.length)targets.push({day,offset,year:edition.year,buckets});
  }
  return targets;
}

export function calculate(sessions,now,border,live=new Map()){
  const result=[];
  for(const {day,offset,index,trips,path} of sessions){
    const {stations}=index,seconds=now.seconds+offset;
    for(const trip of trips){
      const [id,line,number,,calls,owner]=trip,key=keyOf(day,trip),known=live.get(key),times=known?.calls??calls;
      if(known?.cancelled||seconds<times[1]||seconds>=times.at(-1))continue;
      let pos=0;
      while(pos+3<times.length&&times[pos+2]<=seconds)pos+=3;
      const previous=Math.max(0,pos-3),atPlatform=seconds>=times[pos+1];
      const late=known?Math.round((times[pos+1+!pos]-calls[pos+1+!pos])/60):0;
      const train={key,id,day,offset,owner,late,line:line||String(number||'Train'),number,calls,times,index,pos,live:known?.delay===null&&!known.cancelled?undefined:known,atPlatform,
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
      let place=places.get(name);
      // A station without a train at this hour exists all the same: it comes last.
      if(!place){
        if(!inside(border,x,y))return;
        places.set(name,place={name,x,y,number,rank:0,best:0,search:searchable(name)});
      }
      place.rank+=weight;
      if(weight>place.best){place.best=weight;place.x=x;place.y=y;place.number=number;}
    });
  }
  return [...places.values()].sort((a,b)=>b.rank-a.rank);
}
// Which trips call at each station, built once for the trips of a day.
const callsByName=new WeakMap();
function callsAt({index,trips},name){
  let names=callsByName.get(trips);
  if(!names){
    callsByName.set(trips,names=new Map());
    for(const trip of trips)for(let i=0,calls=trip[4];i<calls.length;i+=3){
      const station=index.stations[calls[i]][0],list=names.get(station);
      if(list)list.push(trip,i);else names.set(station,[trip,i]);
    }
  }
  return names.get(name)??[];
}
export function departures(sessions,now,name,live=new Map(),{limit=40,ahead=5400}={}){
  const found=new Map();
  for(const session of sessions){
    const {day,offset,index}=session,list=callsAt(session,name);
    for(let n=0;n<list.length;n+=2){
      const trip=list[n],i=list[n+1],calls=trip[4];
      if(i===calls.length-3)continue;
      const [,line,number]=trip,key=keyOf(day,trip),known=live.get(key),time=calls[i+2]-offset,expected=(known?.calls??calls)[i+2]-offset;
      if(expected<now.seconds||time>now.seconds+ahead)continue;
      // A train that comes back to the same station: its next departure counts.
      if(found.has(key))continue;
      const platform=index.stations[calls[i]][3];
      found.set(key,{key,line:line||String(number||'Train'),number,time,expected,live:known?.delay===null&&!known.cancelled?undefined:known,platform:known?.platforms?.[name]||platform,
        changed:Boolean(known?.platforms?.[name]&&platform&&known.platforms[name]!==platform),
        destination:index.stations[calls.at(-3)][0],calls,index,day,offset,at:i});
    }
  }
  // By the time they really leave: a short list must not lose a train to a late one.
  return [...found.values()].sort((a,b)=>a.expected-b.expected||a.time-b.time||collator.compare(a.line,b.line)).slice(0,limit);
}
// The trains that come to a station, with where they come from, in the form of a departure.
export function arrivals(sessions,now,name,live=new Map(),{limit=40,ahead=5400}={}){
  const found=new Map();
  for(const session of sessions){
    const {day,offset,index}=session,list=callsAt(session,name);
    for(let n=0;n<list.length;n+=2){
      const trip=list[n],i=list[n+1],calls=trip[4];
      if(!i)continue;
      const [,line,number]=trip,key=keyOf(day,trip),known=live.get(key),time=calls[i+1]-offset,expected=(known?.calls??calls)[i+1]-offset;
      if(expected<now.seconds||time>now.seconds+ahead||found.has(key))continue;
      const platform=index.stations[calls[i]][3],told=known?.platforms?.[name];
      found.set(key,{key,line:line||String(number||'Train'),number,time,expected,live:known?.delay===null&&!known.cancelled?undefined:known,platform:told||platform,changed:Boolean(told&&platform&&told!==platform),destination:index.stations[calls[0]][0]});
    }
  }
  return [...found.values()].sort((a,b)=>a.expected-b.expected||a.time-b.time||collator.compare(a.line,b.line)).slice(0,limit);
}
// The departures that go on to a place without a change, each with the stop that was found and its arrival there.
export function towards(list,query){
  const texts=spellings(query);
  return list.flatMap(d=>{
    // The station of that very name goes before one that only begins like it.
    for(const text of texts)for(const exact of [true,false])for(let i=d.at+3;i<d.calls.length;i+=3){
      const stop=d.index.stations[d.calls[i]][0],name=searchable(stop);
      if(exact?name===text:name.startsWith(text)||name.includes(' '+text))return [{...d,stop,arrival:(d.live?.calls??d.calls)[i+1]-d.offset}];
    }
    return [];
  });
}
const collator=new Intl.Collator('fr',{numeric:true});
// Trains that leave the same station later and also call at the destination.
export function alternatives(sessions,now,from,to,key,live){
  return departures(sessions,now,from,live,{limit:400}).filter(d=>{
    if(d.key===key||d.live?.cancelled)return false;
    let left=false;
    for(let i=0;i<d.calls.length;i+=3){const name=d.index.stations[d.calls[i]][0];if(left&&name===to)return true;left||=name===from;}
    return false;
  }).sort((a,b)=>a.expected-b.expected).slice(0,3);
}
// The few stations whose departure boards together name the most trains now running.
export function watchList(trains,seconds,count=30){
  const boards=new Map(),result=[],seen=new Set();
  for(const {key,calls,index,offset} of trains)for(let i=0;i<calls.length-3;i+=3){
    const time=calls[i+2]-offset,number=index.stations[calls[i]][4];
    if(!number||time<seconds-1500||time>seconds+3600)continue;
    if(!boards.has(number))boards.set(number,[]);
    boards.get(number).push([time,key]);
  }
  // A board has 160 rows, so the largest stations reach about an hour ahead.
  // What a board can add only gets smaller: one that added less than the best so far is not counted again.
  const most=new Map();
  for(const [number,rows] of boards){boards.set(number,rows.sort((a,b)=>a[0]-b[0]).slice(0,120).map(r=>r[1]));most.set(number,Infinity);}
  while(result.length<count){
    let best=0,chosen=null;
    for(const [number,keys] of boards){
      if(most.get(number)<=best)continue;
      let gain=0;for(const key of keys)if(!seen.has(key))gain++;
      most.set(number,gain);if(gain>best){best=gain;chosen=number;}
    }
    if(!best)break;
    result.push(chosen);for(const key of boards.get(chosen))seen.add(key);
  }
  return result;
}
let lastQuery,scores;
export function searchTrains(trains,query){
  if(query!==lastQuery){lastQuery=query;scores=new WeakMap();}
  const order=['long','regional','suburban'],texts=spellings(query);
  if(!texts.length)return [...trains].sort((a,b)=>order.indexOf(a.group)-order.indexOf(b.group)||collator.compare(a.line,b.line));
  const best=train=>texts.reduce((found,text)=>{const s=score(train,text);return s>=0&&(found<0||s<found)?s:found;},-1);
  const score=(train,text)=>{
    const line=searchable(train.line);
    if(line===text||String(train.number)===text)return 0;
    if(line.startsWith(text))return 1;
    if(searchable(train.destination).includes(text))return 2;
    for(let i=train.pos;i<train.calls.length;i+=3)
      if(searchable(train.index.stations[train.calls[i]][0]).includes(text))return 3;
    return -1;
  };
  // Live positions are new objects each time. The timetable calls stay the same.
  const match=train=>{
    const {calls,index,pos,day,line,number,destination}=train,old=scores.get(calls);
    if(old&&old.index===index&&old.pos===pos&&old.day===day&&old.line===line&&old.number===number&&old.destination===destination)return old.score;
    const score=best(train);
    scores.set(calls,{index,pos,day,line,number,destination,score});
    return score;
  };
  return trains.map(train=>[match(train),train]).filter(([s])=>s>=0)
    .sort(([s,a],[t,b])=>s-t||collator.compare(a.line,b.line)).map(([,train])=>train);
}
export function searchStations(stations,query,limit=6){
  const starts=new Set(),words=new Set();
  for(const text of spellings(query))for(const place of stations){
    if(place.search.startsWith(text))starts.add(place);
    else if(place.search.includes(' '+text)||(text.length>2&&place.search.includes(text)))words.add(place);
  }
  return [...new Set([...starts,...words])].slice(0,limit);
}
// Branch only at a mismatch. At most two edits remain, even for a long name.
function closeName(a,b,left,i=0,j=0){
  if(Math.abs(a.length-i-b.length+j)>left)return 3;
  while(i<a.length&&a[i]===b[j]){i++;j++;}
  if(i===a.length||j===b.length)return a.length-i+b.length-j;
  if(!left)return 3;
  const swap=a[i]===b[j+1]&&a[i+1]===b[j];
  return 1+Math.min(closeName(a,b,left-1,i+1,j+1),closeName(a,b,left-1,i+1,j),
    closeName(a,b,left-1,i,j+1),swap?closeName(a,b,left-1,i+2,j+2):3);
}
// Written as it sounds, in any of the languages of the country: Zurik, Lozane, Schaffausen.
const sounds=text=>text.replace(/eau|au/g,'o').replace(/sch|sh/g,'s').replace(/ph/g,'f').replace(/qu|ch|ck|c(?![eiy])/g,'k').replace(/[cz]/g,'s')
  .replace(/y/g,'i').replace(/w/g,'v').replace(/h/g,'').replace(/([a-z])\1+/g,'$1');
const aliases=new Map(Object.entries(otherNames).map(([name,official])=>[sounds(simplify(name)),official]));
const heard=new WeakMap();
export function suggestStations(stations,query){
  const name=simplify(query),letters=name.replace(/ /g,'').length;
  if(letters<4||/\d/.test(name))return [];
  const limit=letters<6?1:2,buckets=[[],[],[]],sound=sounds(name),alias=aliases.get(sound.replace(/^sant /,'st '));
  // The list is the same from one letter to the next.
  if(!heard.has(stations))heard.set(stations,stations.map(({search})=>[search,...(search.includes(' ')?[search.slice(0,search.indexOf(' '))]:[])].map(text=>[text,sounds(text)])));
  const names=heard.get(stations),ending=sound.endsWith('o')?sound.slice(0,-1)+'eux':null;
  for(const [i,place] of stations.entries()){
    let distance=alias===place.search?0:3;
    for(const [text,spoken] of names[i]){
      distance=Math.min(distance,closeName(name,text,text.length<5?1:limit));
      if(sound.length>2){
        const apart=spoken===ending?0:closeName(sound,spoken,letters<6||spoken.length<5?0:1);
        // The same sound is the best guess, one letter away from it the last.
        if(!apart)distance=0;else if(apart===1)distance=Math.min(distance,2);
      }
    }
    // Places already come in timetable rank order.
    if(distance<=limit&&buckets[distance].length<3)buckets[distance].push(place);
    if(buckets[0].length===3)break;
  }
  return buckets.flat().slice(0,3);
}
// "Lausanne Bern", "Olten à Thoune": the two stations of a question, or null.
export function searchRoute(stations,query){
  const words=query.replace(/→|->|\|/g,' ').split(/\s+/).filter(word=>word&&!/^(à|a|vers|nach)$/i.test(word)),find=part=>{
    const text=part.join(' '),[place]=text.length>2?searchStations(stations,text,1):[];
    return place&&spellings(text).some(name=>place.search.startsWith(name))?place.name:'';
  };
  for(let i=1;i<words.length;i++){const from=find(words.slice(0,i)),to=find(words.slice(i));if(from&&to&&from!==to)return [from,to];}
  return null;
}
