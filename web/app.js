import {createBorder,inside,mercator} from './geo.js';
import {decodeNetwork,decodeTrips,keepOnly,loadFile,loadManifest} from './data.js';
import {pathIndex} from './paths.js';
import {alternatives,calculate,clock,countdown,createStations,departures,groupOf,keyOf,offsetOf,rankStations,runs,searchStations,searchTrains,targetsFor,timeNow,watchList} from './trains.js';
import {createLive} from './live.js';
import {createMap,levels} from './map.js';
import {createSheet} from './sheet.js';
import {companyOf,liveryOf,trainArt} from './art.js';
import {liveries} from './liveries.js';

const $=id=>document.getElementById(id);
// The only HTML the page can build is its own train drawings, chosen by name.
const drawing=window.trustedTypes?.createPolicy('railview',{createHTML:trainArt})??{createHTML:trainArt};
const calm=matchMedia('(prefers-reduced-motion: reduce)');
const opening=()=>document.documentElement.classList.contains('opening');
const groupNames={long:'Grandes lignes',regional:'Régional',suburban:'S-Bahn'};
const stored=(key,fallback)=>{try{return JSON.parse(localStorage.getItem('railview-'+key))??fallback;}catch{return fallback;}};
const store=(key,value)=>{try{localStorage.setItem('railview-'+key,JSON.stringify(value));}catch{}};

let network,border,sessions=[],sessionKey=null,loading=null,published=null,trains=[],places=[],byName=new Map(),problem='';
let view={name:'home'},depth=0,filter='all',results=50,earlier=false,backToField=false,followed=false,lastTrain=null,ground=stored('ground','plan'),favourites=stored('favourites',[]);
// What an older version or another page left in the storage is checked before use.
if(!['plan','satellite'].includes(ground))ground='plan';
favourites=Array.isArray(favourites)?[...new Set(favourites.filter(name=>typeof name==='string'))].slice(0,50):[];
// Where the reader was in each step of the history.
const visits=[];

const map=createMap({
  onSelectTrain:key=>open({name:'train',key}),
  onSelectStation:name=>open({name:'station',station:name}),
  onMove:({moved,follow})=>{
    $('recentre-block').hidden=!moved;followed=follow;drawFollow();
    clearTimeout(map?.pause);if(map)map.pause=setTimeout(()=>{if(view.name==='home')drawHome();},250);
  }
});
const sheet=createSheet({onChange:free=>map.setFree(free)});
const live=createLive({sessions:()=>sessions,wanted:liveJobs,onChange:()=>update()});

// DOM helpers -------------------------------------------------------------------------------
function text(element,value){if(element.textContent!==value)element.textContent=value;}
function make(tag,className,content){
  const element=document.createElement(tag);
  if(className)element.className=className;
  if(content!==undefined)element.append(...[content].flat());
  return element;
}
// Rows are reused by key, so a tap, the focus and the scroll position survive a refresh.
function fill(list,items,keyOf,draw){
  const rows=list.rows??=new Map(),keys=new Set(items.map(keyOf));
  for(const [key,row] of rows)if(!keys.has(key)){row.remove();rows.delete(key);}
  let cursor=list.firstChild;
  for(const item of items){
    const key=keyOf(item),{signature,build}=draw(item);
    let row=rows.get(key);
    if(!row||row.signature!==signature){
      const fresh=make('li','',build());fresh.signature=signature;fresh.rowKey=key;
      const focused=row?.contains(document.activeElement);
      if(row){if(cursor===row)cursor=fresh;row.replaceWith(fresh);}
      rows.set(key,row=fresh);
      if(focused)fresh.querySelector('button')?.focus({preventScroll:true});
    }
    if(row===cursor)cursor=cursor.nextSibling;else list.insertBefore(row,cursor);
  }
}
function pill(line){return make('span','pill '+groupOf(line),line);}
function button(className,children,action){
  const element=make('button',className,children);element.type='button';element.addEventListener('click',action);return element;
}
let toastTimer=0;
function toast(message){
  text($('toast'),message);$('toast').classList.add('on');
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('on'),2600);
}

