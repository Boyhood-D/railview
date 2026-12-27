import {$,button,fill,fromPlace,make,pill,store,stored,text} from './dom.js';
import {createBorder,inside,mercator} from './geo.js';
import {decodeNetwork,decodeTrips,keepOnly,loadFile,loadManifest} from './data.js';
import {pathIndex} from './paths.js';
import {alternatives,calculate,clock,countdown,createStations,departures,groupOf,keyOf,offsetOf,rankStations,runs,searchStations,searchTrains,targetsFor,timeNow,watchList} from './trains.js';
import {createLive} from './live.js';
import {crowdOf,unitsOf} from './formation.js';
import {drawCoaches} from './coaches.js';
import {describe} from './journeys.js';
import {createPages} from './pages.js';
import {createMap,levels} from './map.js';
import {createSheet} from './sheet.js';
import {companyOf,liveryOf,trainArt} from './art.js';
import {liveries} from './liveries.js';

// The only HTML the page can build is its own train drawings, chosen by name, and its only worker keeps it offline.
const drawing=window.trustedTypes?.createPolicy('railview',{createHTML:trainArt,createScriptURL:()=>'sw.js'})??{createHTML:trainArt,createScriptURL:()=>'sw.js'};
const calm=matchMedia('(prefers-reduced-motion: reduce)');
const opening=()=>document.documentElement.classList.contains('opening');
const groupNames={long:'Grandes lignes',regional:'Régional',suburban:'S-Bahn'};

let network,border,sessions=[],sessionKey=null,loading=null,published=null,trains=[],places=[],byName=new Map(),problem='';
let view={name:'home'},depth=0,filter='all',results=50,earlier=false,backToField=false,followed=false,lastTrain=null,ground=stored('ground','plan'),tab='home',editions=[];
// What an older version or another page left in the storage is checked before use.
if(!['plan','satellite'].includes(ground))ground='plan';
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
const settings=window.railviewSettings;
const pages=createPages({problem:()=>problem,rules:()=>({margin:settings.get('margin')*60,...(settings.get('changes')==='any'?{}:{changes:+settings.get('changes')})}),open,toast,departureRow,placeThumbs,refresh:()=>update(false),calm:()=>calm.matches,live:()=>live.values,sessions:()=>sessions,place:name=>byName.get(name),editions:()=>editions,
  loadSessions:(targets,used)=>loadSessions(targets,used),loadNumber,routeChanged(){history.replaceState(history.state,'',hashOf(view));update(false);live.now();}});

// A short message --------------------------------------------------------------------------------
let toastTimer=0;
function toast(message){
  text($('toast'),message);$('toast').classList.add('on');
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('on'),2600);
}