// Navigation: one thing at a time in the panel, and the browser's Back button works ----------
function hashOf(target){
  if(target.name==='station')return '#gare='+encodeURIComponent(target.station);
  if(target.name==='train'){
    const train=target.train??findTrip(target.key);
    if(train)return '#train='+encodeURIComponent(train.key);
  }
  return location.pathname+location.search;
}
function open(target,{replace=false}={}){
  if(target.name==='train')target.train=findTrip(target.key);
  if(target.name==='train'&&!target.train)return;
  if(target.name===view.name&&target.key===view.key&&target.station===view.station)return;
  const {name,key,station}=target,row=document.activeElement?.closest('li');
  visits[depth]={scroll:$('scroller').scrollTop,list:row?.parentElement,row:row?.rowKey};
  if(replace)history.replaceState({name,key,station,depth},'',hashOf(target));
  else history.pushState({name,key,station,depth:++depth},'',hashOf(target));
  show(target);
}
function back(){if(depth>0)history.back();else{history.replaceState({name:'home',depth:0},'',hashOf({name:'home'}));show({name:'home'},-1);}}
addEventListener('popstate',event=>{
  const target=event.state??{name:'home',depth:0};
  depth=target.depth??0;
  if(!event.state){fromHash();return;}
  show(target.name==='train'&&!findTrip(target.key)?{name:'home'}:{...target},-1);
});
const sections={home:'home',search:'results',station:'station',train:'train',options:'options'};
function show(target,direction=1){
  const before=view;view=target;
  for(const [name,id] of Object.entries(sections))$(id).hidden=name!==target.name;
  $('finder').hidden=!['home','search'].includes(target.name);
  $('leave-search').hidden=target.name!=='search';
  if(target.name==='home')$('search').value='';
  $('scroller').scrollTop=0;
  // The panel takes its place first: the map then aims at what stays visible.
  sheet.set({home:'peek',search:'full',station:'half',train:'half',options:'half'}[target.name]);
  if(target.name==='train'){earlier=false;lastTrain=target.train??=findTrip(target.key);$('stops').rows?.clear();$('stops').replaceChildren();}
  placeThumbs();
  if(target.name!=='options'||before.name==='home'){
    if(target.name==='station')map.selectStation(byName.get(target.station)??null);
    else if(target.name!=='train')map.selectStation(null);
  }
  if(target.name==='train'){drawPortrait(target.train);const train=trains.find(t=>t.key===target.key);if(train)map.selectTrain(train,pathOf(train));}
  update(false);
  if(before.name!==target.name||target.name==='train'||target.name==='station'){
    const section=$(sections[target.name]);
    section.animate(calm.matches?[{opacity:0},{opacity:1}]:[{opacity:0,transform:`translateX(${36*direction}px)`},{opacity:1,transform:'none'}],{duration:calm.matches?120:380,easing:'cubic-bezier(.32,.72,0,1)'});
    if(direction>0&&!calm.matches&&(target.name==='station'||target.name==='train'))
      [...section.querySelectorAll('.rows>li,.stops>li')].slice(0,12).forEach((row,i)=>row.animate([{opacity:0,transform:'translateY(14px)'},{opacity:1,transform:'none'}],{duration:420,delay:60+i*28,easing:'cubic-bezier(.23,1,.32,1)',fill:'backwards'}));
    if(backToField){backToField=false;$('search').focus({preventScroll:true});}
    else{
      const last=direction<0?visits[depth]:null,row=last?.list?.rows?.get(last.row)?.querySelector('button');
      if(last&&['side','full'].includes(sheet.stop()))$('scroller').scrollTop=last.scroll;
      // The focus moves once the panel has started, so opening stays fluid.
      requestAnimationFrame(()=>{if(view===target)(row??(['home','search'].includes(target.name)?null:section.querySelector('h2')))?.focus({preventScroll:true});});
    }
  }
  live.now();
}
function findTrip(key){
  const running=trains.find(t=>t.key===key);
  if(running)return running;
  if(lastTrain?.key===key)return lastTrain;
  for(const {day,offset,index,trips} of sessions)if(key?.startsWith(day+'_')){
    const trip=trips.find(t=>keyOf(day,t)===key);
    if(trip){const [id,line,number,,calls,owner]=trip;return {key,id,day,offset,index,number,calls,owner,line:line||String(number||'Train'),
      group:groupOf(line||''),origin:index.stations[calls[0]][0],destination:index.stations[calls.at(-3)][0]};}
  }
  return null;
}
function fromHash(){
  const [kind,value='']=decodeURIComponentSafe(location.hash.slice(1)).split('=');
  // The address becomes a real step of the history, so Back returns to it.
  const enter=target=>{const {name,key,station}=target;history.replaceState({name,key,station,depth},'',hashOf(target));show(target);};
  if(kind==='gare'&&byName.has(value))enter({name:'station',station:value});
  else if(kind==='train'){
    if(findTrip(value))enter({name:'train',key:value});
    else{toast('Ce train ne circule plus.');history.replaceState({name:'home',depth:0},'',hashOf({name:'home'}));show({name:'home'});}
  }else if(kind==='gare'){toast('Cette gare est introuvable.');history.replaceState({name:'home',depth:0},'',hashOf({name:'home'}));show({name:'home'});}
  else show({name:'home'});
}
function decodeURIComponentSafe(value){try{return decodeURIComponent(value);}catch{return '';}}

// Panel contents ----------------------------------------------------------------------------
function trainRow(train){
  const {late}=train;
  return {signature:[train.next,train.atPlatform,late,Boolean(train.live)].join(),build:()=>button('',[pill(train.line),
    make('span','text',[make('strong','',train.destination),make('small','',(train.atPlatform?'À quai à ':'Prochain arrêt ')+train.next)]),
    make('span','delay '+(late>0?'late':'good'),late>0?'+'+late+' min':train.live?'à l’heure':'')],()=>open({name:'train',key:train.key}))};
}
function stationRow(place){
  return {signature:'',build:()=>button('',[make('i','sign'),make('span','text',make('strong','',place.name))],()=>open({name:'station',station:place.name}))};
}
function favouriteRow(place){
  const next=departures(sessions,timeNow(),place.name,live.values).filter(d=>!d.live?.cancelled).sort((a,b)=>a.expected-b.expected)[0];
  if(!next)return stationRow(place);
  const late=Math.round((next.expected-next.time)/60);
  return {signature:next.key+late,build:()=>button('',[make('i','sign'),make('span','text',[make('strong','',place.name),make('small','',next.line+' '+next.destination)]),
    make('span','due',[make('time','',clock(next.expected)),make('small',late>0?'late':'',late>0?'+'+late+' min':'prochain départ')])],()=>open({name:'station',station:place.name}))};
}
function drawHome(){
  const visible=map.counts().visible,known=trains.filter(t=>t.live&&(filter==='all'||t.group===filter)).length;
  roll($('total'),sessions.length?visible:null);
  text($('summary-text'),!sessions.length?'':(visible>1?'trains':'train')+' en circulation');
  const delayed=trains.filter(t=>t.late>=3&&(filter==='all'||t.group===filter)).sort((a,b)=>b.late-a.late);
  text($('summary-live'),known&&!delayed.length?'Aucun retard connu':'');
  $('summary-late').hidden=!delayed.length;text($('summary-late'),delayed.length+' en retard');
  $('delayed-block').hidden=!delayed.length;
  text($('delayed-count'),String(delayed.length));
  fill($('delayed'),delayed.slice(0,5),t=>t.key,trainRow);
  const mine=favourites.map(name=>byName.get(name)).filter(Boolean);
  $('favourites-block').hidden=!mine.length;
  fill($('favourites'),mine,p=>p.name,favouriteRow);
  const near=map.placesInView(6);$('nearby-block').hidden=!near.length;
  fill($('nearby'),near,p=>p.name,stationRow);
}
// The first number counts up while the trains appear on the map.
let rolling=0,rolled=false;
function roll(element,value){
  if(value&&opening()){text(element,String(value));return;}
  if(value===null||rolled||calm.matches||!value){cancelAnimationFrame(rolling);rolling=0;text(element,value===null?'':String(value));return;}
  if(rolling)return;
  const start=performance.now(),step=time=>{
    const t=Math.min(1,Math.max(0,(time-start)/1100));text(element,String(Math.round(value*(1-(1-t)**4))));
    rolling=t<1?requestAnimationFrame(step):0;rolled=t===1;
  };
  rolling=requestAnimationFrame(step);
}
function drawResults(){
  const query=$('search').value.trim(),stations=query?searchStations(places,query):[...new Set([...favourites.map(name=>byName.get(name)).filter(Boolean),...map.placesInView(4)])].slice(0,6),found=query?searchTrains(trains,query):searchTrains(map.trainsInView(),'');
  $('found-stations-block').hidden=!stations.length;fill($('found-stations'),stations,p=>p.name,stationRow);
  $('found-trains-block').hidden=!found.length;
  text($('found-trains-title'),query?'Trains':'Trains sur la carte');
  fill($('found-trains'),found.slice(0,results),t=>t.key,trainRow);
  $('more').hidden=found.length<=results;
  $('nothing').hidden=stations.length+found.length>0;
  text($('nothing'),problem||(!sessions.length?'Chargement des horaires…':query?'Aucune gare et aucun train en circulation pour « '+query+' ». Essayez une ville ou une ligne, par exemple IC1.':'Aucun train sur cette partie de la carte.'));
}
function drawStation(now){
  const name=view.station;let list=departures(sessions,now,name,live.values);
  // At night the first trains of the morning are more useful than an empty list.
  if(list.length<4)list=departures(sessions,now,name,live.values,{limit:4,ahead:6*3600});
  text($('station-name'),name);
  const favourite=favourites.includes(name);
  $('favourite').setAttribute('aria-pressed',favourite);$('favourite').setAttribute('aria-label',favourite?'Retirer de mes gares':'Ajouter à mes gares');
  const known=list.filter(d=>d.live).length;
  text($('station-status'),known?'Retards en direct pour '+known+' départ'+(known>1?'s':'')+' sur '+list.length+'.':'Horaire prévu');
  fill($('departures'),list,d=>d.key,d=>departureRow(d,now));
  $('no-departures').hidden=list.length>0;
}
function departureRow(d,now){
    const late=Math.round((d.expected-d.time)/60),wait=countdown(d.expected-now.seconds),platform=d.platform?'Voie '+d.platform:'',cancelled=d.live?.cancelled,busy=d.live?.load===3?(platform?', ':'')+'forte affluence':'';
    return {signature:[late,wait,platform,Boolean(d.live),cancelled,busy].join(),build:()=>button(d.live?.cancelled?'cancelled':'',[pill(d.line),
      make('span','text',[make('strong','',d.destination),make('small',d.changed?'late':'',d.live?.cancelled?'Supprimé':platform+(d.changed?', changée':'')+busy)]),
      make('span','due',[...(late>0&&!cancelled?[make('time','old',clock(d.time)),make('time','late',clock(d.expected))]:[make('time','',clock(d.time))]),make('small',cancelled?'':late>0?'late':d.live?'good':'',cancelled?'':late>0?'+'+late+' min, '+wait:wait)])],()=>open({name:'train',key:d.key}))};
}
function drawPortrait(train){
  const stops=[];for(let i=0;i<train.calls.length;i+=3)stops.push(train.index.stations[train.calls[i]][0]);
  const livery=liveryOf(train.owner,train.line,stops.join('|')),company=companyOf(train.owner);
  $('train-art').innerHTML=drawing.createHTML(livery);
  text($('train-model'),(company?company+'. ':'')+'Train habituel : '+liveries[livery].name);
  if(!calm.matches)$('train-art').animate([{transform:'translateX(-105%)'},{transform:'none'}],{duration:950,easing:'cubic-bezier(.16,1,.3,1)'});
}
function drawTrain(now){
  const running=trains.find(t=>t.key===view.key),train=running??findTrip(view.key);
  if(!train)return;
  if(running)lastTrain=running;
  const known=live.values.get(train.key),times=known?.calls??train.calls,{calls,index}=train,seconds=now.seconds+offsetOf(now.day,train.day);
  let pos=0;while(pos+3<times.length&&times[pos+2]<=seconds)pos+=3;
  const early=seconds<times[2]&&pos===0,over=seconds>=times.at(-1),stop=index.stations[calls[pos]],atPlatform=!early&&seconds>=times[pos+1];
  text($('train-line'),train.line);$('train-line').className='pill '+groupOf(train.line);
  text($('train-destination'),train.destination);
  const time=early?times[2]:atPlatform&&pos+3<times.length?times[pos+2]:times[pos+1];
  const gone=Boolean(known?.cancelled);document.querySelector('.next').classList.toggle('cancelled',gone);$('leg').hidden=gone;$('stops').classList.toggle('cancelled',gone);
  text($('next-label'),gone?'Train supprimé':over?'Arrivé à':early?'Départ de':atPlatform?'À quai':pos+3>=calls.length?'Terminus':'Prochain arrêt');
  text($('next-stop'),stop[0]);
  const platform=known?.platforms?.[stop[0]]||stop[3],moved=Boolean(platform&&stop[3]&&platform!==stop[3]);
  text($('next-platform'),gone||!platform?'':'Voie '+platform+(moved?', changée':''));$('next-platform').className=moved&&!gone?'late':'';
  // How far the train is on its way to the next stop.
  const share=over||early||atPlatform||!pos?Number(!early):Math.max(0,Math.min(1,(seconds-times[pos-1])/(times[pos+1]-times[pos-1]))),leg=$('leg'),mark=train.key+pos+atPlatform;
  leg.classList.toggle('gliding',leg.mark===mark);leg.mark=mark;leg.firstChild.style.transform=`translateX(${(share-1)*100}%)`;
  const late=gone?0:Math.round((times[pos+2]-calls[pos+2])/60);
  text($('next-wait'),gone?'':over?clock(times.at(-2)):countdown(time-seconds));
  const planned=early||(atPlatform&&pos+3<times.length)?calls[pos+2]:calls[pos+1],told=gone||over?'':(late>0?clock(planned)+'|':'')+(atPlatform?'Départ ':'')+clock(time);
  if($('next-time').told!==told){$('next-time').told=told;$('next-time').replaceChildren(...(gone||over?[]:[...(late>0?[make('s','',clock(planned))]:[]),(atPlatform?'Départ ':'')+clock(time)]));}
  $('next-late').hidden=!(late>0);text($('next-late'),'+'+late+' min');
  drawOthers(now,train,stop[0],gone||(late>=10&&!over));
  $('train-status').className='freshness '+(known?.cancelled||late>0?'late':known?'good':'');
  text($('train-status'),known?.cancelled?'En direct : ce train est supprimé.':known?'En direct : '+(late>0?late+' min de retard':'à l’heure')+(known.load?', affluence '+['','faible','moyenne','forte'][known.load]+' en 2e classe.':'.'):
    over?'Ce train est arrivé.':!running&&!early?'Ce train est hors de Suisse.':'Horaire prévu, pas de donnée en direct pour l’instant.');
  $('follow').hidden=!running;drawFollow();
  // Stops already served are folded, so the current one is at hand.
  const fold=earlier||over||pos<9?0:pos-3,rows=fold?['earlier']:[];for(let i=fold;i<calls.length;i+=3)rows.push(i);
  $('train').style.setProperty('--track',`var(--${groupOf(train.line)})`);
  fill($('stops'),rows,i=>i,i=>{
    if(i==='earlier')return {signature:String(fold),build:()=>button('earlier',make('span','','Voir les '+fold/3+' arrêts précédents'),()=>{earlier=true;update(false);})};
    const name=index.stations[calls[i]][0],at=i+1+(i===0),delay=Math.round((times[at]-calls[at])/60),past=over||i<pos,now=!over&&i===pos;
    const usual=index.stations[calls[i]][3],track=known?.platforms?.[name]||usual,changed=Boolean(track&&usual&&track!==usual);
    return {signature:[delay,past,now,track].join(),build:()=>{
      const label=make('span','',name);if(track&&!past)label.append(make('small',changed?'late':'',' voie '+track+(changed?', changée':'')));
      const row=button(past?'past':now?'now':'',[label,...(delay>0?[make('time','old',clock(calls[at]))]:[]),make('time',delay>0?'late':'',clock(times[at]))],
        ()=>byName.has(name)?open({name:'station',station:name}):toast(name+' est hors de Suisse.'));
      row.setAttribute('aria-label',name+(track&&!past?', voie '+track+(changed?', changée':''):'')+(delay>0?', prévu '+clock(calls[at])+', attendu ':', ')+clock(times[at]));
      if(now)row.setAttribute('aria-current','step');
      return row;
    }};
  });
}
// After a cancellation or a long delay: how to get there anyway.
function drawOthers(now,train,from,needed){
  const block=$('others-block'),to=train.destination,list=needed&&from!==to?alternatives(sessions,now,from,to,train.key,live.values):[];
  block.hidden=!list.length;
  if(list.length)text($('others-title'),'Autres trains de '+from+' à '+to);
  fill($('others'),list,d=>d.key,d=>departureRow(d,now));
}
function drawFollow(){
  text($('follow'),followed?'Arrêter le suivi':'Suivre le train');$('follow').setAttribute('aria-pressed',followed);
}
function drawStatus(){
  const count=trains.filter(t=>t.live).length,status=$('status');
  status.className='status'+(problem?' error':count?' live':'');
  text($('status-text'),problem||(!network?'Chargement de la carte…':!sessions.length?'Chargement des horaires…':count?'En direct':'Horaire prévu'));
  text($('status-share'),count&&!problem?count+' trains sur '+trains.length:'');
}
function update(recalculate=true){
  if(!network)return;
  const now=timeNow();
  for(const session of sessions)session.offset=offsetOf(now.day,session.day);
  if(recalculate){
    trains=calculate(sessions,now,border,live.values);
    map.setTrains(trains,now.seconds+(Date.now()%1000)/1000);
  }
  if(view.name==='train'){
    const train=trains.find(t=>t.key===view.key);
    if(train)map.selectTrain(train,pathOf(train));
  }
  drawStatus();
  if(view.name==='home')drawHome();
  else if(view.name==='search')drawResults();
  else if(view.name==='station')drawStation(now);
  else if(view.name==='train')drawTrain(now);
}
const pathOf=train=>sessions.find(s=>s.day===train.day)?.path;