// Navigation: one thing at a time in the panel, and the browser's Back button works ----------
function hashOf(target){
  if(target.name==='station')return '#gare='+encodeURIComponent(target.station);
  if(target.name==='favourites')return '#favoris';
  if(target.name==='plan'||target.name==='journey'){
    const {from,to}=target.name==='plan'?pages.route():pages.journey(target.key)??{};
    return from&&to?'#trajet='+encodeURIComponent(from+'|'+to):'#trajet';
  }
  if(target.name==='train'){
    const train=target.train??findTrip(target.key);
    if(train)return '#train='+encodeURIComponent(train.key);
  }
  return location.pathname+location.search;
}
function open(target,{replace=false}={}){
  if(target.name==='train')target.train=findTrip(target.key);
  if(target.name==='train'&&!target.train)return;
  if(target.name==='journey'&&!pages.journey(target.key))return;
  if(target.name===view.name&&target.key===view.key&&target.station===view.station)return;
  const {name,key,station,at,pick}=target,row=document.activeElement?.closest('li');
  visits[depth]={scroll:$('scroller').scrollTop,list:row?.parentElement,row:row?.rowKey};
  if(replace)history.replaceState({name,key,station,at,pick,tab,depth},'',hashOf(target));
  else history.pushState({name,key,station,at,pick,tab,depth:++depth},'',hashOf(target));
  show(target);
}
function back(){if(depth>0)history.back();else{history.replaceState({name:'home',depth:0},'',hashOf({name:'home'}));show({name:'home'},-1);}}
addEventListener('popstate',event=>{
  const target=event.state??{name:'home',depth:0};
  depth=target.depth??0;tab=target.tab??tab;
  if(!event.state){fromHash();return;}
  show((target.name==='train'&&!findTrip(target.key))||(target.name==='journey'&&!pages.journey(target.key))?{name:tab==='plan'?'plan':'home'}:{...target},-1);
});
const tabs=['home','plan','favourites'],sections={home:'home',plan:'plan',favourites:'favourites',journey:'journey',search:'results',station:'station',train:'train',options:'options'};
function show(target,direction=1){
  const before=view;view=target;
  for(const [name,id] of Object.entries(sections))$(id).hidden=name!==target.name;
  if(tabs.includes(target.name))tab=target.name;
  for(const b of document.querySelectorAll('[data-tab]')){if(b.dataset.tab===tab)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');}
  if(target.name!=='favourites')pages.leave();
  $('finder').hidden=!['home','search'].includes(target.name);
  $('search').placeholder={from:'Gare de départ',to:'Gare d’arrivée'}[target.pick]??'Gare ou train';
  $('leave-search').hidden=target.name!=='search';
  if(target.name==='home'||(target.name==='search'&&before.name!=='home'&&direction>0))$('search').value='';
  if(tabs.includes(target.name)&&before.name!==target.name)$('toast').classList.remove('on');
  $('scroller').scrollTop=0;
  // The panel takes its place first: the map then aims at what stays visible.
  sheet.set({home:'peek',plan:'full',favourites:'full',journey:'half',search:'full',station:'half',train:'half',options:'half'}[target.name]);
  if(target.name==='train'){earlier=false;lastTrain=target.train??=findTrip(target.key);$('stops').rows?.clear();$('stops').replaceChildren();}
  placeThumbs();
  if(target.name!=='options'||before.name==='home'){
    map.showJourney(target.name==='journey'?pages.journey(target.key):null);
    if(target.name==='station')map.selectStation(byName.get(target.station)??null);
    else if(target.name!=='train')map.selectStation(null);
  }
  if(target.name==='train'){map.showJourney(null);drawPortrait(target.train);const train=trains.find(t=>t.key===target.key);if(train)map.selectTrain(train,pathOf(train));}
  update(false);
  if(before.name!==target.name||target.name==='train'||target.name==='station'){
    const section=$(sections[target.name]);
    section.animate(calm.matches?[{opacity:0},{opacity:1}]:[{opacity:0,transform:tabs.includes(target.name)&&tabs.includes(before.name)?'translateY(10px)':`translateX(${36*direction}px)`},{opacity:1,transform:'none'}],{duration:calm.matches?120:380,easing:'cubic-bezier(.32,.72,0,1)'});
    if(direction>0&&!calm.matches&&['station','train','journey'].includes(target.name))
      [...section.querySelectorAll('.rows>li,.stops>li,.legs>li')].slice(0,12).forEach((row,i)=>row.animate([{opacity:0,transform:'translateY(14px)'},{opacity:1,transform:'none'}],{duration:420,delay:60+i*28,easing:'cubic-bezier(.23,1,.32,1)',fill:'backwards'}));
    // At once, not in the next frame: a phone only opens its keyboard during the tap.
    if(backToField||(target.name==='search'&&target.pick)){backToField=false;$('search').focus({preventScroll:true});}
    else if(target.name==='plan'&&before.pick)$('plan-'+before.pick+'-button').focus({preventScroll:true});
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
    if(trip)return describe({day,offset,index},trip);
  }
  // Trains of a journey or of a favourite can run much later than the ones on the map.
  return pages.train(key)??null;
}
function fromHash(){
  const [kind,value='']=decodeURIComponentSafe(location.hash.slice(1)).split('=');
  // The address becomes a real step of the history, so Back returns to it.
  const enter=target=>{const {name,key,station}=target;history.replaceState({name,key,station,depth},'',hashOf(target));show(target);};
  if(kind==='gare'&&byName.has(value))enter({name:'station',station:value});
  else if(kind==='favoris')enter({name:'favourites'});
  else if(kind==='trajet'){
    const [from,to]=value.split('|').map(name=>byName.has(name)?name:'');
    if(from&&to&&from!==to)pages.setRoute(from,to);else if(value)toast('Une gare de ce trajet est introuvable.');
    enter({name:'plan'});
  }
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
  return {signature:'',build:()=>button('',[make('i','sign'),make('span','text',make('strong','',place.name))],()=>{
    // While a journey is prepared, a station fills one of its ends.
    if(view.pick){pages.choose(view.pick,place.name);$('search').blur();back();}
    else open({name:'station',station:place.name});
  })};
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
  const query=$('search').value.trim(),stations=query?searchStations(places,query):[...new Set([...pages.stations().map(name=>byName.get(name)).filter(Boolean),...map.placesInView(4),...(view.pick?places.slice(0,8):[])])].slice(0,view.pick?10:6),found=view.pick?[]:query?searchTrains(trains,query):searchTrains(map.trainsInView(),'');
  $('found-stations-block').hidden=!stations.length;fill($('found-stations'),stations,p=>p.name,stationRow);
  $('found-trains-block').hidden=!found.length;
  text($('found-trains-title'),query?'Trains':'Trains sur la carte');
  fill($('found-trains'),found.slice(0,results),t=>t.key,trainRow);
  $('more').hidden=found.length<=results;
  $('nothing').hidden=stations.length+found.length>0;
  $('here').hidden=!view.pick||Boolean(query);
  text($('nothing'),problem||(!sessions.length?'Chargement des horaires…':query&&view.pick?'Aucune gare pour « '+query+' ».':query?'Aucune gare et aucun train en circulation pour « '+query+' ». Essayez une ville ou une ligne, par exemple IC1.':'Aucun train sur cette partie de la carte.'));
}
function drawStation(now){
  const name=view.station;let list=departures(sessions,now,name,live.values);
  // At night the first trains of the morning are more useful than an empty list.
  if(list.length<4)list=departures(sessions,now,name,live.values,{limit:4,ahead:6*3600});
  text($('station-name'),name);
  pages.mark($('favourite'),pages.isStation(name),'cette gare');
  const known=list.filter(d=>d.live).length;
  text($('station-status'),known?'Retards en direct pour '+known+' départ'+(known>1?'s':'')+' sur '+list.length+'.':'Horaire prévu');
  fill($('departures'),list,d=>d.key,d=>departureRow(d,now,name));
  $('no-departures').hidden=list.length>0;
}
function departureRow(d,now,at){
    const late=Math.round((d.expected-d.time)/60),wait=countdown(d.expected-now.seconds),platform=d.platform?'Voie '+d.platform:'',cancelled=d.live?.cancelled,busy=d.live?.load===3?(platform?', ':'')+'forte affluence':'';
    return {signature:[late,wait,platform,Boolean(d.live),cancelled,busy].join(),build:()=>button(d.live?.cancelled?'cancelled':'',[pill(d.line),
      make('span','text',[make('strong','',d.destination),make('small',d.changed?'late':'',d.live?.cancelled?'Supprimé':platform+(d.changed?', changée':'')+busy)]),
      make('span','due',[...(late>0&&!cancelled?[make('time','old',clock(d.time)),make('time','late',clock(d.expected))]:[make('time','',clock(d.time))]),make('small',cancelled?'':late>0?'late':d.live?'good':'',cancelled?'':late>0?'+'+late+' min, '+wait:wait)])],()=>open({name:'train',key:d.key,at}))};
}
function drawPortrait(train){
  const stops=[];for(let i=0;i<train.calls.length;i+=3)stops.push(train.index.stations[train.calls[i]][0]);
  const livery=liveryOf(train.owner,train.line,stops.join('|')),company=companyOf(train.owner);
  $('train-art').innerHTML=drawing.createHTML(livery);
  text($('train-model'),(company?company+'. ':'')+'Train habituel : '+liveries[livery].name);
  if(!calm.matches)$('train-art').animate([{transform:'translateX(-105%)'},{transform:'none'}],{duration:950,easing:'cubic-bezier(.16,1,.3,1)'});
}
// Coaches and expected crowding, read once for the open train.
let formation=null;
function drawFormation(train,at){
  const {key,day,calls,index}=train,name=i=>index.stations[calls[i]][0];
  if(formation?.key!==key){
    const mine=formation={key},edition=editions.find(e=>day>=e.first&&day<=e.last),read=file=>published?.files[file]?loadFile(file).catch(()=>{setTimeout(()=>{if(formation===mine)formation=null;},8000);return null;}):null;
    $('formation').hidden=true;
    if(edition)Promise.all([read('formation-'+edition.year),read('occupancy-'+day)]).then(([plan,forecast])=>{
      const units=unitsOf(plan,train);
      Object.assign(mine,{units:units?.map(({from,to,...unit})=>({...unit,start:from,end:to,since:from?name(from):'',until:to<calls.length-3?name(to):''}))??null,crowds:crowdOf(forecast,train),year:plan?.year,planned:plan?.year===edition.year,ready:true});
      update(false);
    });
  }
  if(!formation.ready)return;
  const stop=Math.min(at,calls.length-6);
  // Only the coaches of this section: others can join or leave on the way.
  const {units}=formation;
  drawCoaches({...formation,units:units?.filter(({start,end})=>start<=stop&&end>stop)??null,later:units?.find(({start})=>start>stop)?.since??'',crowd:formation.crowds?.[stop/3]??null,from:name(stop),to:name(stop+3)},()=>update(false));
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
  $('keep-train').hidden=!train.number;pages.mark($('keep-train'),pages.savedAt(train,boarding(train)),'ce train');
  const time=early?times[2]:atPlatform&&pos+3<times.length?times[pos+2]:times[pos+1];
  const gone=Boolean(known?.cancelled);document.querySelector('.next').classList.toggle('cancelled',gone);$('leg').hidden=gone;$('stops').classList.toggle('cancelled',gone);
  text($('next-label'),gone?'Train supprimé':over?'Arrivé à':early?'Départ':atPlatform?'À quai':pos+3>=calls.length?'Terminus':'Prochain arrêt');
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
  // The crowding is the one of the section under way, or of the one that starts where the visitor gets on.
  let board=0;while(board<calls.length-3&&index.stations[calls[board]][0]!==view.at)board+=3;
  drawFormation(train,view.at&&board>=pos&&board<calls.length-3?board:atPlatform||early?pos:Math.max(0,pos-3));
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
// Where the visitor takes this train: the station it was opened from, else its first stop.
function boarding(train){
  for(let i=0;i<train.calls.length-3;i+=3)if(train.index.stations[train.calls[i]][0]===view.at)return view.at;
  return train.origin;
}
function drawOthers(now,train,from,needed){
  const block=$('others-block'),to=train.destination,list=needed&&from!==to?alternatives(sessions,now,from,to,train.key,live.values):[];
  block.hidden=!list.length;
  if(list.length)text($('others-title'),'Autres trains '+fromPlace(from)+' à '+to);
  fill($('others'),list,d=>d.key,d=>departureRow(d,now,from));
}
// The screen stays on while a train is followed, for those who chose it. The browser lets go when the page is hidden.
let awake=null;
async function keepAwake(){
  const wanted=followed&&settings.get('awake')==='on'&&!document.hidden;
  if(!wanted){awake?.release?.().catch(()=>{});awake=null;return;}
  if(awake)return;
  const mine=awake={};
  try{
    const lock=await navigator.wakeLock.request('screen');
    if(awake!==mine){lock.release().catch(()=>{});return;}
    awake=lock;lock.addEventListener('release',()=>{if(awake===lock)awake=null;});
  }catch{if(awake===mine)awake=null;}
}
document.addEventListener('visibilitychange',keepAwake);
function drawFollow(){
  keepAwake();
  text($('follow'),followed?'Arrêter le suivi':'Suivre le train');$('follow').setAttribute('aria-pressed',followed);
}
function drawStatus(){
  const count=trains.filter(t=>t.live).length,status=$('status'),offline=!navigator.onLine;
  status.className='status'+(problem?' error':count&&!offline?' live':'');
  text($('status-text'),problem||(!network?'Chargement de la carte…':!sessions.length?'Chargement des horaires…':offline?'Hors ligne':count?'En direct':'Horaire prévu'));
  text($('status-share'),problem?'':offline&&sessions.length?'horaire prévu':count?count+' trains sur '+trains.length:'');
}
function update(recalculate=true){
  if(!network){drawStatus();if(view.name==='plan')pages.drawPlan(timeNow());return;}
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
  else if(!editions.length&&!(problem&&view.name==='plan'))return;
  else if(view.name==='plan')pages.drawPlan(now);
  else if(view.name==='favourites')pages.drawFavourites(now);
  else if(view.name==='journey')pages.drawJourney(now,view.key);
}
const pathOf=train=>sessions.find(s=>s.day===train.day)?.path;

// Live requests, most useful first ------------------------------------------------------------
let rotation=0,rotationTime=0,watched=[],watchedAt=0,hiddenAt=0;
function liveJobs(){
  const jobs=[];
  if(!sessions.length)return jobs;
  if(view.name==='train'){const train=findTrip(view.key);if(train?.number)jobs.push({id:'t'+train.key,train,every:45});}
  if(view.name==='station'){const place=byName.get(view.station);if(place?.number)jobs.push({id:'s'+place.number,station:place.number,every:50,past:12});}
  jobs.push(...pages.jobs(view,timeNow()));
  const close=map.camera().k>=levels.region*1.5;
  if(close)for(const place of map.placesInView(3))jobs.push({id:'s'+place.number,station:place.number,every:150});
  // The service allows about ten thousand requests a day: one every ten seconds goes round the country in five minutes.
  // The round continues, a little slower, behind a train or a station: a known delay is kept for eight minutes only.
  // The most useful boards come first and faster, so delays show soon after opening.
  if(Date.now()-watchedAt>5*60e3&&trains.length){watched=watchList(trains,timeNow().seconds);watchedAt=Date.now();}
  if(Date.now()-rotationTime>(rotation<30?2.5e3:10e3+(close?2.5e3:0)+(['train','station'].includes(view.name)?2.5e3:0))){rotationTime=Date.now();rotation++;for(const number of watched)jobs.push({id:'s'+number,station:number,every:280});}
  return jobs;
}

// After a long pause the known delays are too old: the first round is quick again.
document.addEventListener('visibilitychange',()=>{if(document.hidden)hiddenAt=Date.now();else if(hiddenAt&&Date.now()-hiddenAt>5*60e3)rotation=0;});

// Data --------------------------------------------------------------------------------------
// The trips of some hours of some days. `used` receives the names of the files.
async function loadSessions(targets,used){
  const load=name=>{used.add(name);return loadFile(name);};
  return Promise.all(targets.map(async ({day,offset,year,buckets})=>{
    const [index,paths,...parts]=await Promise.all([load('index-'+year),load('paths-'+year),...buckets.map(b=>load('trips-'+year+'-'+b))]);
    createStations(index);
    index.path??=pathIndex(paths,network.rails);
    const trips=new Map(),today=index.services.map((_,service)=>runs(index.services,service,day));
    // A pause between two files keeps the page responsive while it opens.
    for(const part of parts){for(const trip of decodeTrips(part,service=>today[service]))trips.set(trip[0],trip);await new Promise(done=>setTimeout(done));}
    return {day,offset,index,trips:[...trips.values()],path:index.path};
  }));
}
// The trips that carry one train number, whatever their days.
async function loadNumber(year,bucket,number,line,used){
  const load=name=>{used.add(name);return loadFile(name);},[index,part]=await Promise.all([load('index-'+year),load('trips-'+year+'-'+bucket)]);
  createStations(index);
  return {index,rows:decodeTrips(part,(_,n)=>n===number).filter(trip=>trip[1]===line)};
}
async function refreshSessions(now){
  const manifest=await loadManifest(),targets=targetsFor(now,manifest.editions);editions=manifest.editions;
  const key=targets.map(t=>t.day+':'+t.buckets).join('/');
  if(key===loading)return false;
  if(key===sessionKey)return true;
  loading=key;
  try{
    const used=new Set(['network']),ready=await loadSessions(targets,used);
    if(loading!==key)return false;
    const current=await loadManifest();
    if(published&&published!==current){
      // The site was published again: old numbers mean nothing in the new files.
      if(published.files.network!==current.files.network){location.reload();return false;}
      live.forget();pages.forget();lastTrain=null;
    }
    published=current;
    const first=!sessions.length;
    sessions=ready;sessionKey=key;keepOnly([...used,...pages.files()]);
    places=rankStations(sessions,border);byName=new Map(places.map(p=>[p.name,p]));
    map.setPlaces(places);problem=targets.length?'':'Aucun horaire pour cette date';
    if(first){update();if(location.hash)fromHash();else if(view.name==='home'&&settings.get('start')!=='home')open({name:settings.get('start')});else show(view);}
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
  if(opening()){
    const seen=await window.railviewSeen,appeared=seen??performance.getEntriesByName('first-contentful-paint')[0]?.startTime??performance.now();
    // With reduced motion the picture stands still, long enough to be read.
    await Promise.all([Promise.race([ready,wait(4500)]),wait(Math.max(0,appeared+(calm.matches?2400:4100)-performance.now()))]);
  }else await Promise.race([ready,wait(4500)]);
  const intro=$('intro'),drawing=$('intro-map'),late=!opening();
  document.documentElement.classList.remove('opening');
  // What waited behind the opening: the number that counts up, and the focus of a shared link.
  if(view.name==='home'&&sessions.length)drawHome();
  else if(['station','train'].includes(view.name))$(view.name).querySelector('h2').focus({preventScroll:true});
  const target=late||calm.matches?null:map.country();
  map.reveal(late?0:target?760:200);
  if(late){intro.remove();return;}
  if(calm.matches){
    intro.classList.add('fading');
    intro.animate([{opacity:1},{opacity:0}],{duration:400,easing:'ease-out',fill:'forwards'}).finished.finally(()=>intro.remove());
    return;
  }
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
  }catch{problem='Carte indisponible, nouvel essai…';update();openPage();setTimeout(start,5000);return;}
  problem='';border=createBorder(network.border);map.setNetwork(network);drawStatus();
  const first=tick();openPage(first);
  await first;setInterval(tick,3000);
  keepOffline();
}
// The whole site is copied to the device once the page is open, and again after each publication.
async function keepOffline(){
  if(!navigator.serviceWorker||!location.protocol.startsWith('http'))return;
  try{
    navigator.serviceWorker.addEventListener('message',({data})=>{if(data?.ready)text($('offline'),'Prêt à fonctionner sans connexion sur cet appareil. Les retards et les images satellite demandent du réseau.');});
    await navigator.serviceWorker.register(drawing.createScriptURL('sw.js'),{updateViaCache:'none'});
    (await navigator.serviceWorker.ready).active.postMessage('refresh');
  }catch{}
}
for(const [target,type] of [[document,'visibilitychange'],[window,'pageshow'],[window,'online'],[window,'offline']])target.addEventListener(type,()=>{retryAt=0;if(network)tick();});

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
  for(const group of document.querySelectorAll('[data-setting]'))for(const b of group.querySelectorAll('button'))b.setAttribute('aria-pressed',b.dataset.value===settings.get(group.dataset.setting));
  for(const b of document.querySelectorAll('[data-switch]'))b.setAttribute('aria-checked',settings.get(b.dataset.switch)==='on');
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
$('search').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();if(!$('search').value.trim())return;$('results').querySelector('.rows button')?.click();if(view.name!=='plan')$('search').blur();}});
$('leave-search').addEventListener('click',()=>{$('search').blur();back();});
$('more').addEventListener('click',()=>{results+=50;drawResults();});
for(const element of document.querySelectorAll('[data-back]'))element.addEventListener('click',back);
for(const element of document.querySelectorAll('[data-share]'))element.addEventListener('click',async()=>{
  const title=view.name==='station'?'Départs à '+view.station:view.name==='journey'?$('journey-title').textContent:$('train-line').textContent+' vers '+$('train-destination').textContent;
  try{
    if(navigator.share)await navigator.share({title,url:location.href});
    else{await navigator.clipboard.writeText(location.href);toast('Lien copié.');}
  }catch(error){if(error.name!=='AbortError')toast('Le lien n’a pas pu être partagé.');}
});
$('favourite').addEventListener('click',()=>{
  if(pages.toggleStation(view.station))pages.pop($('favourite'));update(false);
});
$('keep-train').addEventListener('click',()=>{const train=findTrip(view.key);if(train&&pages.toggleTrain(train,boarding(train)))pages.pop($('keep-train'));update(false);});
$('journey-keep').addEventListener('click',()=>{const journey=pages.journey(view.key);if(journey&&pages.toggleRoute(journey))pages.pop($('journey-keep'));update(false);});
// A second tap on the open tab returns to its first page, or lowers the panel over the map.
for(const b of document.querySelectorAll('[data-tab]'))b.addEventListener('click',()=>{if(view.name===b.dataset.tab){$('scroller').scrollTop=0;if(view.name==='home')sheet.set('peek');}else open({name:b.dataset.tab});});
$('follow').addEventListener('click',()=>map.setFollow(!followed));
$('open-options').addEventListener('click',()=>view.name==='options'?back():open({name:'options'}));
for(const b of document.querySelectorAll('[data-ground]'))b.addEventListener('click',()=>{ground=b.dataset.ground;store('ground',ground);map.setSatellite(ground==='satellite');drawOptions();});
for(const b of document.querySelectorAll('[data-theme-choice]'))b.addEventListener('click',()=>window.railviewTheme.choose(b.dataset.themeChoice));
for(const group of document.querySelectorAll('[data-setting]'))group.addEventListener('click',({target})=>{
  const value=target.closest('button')?.dataset.value;
  if(value){settings.set(group.dataset.setting,value);drawOptions();}
});
for(const b of document.querySelectorAll('[data-switch]'))b.addEventListener('click',()=>{settings.set(b.dataset.switch,settings.get(b.dataset.switch)==='on'?'off':'on');drawOptions();keepAwake();});
$('awake').hidden=!('wakeLock' in navigator);
// Erasing asks for a second tap. Only what belongs to this site goes: the address is shared with other pages.
let erasing=0;
// Another open tab still holds the old lists: it starts again too, so they do not come back.
addEventListener('storage',({key,newValue})=>{if(key==='railview-erased'&&newValue)location.reload();});
$('erase').addEventListener('click',()=>{
  if(!erasing){text($('erase'),'Confirmer l’effacement');erasing=setTimeout(()=>{erasing=0;text($('erase'),'Effacer mes données');},5000);return;}
  try{for(const key of Object.keys(localStorage))if(key.startsWith('railview-'))localStorage.removeItem(key);localStorage.setItem('railview-erased','1');localStorage.removeItem('railview-erased');}catch{}
  history.replaceState(null,'',location.pathname);location.reload();
});
addEventListener('themechange',()=>{applyColors();drawOptions();});
for(const [id,factor] of [['zoom-in',1.6],['zoom-out',1/1.6],['option-zoom-in',1.6],['option-zoom-out',1/1.6]])$(id).addEventListener('click',()=>map.zoomBy(factor));
$('summary-late').addEventListener('click',()=>{sheet.set('half');$('delayed-block').scrollIntoView({block:'nearest',behavior:calm.matches?'auto':'smooth'});});
$('recentre').addEventListener('click',()=>map.home());
function locate(found){
  if(!navigator.geolocation){toast('Position indisponible. Cherchez votre gare.');return;}
  toast('Recherche de votre position…');
  navigator.geolocation.getCurrentPosition(({coords})=>{
    const x=coords.longitude*1e6,y=mercator(coords.latitude*1e6);
    if(!border||!inside(border,x,y)){toast('Vous êtes hors de Suisse.');return;}
    const nearest=places.reduce((best,p)=>{const d=Math.hypot(p.x-x,p.y-y);return d<best[0]?[d,p]:best;},[Infinity,null])[1];
    if(nearest){found(nearest);toast('Gare la plus proche : '+nearest.name);}
    else map.showPosition(x,y);
  },error=>toast(error.code===1?'Position refusée. Cherchez votre gare.':'Position introuvable. Cherchez votre gare.'),{timeout:10000,maximumAge:60000});
}
$('locate').addEventListener('click',()=>locate(nearest=>open({name:'station',station:nearest.name})));
$('here').addEventListener('click',()=>locate(nearest=>{if(view.pick){pages.choose(view.pick,nearest.name);back();}}));
addEventListener('keydown',event=>{
  if(event.key==='Escape'&&view.name!=='home'){event.preventDefault();backToField=view.name==='search'&&!view.pick;back();}
  else if(event.key==='/'&&!opening()&&!/input/i.test(document.activeElement.tagName)){event.preventDefault();$('search').focus();open({name:'search'});}
});

applyColors();drawOptions();drawFilters();if(ground==='satellite')map.setSatellite(true);
history.replaceState({name:'home',depth:0},'');
start();