// Live requests, most useful first ------------------------------------------------------------
let rotation=0,rotationTime=0,watched=[],watchedAt=0,hiddenAt=0;
function liveJobs(){
  const jobs=[];
  if(!sessions.length)return jobs;
  if(view.name==='train'){const train=findTrip(view.key);if(train?.number)jobs.push({id:'t'+train.key,train,every:45});}
  if(view.name==='station'){const place=byName.get(view.station);if(place?.number)jobs.push({id:'s'+place.number,station:place.number,every:50,past:12});}
  const close=map.camera().k>=levels.region*1.5;
  if(close)for(const place of map.placesInView(3))jobs.push({id:'s'+place.number,station:place.number,every:150});
  // The service allows about ten thousand requests a day: one every ten seconds goes round the country in five minutes.
  // The round continues, a little slower, behind a train or a station: a known delay is kept for eight minutes only.
  // The most useful boards come first and faster, so delays show soon after opening.
  if(Date.now()-watchedAt>5*60e3&&trains.length){watched=watchList(trains,timeNow().seconds);watchedAt=Date.now();}
  if(Date.now()-rotationTime>(rotation<30?2.5e3:close?12e3:10e3)){rotationTime=Date.now();rotation++;for(const number of watched)jobs.push({id:'s'+number,station:number,every:280});}
  return jobs;
}

// After a long pause the known delays are too old: the first round is quick again.
document.addEventListener('visibilitychange',()=>{if(document.hidden)hiddenAt=Date.now();else if(hiddenAt&&Date.now()-hiddenAt>5*60e3)rotation=0;});

// Data --------------------------------------------------------------------------------------
async function refreshSessions(now){
  const manifest=await loadManifest(),{editions}=manifest,targets=targetsFor(now,editions);
  const key=targets.map(t=>t.day+':'+t.buckets).join('/');
  if(key===loading)return false;
  if(key===sessionKey)return true;
  loading=key;
  try{
    const used=new Set(['network']),load=name=>{used.add(name);return loadFile(name);};
    const ready=await Promise.all(targets.map(async ({day,offset,year,buckets})=>{
      const [index,paths,...parts]=await Promise.all([load('index-'+year),load('paths-'+year),...buckets.map(b=>load('trips-'+year+'-'+b))]);
      createStations(index);
      index.path??=pathIndex(paths,network.rails);
      const trips=new Map(),today=index.services.map((_,service)=>runs(index.services,service,day));
      // A pause between two files keeps the page responsive while it opens.
      for(const part of parts){for(const trip of decodeTrips(part,service=>today[service]))trips.set(trip[0],trip);await new Promise(done=>setTimeout(done));}
      return {day,offset,index,trips:[...trips.values()],path:index.path};
    }));
    if(loading!==key)return false;
    const current=await loadManifest();
    if(published&&published!==current){
      // The site was published again: old numbers mean nothing in the new files.
      if(published.files.network!==current.files.network){location.reload();return false;}
      live.forget();lastTrain=null;
    }
    published=current;
    const first=!sessions.length;
    sessions=ready;sessionKey=key;keepOnly(used);
    places=rankStations(sessions,border);byName=new Map(places.map(p=>[p.name,p]));
    map.setPlaces(places);problem=targets.length?'':'Aucun horaire pour cette date';
    if(first){update();if(location.hash)fromHash();else show(view);}
    return true;
  }finally{if(loading===key)loading=null;}
}
let retries=0,retryAt=0;
async function tick(){
  if(document.hidden)return;
  try{if(Date.now()>=retryAt){if(await refreshSessions(timeNow())){retries=0;if(problem==='Horaires indisponibles, nouvel essai…')problem='';}}}
  catch{retryAt=Date.now()+Math.min(120e3,3e3*2**retries++);if(!sessions.length)problem='Horaires indisponibles, nouvel essai…';}
  update();
}
// Opening: the drawn country glides to its exact place on the live map, then the trains appear.
const wait=time=>new Promise(done=>setTimeout(done,time));
let opened=false;
async function openPage(ready){
  if(opened)return;
  opened=true;
  // The train always finishes its way under the name, counted from the moment the page appeared, however late that was.
  // A slow timetable never holds the map back.
  const appeared=performance.getEntriesByName('first-contentful-paint')[0]?.startTime??performance.now();
  await Promise.all([Promise.race([ready,wait(4500)]),wait(calm.matches?0:Math.max(0,appeared+4100-performance.now()))]);
  const intro=$('intro'),drawing=$('intro-map'),late=!opening();
  document.documentElement.classList.remove('opening');
  // What waited behind the opening: the number that counts up, and the focus of a shared link.
  if(view.name==='home'&&sessions.length)drawHome();
  else if(['station','train'].includes(view.name))$(view.name).querySelector('h2').focus({preventScroll:true});
  const target=late||calm.matches?null:map.country();
  map.reveal(late?0:target?760:200);
  if(late){intro.remove();return;}
  intro.classList.add('leaving');
  if(target){
    // The camera turns to face the map while it moves, from wherever it is.
    const width=drawing.offsetWidth,x=target.left+target.width/2-drawing.offsetLeft-width/2,y=target.top+target.width*drawing.offsetHeight/width/2-drawing.offsetTop-drawing.offsetHeight/2;
    for(const sheet of drawing.children)sheet.animate([{transform:getComputedStyle(sheet).transform},{transform:`translate(${x}px,${y}px) scale(${target.width/width})`}],{duration:980,easing:'cubic-bezier(.65,0,.2,1)',fill:'forwards'});
  }else intro.classList.add('plain');
  setTimeout(()=>intro.remove(),1350);
}
async function start(){
  if(typeof DecompressionStream==='undefined'){problem='Mettez à jour votre navigateur';drawStatus();openPage();return;}
  try{
    drawStatus();loadManifest().then(({editions})=>{
      // The timetable downloads while the map is being decoded.
      for(const {year,buckets} of targetsFor(timeNow(),editions))for(const name of ['index-'+year,'paths-'+year,...buckets.map(b=>'trips-'+year+'-'+b)])loadFile(name).catch(()=>{});
    }).catch(()=>{});
    network=decodeNetwork(await loadFile('network'));
  }catch{problem='Carte indisponible, nouvel essai…';drawStatus();openPage();setTimeout(start,5000);return;}
  problem='';border=createBorder(network.border);map.setNetwork(network);drawStatus();
  const first=tick();openPage(first);
  await first;setInterval(tick,3000);
}
for(const [target,type] of [[document,'visibilitychange'],[window,'pageshow'],[window,'online']])target.addEventListener(type,()=>{retryAt=0;if(network)tick();});

// Controls ----------------------------------------------------------------------------------
const filters=[['all','Tous'],...Object.entries(groupNames)];
$('filters').append(...filters.map(([id,name])=>{
  const chip=button('',[...(groupNames[id]?[make('i',id)]:[]),...(id==='long'?[make('span','',['Grandes',make('span','more',' lignes')])]:[name])],()=>{filter=id;map.setFilter(id);drawFilters();drawHome();});
  chip.dataset.filter=id;return chip;
}));
function drawFilters(){for(const chip of $('filters').querySelectorAll('button'))chip.setAttribute('aria-pressed',chip.dataset.filter===filter);placeThumbs();}
// The thumb of a segmented control lies under the chosen button.
for(const group of document.querySelectorAll('.segments'))group.prepend(make('span','thumb'));
function placeThumbs(){
  for(const group of document.querySelectorAll('.segments')){
    const chosen=group.querySelector('[aria-pressed=true]'),thumb=group.querySelector('.thumb');
    if(!chosen?.offsetWidth)continue;
    // The first placement, or one after a resize, does not travel.
    const still=thumb.width!==group.offsetWidth;thumb.width=group.offsetWidth;
    if(still)thumb.style.transition='none';
    thumb.style.width=chosen.offsetWidth+'px';thumb.style.transform=`translateX(${chosen.offsetLeft}px)`;
    if(still){thumb.offsetWidth;thumb.style.transition='';}
  }
}
addEventListener('resize',placeThumbs);
function drawOptions(){
  for(const b of document.querySelectorAll('[data-ground]'))b.setAttribute('aria-pressed',b.dataset.ground===ground);
  for(const b of document.querySelectorAll('[data-theme-choice]'))b.setAttribute('aria-pressed',b.dataset.themeChoice===window.railviewTheme.read());
  placeThumbs();
  text($('credits'),ground==='satellite'?'Images © swisstopo, voies OFT':'© swisstopo, voies OFT, horaires opentransportdata.swiss');
}
function applyColors(){
  const style=getComputedStyle(document.documentElement),get=name=>style.getPropertyValue('--'+name).trim();
  map.setColors({...Object.fromEntries(['outside','land','water','border','rail','dot','halo','casing','late','text','muted','long','regional','suburban'].map(n=>[n,get(n)])),
    bright:{long:'#ff9c82',regional:'#f5cf6a',suburban:'#8fcdf8'}});
}
// Tab passes through the field; a click or typing opens the search.
$('search').addEventListener('click',()=>{if(view.name!=='search')open({name:'search'});});
$('search').addEventListener('input',()=>{results=50;if(view.name!=='search')open({name:'search'});drawResults();$('scroller').scrollTop=0;});
$('search').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();$('results').querySelector('.rows button')?.click();$('search').blur();}});
$('leave-search').addEventListener('click',()=>{$('search').blur();back();});
$('more').addEventListener('click',()=>{results+=50;drawResults();});
for(const element of document.querySelectorAll('[data-back]'))element.addEventListener('click',back);
for(const element of document.querySelectorAll('[data-share]'))element.addEventListener('click',async()=>{
  const title=view.name==='station'?'Départs à '+view.station:$('train-line').textContent+' vers '+$('train-destination').textContent;
  try{
    if(navigator.share)await navigator.share({title,url:location.href});
    else{await navigator.clipboard.writeText(location.href);toast('Lien copié.');}
  }catch(error){if(error.name!=='AbortError')toast('Le lien n’a pas pu être partagé.');}
});
$('favourite').addEventListener('click',()=>{
  const name=view.station,on=!favourites.includes(name);
  favourites=on?[...favourites,name]:favourites.filter(n=>n!==name);store('favourites',favourites);update(false);
  toast(on?name+' est dans vos gares.':name+' est retirée de vos gares.');
  if(on&&!calm.matches)$('favourite').animate([{transform:'scale(1)'},{transform:'scale(1.3)'},{transform:'scale(1)'}],{duration:260,easing:'ease-out'});
});
$('follow').addEventListener('click',()=>map.setFollow(!followed));
$('open-options').addEventListener('click',()=>view.name==='options'?back():open({name:'options'}));
for(const b of document.querySelectorAll('[data-ground]'))b.addEventListener('click',()=>{ground=b.dataset.ground;store('ground',ground);map.setSatellite(ground==='satellite');drawOptions();});
for(const b of document.querySelectorAll('[data-theme-choice]'))b.addEventListener('click',()=>window.railviewTheme.choose(b.dataset.themeChoice));
addEventListener('themechange',()=>{applyColors();drawOptions();});
for(const [id,factor] of [['zoom-in',1.6],['zoom-out',1/1.6],['option-zoom-in',1.6],['option-zoom-out',1/1.6]])$(id).addEventListener('click',()=>map.zoomBy(factor));
$('summary-late').addEventListener('click',()=>{sheet.set('half');$('delayed-block').scrollIntoView({block:'nearest',behavior:calm.matches?'auto':'smooth'});});
$('recentre').addEventListener('click',()=>map.home());
$('locate').addEventListener('click',()=>{
  if(!navigator.geolocation){toast('Position indisponible. Cherchez votre gare.');return;}
  toast('Recherche de votre position…');
  navigator.geolocation.getCurrentPosition(({coords})=>{
    const x=coords.longitude*1e6,y=mercator(coords.latitude*1e6);
    if(!border||!inside(border,x,y)){toast('Vous êtes hors de Suisse.');return;}
    const nearest=places.reduce((best,p)=>{const d=Math.hypot(p.x-x,p.y-y);return d<best[0]?[d,p]:best;},[Infinity,null])[1];
    if(nearest){open({name:'station',station:nearest.name});toast('Gare la plus proche : '+nearest.name);}
    else map.showPosition(x,y);
  },error=>toast(error.code===1?'Position refusée. Cherchez votre gare.':'Position introuvable. Cherchez votre gare.'),{timeout:10000,maximumAge:60000});
});
addEventListener('keydown',event=>{
  if(event.key==='Escape'&&view.name!=='home'){event.preventDefault();backToField=view.name==='search';back();}
  else if(event.key==='/'&&!opening()&&!/input/i.test(document.activeElement.tagName)){event.preventDefault();$('search').focus();open({name:'search'});}
});

applyColors();drawOptions();drawFilters();if(ground==='satellite')map.setSatellite(true);
history.replaceState({name:'home',depth:0},'');
start();
