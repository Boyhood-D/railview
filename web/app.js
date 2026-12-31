import {$,button,enter,fill,heading,make,pill,publicLink,store,stored,text} from './dom.js';
import {createBorder,inside,mercator} from './geo.js';
import {decodeTrips,keepOnly,loadFile,loadManifest,renewManifest} from './data.js';
import {pathIndex} from './paths.js';
import {alternatives,arrivals,calculate,clock,countdown,createStations,departures,displayedDelay,greeting,groupOf,keyOf,offsetOf,rankStations,runs,searchRoute,searchStations,searchTrains,suggestStations,servicesOn,targetsFor,timeNow,towards,validDay,watchList} from './trains.js';
import {createLive} from './live.js';
import {crowdOf,unitsOf} from './formation.js';
import {createSectors,todayUnits} from './sectors.js';
import {drawCoaches,loads} from './coaches.js';
import {journeyLimits,language,locale,many,say,setLanguage} from './lang.js';
import {createAlerts,tell} from './alerts.js';
import {LASTS,createNation,matchNation} from './nation.js';
import {describe,platformChange} from './journeys.js';
import {approach,compose,readArrival,sectorsOf} from './waiting.js';
import {arrivalText,clockTick,createPages,dateOf,homeClock,homeStations,shortDay} from './pages.js';
import {createMap} from './map.js';
import {levels} from './ground.js';
import {strain} from './strain.js';
import {answerTouch,calm,count,curves,dropPage,glide,keepPage,leavePage,measureName,popIn,pour,reflow,sayName,settle,slideThumb,vanish,motionTimes,swipeToast,value} from './motion.js';
import {answerMouse} from './pointer.js';
import {createSheet} from './sheet.js';
import {companyOf,liveryOf,trainArt} from './art.js';
import {liveries} from './liveries.js';

// The only HTML the page can build is its own train drawings, chosen by name, and its only worker keeps it offline.
const drawing=window.trustedTypes?.createPolicy('railview',{createHTML:trainArt,createScriptURL:()=>'sw.js'})??{createHTML:trainArt,createScriptURL:()=>'sw.js'};
const opening=()=>document.documentElement.classList.contains('opening');

let network,border,sessions=[],sessionKey=null,loading=null,published=null,trains=[],places=[],byName=new Map(),problem='';
let view={name:'home'},depth=0,filter=stored('filter','all'),onlyLine='',results=50,earlier=false,backToField=false,followed=false,lastTrain=null,ground=stored('ground','plan'),tab='home',editions=[];
// What an older version or another page left in the storage is checked before use.
if(!['plan','satellite'].includes(ground))ground='plan';
if(!['all','long','regional','suburban'].includes(filter))filter='all';
const onMap=train=>onlyLine?train.line===onlyLine:filter==='all'||train.group===filter;
// The button of the last tap: a phone does not give it the focus.
let tapped=null;
document.addEventListener('click',({target})=>{tapped=target.closest?.('button');setTimeout(()=>{tapped=null;});},true);
// On a wide screen a train or a journey opens beside the list it comes from, which stays in the first panel.
const wide=matchMedia('(min-width:1240px) and (min-height:560px)'),details=['train','journey'];
let left=null,closing=0;
const main=()=>left??view,shown=name=>[view,left].find(v=>v?.name===name),same=(a,b)=>a.name===b.name&&a.key===b.key&&a.station===b.station&&a.pick===b.pick;
// Where the reader was in each step of the history.
const visits=[];
// After a reload, the browser still knows the step the visitor was on.
// Back can cross several reloads and erasures in the same tab.
function currentGeneration(){
  try{return sessionStorage.getItem('railview-generation')??history.state?.generation;}catch{return history.state?.generation;}
}
let generation=currentGeneration();
const stale=state=>state&&state.generation!==generation;
const erased=history.state?.erased===true||!!stale(history.state);
if(erased)history.replaceState(null,'',location.pathname);
let kept=history.state?.name?history.state:null;

const map=createMap({
  onSelectTrain:key=>open({name:'train',key}),
  onSelectStation:name=>open({name:'station',station:name}),
  onMove:({moved,follow})=>{
    // The button that shows the whole country says so when it comes.
    const comes=moved&&$('recentre').hidden;
    $('recentre').hidden=!moved;followed=follow;drawFollow();
    if(comes&&view.name!=='journey'&&$('centre').hidden&&!opening())sayName($('recentre'));
  }
});
const sheet=createSheet({onChange:free=>{
  map.setFree(free);
  // The grip can change the stop without navigating to a new page.
  queueMicrotask(()=>{if(shown('home')&&$('home-extra').hidden!==(sheet.stop()==='peek'))drawExtra();});
}});
const live=createLive({sessions:()=>sessions,wanted:liveJobs,onChange:()=>refresh()});
const alerts=createAlerts({onChange:()=>refresh()});
const nation=createNation({onChange:()=>{lay();refresh();}});
function lay(){if(sessions.length&&nation.age()<LASTS)live.lay(matchNation(nation.data(),sessions),nation.data().time*1000,LASTS);}
// A row drawn again under a finger would lose the tap: news waits until the finger is up.
const pressing=new Set();
let waiting=false,postponed=0,later=0,releasing=0;
function refresh(){
  if(pressing.size||releasing){waiting=true;return;}
  // A zoom or a glide goes first, for a second and a half at most.
  if(map.busy()&&!(postponed&&performance.now()-postponed>1500)){postponed||=performance.now();clearTimeout(later);later=setTimeout(refresh,200);return;}
  clearTimeout(later);postponed=0;update();
}
addEventListener('pointerdown',({button,pointerId})=>{if(!button)pressing.add(pointerId);},{capture:true,passive:true});
// A context menu can keep the end of the press for itself.
for(const type of ['pointerup','pointercancel','contextmenu'])addEventListener(type,({pointerId})=>{
  if(type==='contextmenu')pressing.clear();else pressing.delete(pointerId);
  // Keep the row intact until the click following pointerup.
  clearTimeout(releasing);
  releasing=setTimeout(()=>{releasing=0;if(!pressing.size&&waiting){waiting=false;refresh();}});
},{capture:true,passive:true});
// A mouse let go in another window never says so here.
addEventListener('blur',()=>{pressing.clear();if(waiting){waiting=false;refresh();}});
const settings=window.railviewSettings;
const pages=createPages({linkTo,settings,locate,rails:()=>network?.rails,problem:()=>problem,retry(){if(network){retryAt=0;tick();}else if(startTimer){clearTimeout(startTimer);start();}},rules:()=>({margin:settings.get('margin')*60,...(settings.get('changes')==='any'?{}:{changes:+settings.get('changes')})}),open,toast,departureRow,placeThumbs,refresh:()=>update(false),calm:()=>calm.matches,live:()=>live.values,alerts,drawAlerts,sessions:()=>sessions,longSessions,place:name=>byName.get(name),editions:()=>editions,
  loadSessions,loadNumber,shown,openRules(){
    open({name:'options-journeys'});
  },routeChanged(){history.replaceState(history.state,'',hashOf(view));update(false);live.now();}});

// A short message --------------------------------------------------------------------------------
// One that follows a removal offers to undo it. It waits longer, and as long as the mouse or the focus is on it.
let toastTimer=0,undoing=null,said=-Infinity;
const resetToast=swipeToast($('toast'),hideToast);
function hideToast(){resetToast();clearTimeout(toastTimer);$('toast').classList.remove('on');$('undo').inert=true;undoing=null;}
function toast(message,undo=null){
  const box=$('toast');
  resetToast();undoing=undo;said=performance.now();text($('toast-text'),message);
  $('undo').hidden=!undo;$('undo').inert=false;box.classList.toggle('offers',Boolean(undo));box.classList.add('on');
  clearTimeout(toastTimer);toastTimer=setTimeout(function rest(){if(undoing&&box.matches(':hover,:focus-within'))toastTimer=setTimeout(rest,1200);else hideToast();},undo?6000:2600);
}
$('undo').addEventListener('click',()=>{const back=undoing;if(!back)return;hideToast();back();});

// Navigation: one thing at a time in the panel, and the browser's Back button works ----------
function hashOf(target){
  if(target.name==='station')return '#gare='+encodeURIComponent(target.station);
  if(target.name==='favourites')return '#favoris';
  if(target.name==='meet')return '#arrivee='+encodeURIComponent(target.key);
  if(target.name==='plan'||target.name==='journey'){
    const {from,to,via}=target.name==='plan'?pages.route():pages.journey(target.key)??{},when=pages.whenOf(target.name==='plan'?null:target.key);
    return from&&to?'#trajet='+encodeURIComponent([from,to,...(when||via?[when]:[]),...(via?[via]:[])].join('|')):'#trajet';
  }
  if(target.name==='train'){
    const train=target.train??findTrip(target.key);
    if(train)return '#train='+encodeURIComponent(train.key);
  }
  return location.pathname+location.search;
}
// What was typed at each step, so the browser's own buttons find it again.
const typed=[];
const noteTyped=()=>{typed[depth]=main().name==='search'?$('search').value:undefined;};
// The station that Trajet took by itself: another one may take its place.
let started='';
function open(target,{replace=false}={}){
  if(target.name==='train')target.train=findTrip(target.key);
  if(target.name==='train'&&!target.train)return;
  if(['journey','meet'].includes(target.name)&&!pages.journey(target.key))return;
  if(same(target,view))return;
  // From a station, a journey starts there.
  if(target.name==='plan'&&!pages.route().to&&[started,''].includes(pages.route().from)){const near=shown('station')?.station??view.at;if(byName.has(near))pages.setRoute(started=near,'');}
  // From the list on the left, another train takes the place of the one on the right.
  const next=left&&details.includes(target.name)&&view.name===target.name&&tapped&&$('panel').contains(tapped);if(next)replace=true;
  if(details.includes(target.name)){
    // The list on the left stays; the same kind of page never opens on both sides.
    const {name,key,station,at,pick}=view,stay=target.name===view.name||view.name==='train',base=view.under??{name:tab,steps:1},list=base.name===target.name?{name:tab,steps:base.steps+1}:base;
    target.under=stay?{...list,steps:list.steps+Number(!replace)}:{name,key,station,at,pick,steps:1};
  }
  const {name,key,station,at,pick,under}=target,from=(tapped??document.activeElement)?.closest('button'),row=from?.closest('li');
  noteTyped();
  visits[depth]={name:view.name,trigger:inOptions(target)||inOptions(view)||from===$('empty-station')||from===$('journey-return')?from:null,scroll:$('scroller').scrollTop,stop:sheet.stop(),list:row?.parentElement,row:row?.rowKey,button:row?[...row.querySelectorAll('button')].indexOf(from):0};
  // Closing the last one gives the focus back to its own row.
  if(next&&visits[depth-1]){const {list,row:key,button:place}=visits[depth];Object.assign(visits[depth-1],{list,row:key,button:place});}
  if(replace)history.replaceState({generation,name,key,station,at,pick,under,tab,depth},'',hashOf(target));
  else history.pushState({generation,name,key,station,at,pick,under,tab,depth:++depth},'',hashOf(target));
  show(target);
}
// The first panel closes with what is open beside it.
const rowOf=visit=>{const buttons=visit?.list?.rows?.get(visit.row)?.querySelectorAll('button');return buttons?.[visit.button]??buttons?.[0];};
// One step at a time: on a slow device a second tap would come before the first step is made, and leave the site.
let going=0;
const step=count=>{if(performance.now()<going)return;going=performance.now()+1000;history.go(count);};
function leave({currentTarget}={}){
  const steps=left&&(!currentTarget||$('panel').contains(currentTarget))?left.steps+1:1;
  if(steps>1&&depth>=steps)step(-steps);else if(steps>1)open({name:tab});else back();
}
function back(){if(depth>0)step(-1);else{history.replaceState({generation,name:'home',depth:0},'',hashOf({name:'home'}));show({name:'home'},-1);}}
addEventListener('popstate',event=>{
  going=0;
  if(stale(event.state)){depth=0;tab='home';back();return;}
  const target=event.state??{name:'home',depth:0},from=depth;
  noteTyped();depth=target.depth??0;tab=target.tab??tab;
  if(!event.state){fromHash();return;}
  // After a reload, a journey that was only in memory gives way to its tab.
  const {under}=target;if(under?.name==='journey'&&!pages.journey(under.key))target.under={name:tab,steps:under.steps+1};
  show((target.name==='train'&&!findTrip(target.key))||(['journey','meet'].includes(target.name)&&!pages.journey(target.key))?{name:tab==='plan'?'plan':'home'}:{...target},depth>from?1:-1,typed[depth]);
  // The stations chosen since then belong in the address.
  if(view.name==='plan')history.replaceState(history.state,'',hashOf(view));
});
// The resting panel is a little higher when it also shows the daily journey.
const restOf=()=>pages.daily(timeNow())?296:222;
const tabs=['home','plan','favourites'],sections={home:'home',plan:'plan',favourites:'favourites',journey:'journey',search:'results',station:'station',train:'train',meet:'meet',options:'options'};
for(const button of document.querySelectorAll('[data-options]')){
  const name=button.dataset.options;sections[name]=name;
  button.addEventListener('click',()=>open({name}));
}
const inOptions=page=>page.name==='options'||page.name.startsWith('options-');
function show(target,direction=1,words=''){
  const withinOptions=inOptions(target)&&inOptions(view);
  const before=view,opened=tab,first=main(),split=Boolean(left);
  if(target.name==='station'&&target!==before&&byName.has(target.station)){
    const previous=stored('visited',[]);
    store('visited',[...new Set([target.station,...(Array.isArray(previous)?previous:[])])].filter(name=>byName.has(name)).slice(0,5));
  }
  view=target;left=wide.matches&&details.includes(target.name)?target.under??{name:tabs.includes(tab)?tab:'home',steps:1}:null;
  // A list that stays where it is keeps its place and is not drawn as new.
  const kept=same(first,main())&&(left||split),origin=!left&&!split&&direction>0&&['train','station','journey'].includes(target.name)?placeOf(tapped):null;
  const beside=$('detail'),leaving=split&&!left?$(sections[before.name]):null;
  // The page that leaves goes on moving while the new one comes.
  const turning=!kept&&!leaving&&!shown(first.name)&&sections[first.name]!==sections[main().name],gone=turning?$(sections[first.name]):null,from=tapped?.getBoundingClientRect();
  const interrupted=dropPage($(sections[target.name]));if(turning)keepPage(gone,$('scroller'));
  clearTimeout(closing);beside.classList.toggle('on',Boolean(left));
  const settle=()=>{for(const name of details){const place=left&&name===view.name?$('detail-scroller'):$('scroller'),section=$(name);if(section.parentElement!==place)place.append(section);}};
  if(leaving&&target.name!==before.name)closing=setTimeout(()=>{leaving.hidden=true;settle();},calm.matches?0:240);else settle();
  for(const [name,id] of Object.entries(sections)){
    const section=$(id),going=section===leaving&&name!==target.name;
    if(!going)section.hidden=!shown(name)&&!section.classList.contains('gone');
    // A page on its way out has lost its subject: its buttons no longer answer.
    section.inert=going||section.classList.contains('gone');
  }
  pages.tiles.visit(main(),first);
  if(!shown('train'))park();
  if(tabs.includes(main().name))tab=main().name;
  for(const b of document.querySelectorAll('[data-tab]')){if(b.dataset.tab===tab)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');}
  if(tab!==opened)glide(document.querySelector(`[data-tab=${tab}] svg`),{transform:'scale(.88)'},{duration:motionTimes.tab,easing:curves.out});
  $('open-options').setAttribute('aria-expanded',inOptions(target));
  const field=$('finder').hidden,typing=main().name==='search';
  if(!shown('favourites'))pages.leave();
  const finding=['home','search'].includes(main().name);
  if(!field&&!finding&&!calm.matches)vanish($('finder'),$('finder').getBoundingClientRect(),$('panel'));
  welcome(main().name==='home');
  syncClock();
  $('finder').hidden=!finding;
  $('search').placeholder=main().pick==='tile'?say('Choisir une gare'):main().pick==='from'?say('Gare de départ'):main().pick==='to'?say('Gare d’arrivée'):main().pick==='via'?say('Gare de passage'):main().pick==='home'?say('Gare de mon domicile'):main().pick==='work'?say('Gare de mon travail'):say('Une gare ou un train');
  $('search').setAttribute('aria-label',main().pick?$('search').placeholder:say('Chercher une gare, une ligne ou une destination'));
  const reveal=typing&&$('leave-search').hidden;
  $('leave-search').hidden=!typing;
  if(reveal){
    glide($('leave-search'),{opacity:0,transform:'scale(.8)'});
    glide(document.querySelector('.search'),{transform:'translateX(-52px)'});
  }
  if(field&&!$('finder').hidden)glide($('finder'),{opacity:0,transform:'translateY(-10px)'});
  if((main().name==='home'&&first.name!=='home')||(target.name==='search'&&(words||(first.name!=='home'&&direction>0))))$('search').value=words;
  // The phone's keyboard leaves with the search.
  if(first.name==='search'&&main().name!=='search'&&document.activeElement===$('search'))$('search').blur();
  // A message written on the way to this page is for this page.
  if(tabs.includes(target.name)&&before.name!==target.name&&performance.now()-said>400)hideToast();
  if(!kept)$('scroller').scrollTop=0;
  $('detail-scroller').scrollTop=0;
  // The panel takes its place first: the map then aims at what stays visible.
  const height=direction<0&&visits[depth]?.name===target.name?visits[depth].stop:null;
  sheet.set(height&&height!=='side'?height:{home:'peek',plan:'full',favourites:'full',journey:'half',search:'full',station:'half',train:'half',meet:'half'}[target.name]??'full',{room:0,height:{train:208,meet:208,home:restOf()}[target.name]??176});
  if(target.name==='train'){earlier=false;lastTrain=target.train??=findTrip(target.key);$('stops').rows?.clear();$('stops').replaceChildren();}
  placeThumbs();
  if(!inOptions(target)||before.name==='home'){
    map.showJourney(target.name==='journey'?pages.journey(target.key):null);
    // A page laid out again, when the window crosses the width of two panels, leaves the map where the visitor put it.
    if(target.name==='station'){if(target!==before)map.selectStation(byName.get(target.station)??null);}
    else if(target.name!=='train')map.selectStation(null);
  }
  if(target.name==='train'){map.showJourney(null);drawPortrait(target.train);const train=trains.find(t=>t.key===target.key);if(train)map.selectTrain(train,pathOf(train),true);else if(target!==before)map.selectStation(stationOf(target.train));}
  if(target.name!=='train')drawFollow();
  if($('waiting').open)$('waiting').close();if($('choose').open)$('choose').close();
  if(inOptions(target))drawOptions();
  arriving=true;update(false);arriving=false;
  if(!left&&sheet.stop()==='half'){
    if(target.name==='train')sheet.reveal($('train-tools'));
    if(target.name==='journey')sheet.reveal($('journey-arrival'));
    if(target.name==='station')sheet.reveal($('departures').children[1]);
  }
  if(target.name==='train'&&before!==target&&!interrupted)glide($('train-art'),{transform:'translateX(-60px)'},{duration:motionTimes.train,easing:curves.out});
  if(left&&!split&&!calm.matches){
    // The second panel comes out of the row that was touched, and returns there when it closes.
    const {top,height}=beside.getBoundingClientRect();
    beside.style.transformOrigin=`-28px ${from?Math.max(0,Math.min(height,from.top+from.height/2-top)):height/3}px`;
    glide(beside,{transform:'scale(.8)',opacity:0},{duration:motionTimes.page});
  }
  if(left||!kept?before.name!==target.name||target.name==='train'||target.name==='station':false){
    const section=$(sections[target.name]);
    // Between tabs, the pages move the way the tabs lie; deeper goes to the left, back to the right.
    const side=tabs.includes(target.name)&&tabs.includes(before.name)?Math.sign(tabs.indexOf(target.name)-tabs.indexOf(before.name)):direction;
    if(!left||split){
      const offset=origin?origin.top+$('panel').getBoundingClientRect().top-section.getBoundingClientRect().top:0;
      glide(section,interrupted??{opacity:0,transform:origin?`translateY(${offset}px) scale(.97)`:`translateX(${8*side}px)`},{duration:origin||withinOptions?motionTimes.page:motionTimes.tab,easing:origin?curves.move:curves.out});
    }
    if(direction>0&&['search','station','train','journey'].includes(target.name))enter(section.querySelectorAll('.rows>li,.stops>li,.legs>li'));
    // At once, not in the next frame: a phone only opens its keyboard during the tap.
    const returnToSearch=backToField&&target.name==='home';backToField=false;
    if(returnToSearch||(target.name==='search'&&(target.pick||before.name==='favourites'))){$('search').focus({preventScroll:true});}
    else if(target.name==='plan'&&before.pick&&pages.tiles.active()){
      if(before.pick==='tile')$('tile-stations').querySelectorAll('.tile-slot > button:first-child,.tile-add')[before.at]?.focus();
      else $('tile-other').focus({preventScroll:true});
    }
    else if(target.name==='plan'&&['from','to','via'].includes(before.pick)){
      const field=before.pick==='via'?($('plan-via-button').hidden?'plan-step':'plan-via-button'):'plan-'+before.pick+'-button';
      ($('plan-edit').hidden?$(field):$('plan-edit')).focus({preventScroll:true});
    }
    else{
      const last=direction<0?visits[depth]:null,row=rowOf(last)??(last?.trigger?.hidden?null:last?.trigger);
      if(last&&!kept&&['side','full'].includes(sheet.stop()))$('scroller').scrollTop=last.scroll;
      // The focus moves once the panel has started, so opening stays fluid.
      requestAnimationFrame(()=>{if(view===target)(row??(['home','search'].includes(target.name)?null:section.querySelector('h2')))?.focus({preventScroll:true});});
    }
    if(turning){
      const row=direction<0&&['station','train','journey'].includes(before.name)?rowOf(visits[depth])?.closest('li'):null,box=row?.getBoundingClientRect(),list=$('scroller').getBoundingClientRect();
      leavePage({x:origin?0:-8*side,duration:withinOptions?motionTimes.page:motionTimes.tab,...(box&&box.top>=list.top-8&&box.bottom<=list.bottom?{row}:{})});
    }
  }else if(split&&!left){
    // The page on the right has closed: the focus returns to the row that opened it.
    const last=visits[depth];
    requestAnimationFrame(()=>{if(view===target)rowOf(last)?.focus({preventScroll:true});});
  }
  live.now();
}
function placeOf(row){
  if(!row?.closest('li'))return null;
  return {top:row.getBoundingClientRect().top-$('panel').getBoundingClientRect().top};
}
function findTrip(key){
  const running=trains.find(t=>t.key===key);
  if(running)return running;
  if(lastTrain?.key===key)return lastTrain;
  for(const {day,offset,index,trips} of [...sessions,...[...longer.values()].flatMap(entry=>entry.sessions??[])])if(key?.startsWith(day+'_')){
    const trip=trips.find(t=>keyOf(day,t)===key);
    if(trip)return describe({day,offset,index},trip);
  }
  // Trains of a journey or of a favourite can run much later than the ones on the map.
  return pages.train(key)??null;
}
// A shared train can leave much later than the ones on the map: its file is read for it. Resolves to what went wrong.
async function recall(key,past=false){
  const [,day,number,time]=key.match(/^(\d{4}-\d\d-\d\d)_(\d+)_(\d+)_/)??[],now=timeNow(),edition=day&&editions.find(e=>day>=e.first&&day<=e.last),bucket=Math.floor(time/21600);
  if(!day||!validDay(day)||edition&&!edition.buckets[bucket])return say('Ce train est introuvable.');
  const offset=offsetOf(now.day,day);
  if(!edition||offset>2*86400)return offset>0?say('Ce train ne circule plus.'):say('Ce train est introuvable.');
  try{
    const {index,rows}=await loadNumber(edition.year,bucket,+number,null,new Set()),trip=rows.find(t=>keyOf(day,t)===key&&runs(index.services,t[3],day));
    if(!trip)return say('Ce train est introuvable.');
    if(!past&&trip[4].at(-2)<now.seconds+offset)return say('Ce train ne circule plus.');
    pages.keepTrain(describe({day,offset,index},trip));return '';
  }catch{return say('Horaire indisponible. Réessayez avec une connexion.');}
}
function fromHash(){
  const [kind,value='']=decodeURIComponentSafe(location.hash.length<=8192?location.hash.slice(1):'').split('=');
  // The address becomes a real step of the history, so Back returns to it.
  const land=target=>{
    if(kept?.name===target.name){const {at,under}=kept;Object.assign(target,{at,under:under?.name==='journey'?{name:tab,steps:under.steps+1}:under});}
    kept=null;
    const {name,key,station,at:from,under}=target;history.replaceState({generation,name,key,station,at:from,under,tab,depth},'',hashOf(target));show(target);
  };
  if(kind==='options')land({name:'options'});
  else if(kind==='gare'&&byName.has(value))land({name:'station',station:value});
  else if(kind==='favoris')land({name:'favourites'});
  else if(kind==='trajet'){
    const [start,end,when,step]=value.split('|'),[from,to,via]=[start,end,step].map(name=>byName.has(name)?name:'');
    if(from&&to&&from!==to){pages.setRoute(from,to,via);pages.setWhen(when);}else if(value)toast(say('Une gare de ce trajet est introuvable.'));
    land({name:'plan'});
  }
  else if(kind==='train'){
    if(findTrip(value)){land({name:'train',key:value});return;}
    const address=location.hash;show({name:'home'});
    recall(value).then(problem=>{
      // The visitor may have gone elsewhere in the meantime.
      if(location.hash!==address||view.name!=='home')return;
      if(!problem){land({name:'train',key:value});return;}
      history.replaceState({generation,name:'home',depth:0},'',hashOf({name:'home'}));toast(problem);
    });
  }else if(kind==='arrivee'){
    const address=location.hash,legs=readArrival(value);show({name:'home'});
    // Trains that have already arrived still belong to a journey under way.
    Promise.all((legs??[]).map(({key})=>findTrip(key)?'':recall(key,legs.length>1||Boolean(legs[0].after)))).then(problems=>{
      if(location.hash!==address||view.name!=='home')return;
      const journey=legs&&!problems.some(Boolean)?compose(legs,legs.map(({key})=>findTrip(key)),timeNow().day):null;
      if(journey){pages.keepJourney(journey);land({name:'meet',key:journey.id});return;}
      history.replaceState({generation,name:'home',depth:0},'',hashOf({name:'home'}));toast(problems.find(Boolean)||say('Cette arrivée est introuvable.'));
    });
  }else if(kind==='gare'){toast(say('Cette gare est introuvable.'));history.replaceState({generation,name:'home',depth:0},'',hashOf({name:'home'}));show({name:'home'});}
  else show({name:'home'});
}
function decodeURIComponentSafe(value){try{return decodeURIComponent(value);}catch{return '';}}

// Panel contents ----------------------------------------------------------------------------
function trainRow(train){
  const {late}=train;
  return {signature:[train.next,train.atPlatform,late,Boolean(train.live)].join(),build:()=>button('',[pill(train.line),
    make('span','text',[make('strong','',train.destination),make('small','',train.atPlatform?say('À quai à {0}',train.next):say('Prochain arrêt {0}',train.next))]),
    make('span','delay '+(late>0?'late':'good'),late>0?'+'+say('{0} min',late):train.live?say('à l’heure'):'')],()=>open({name:'train',key:train.key}))};
}
// The start is chosen: when the end is still missing, its search follows at once.
function picked(name){
  const {pick}=main();
  if(pick==='tile'){pages.tiles.replace(main().at,name);$('search').blur();leave();return;}
  if(pages.tiles.picked(name)){$('search').blur();leave();return;}
  pages.choose(pick,name);
  if(pick==='from'&&!pages.route().to){open({name:'search',pick:'to'},{replace:true});$('search').value='';$('search').focus({preventScroll:true});soften('results',drawResults);return;}
  $('search').blur();leave();
}
function stationRow(place){
  return {signature:'',build:()=>button('',[make('i','sign'),make('span','text',make('strong','',place.name))],()=>{
    // While a journey is prepared, a station fills one of its ends.
    if(place.route){pages.setRoute(...place.route);pages.setWhen();open({name:'plan'});}
    else if(main().pick)picked(place.name);
    else open({name:'station',station:place.name});
  })};
}
// The welcome folds away when the search takes its place, and leaves with the page otherwise.
let greets=true;
function welcome(on){
  if(on===greets)return;
  const element=$('greeting');
  if(!on&&!calm.matches)vanish(element,element.getBoundingClientRect(),$('panel'));
  greets=on;element.hidden=!on;
  if(on)glide(element,{opacity:0,transform:'translateY(-10px)'});
}
let expandedTraffic=false,enteredHome=false,temporaryBoard;
function drawExtra(){
  const extra=$('home-extra');
  extra.hidden=sheet.stop()==='peek';
  if(extra.hidden||document.hidden||!shown('home'))return;
  const {station,names}=homeStations(pages.stations(),stored('visited',[]),temporaryBoard??stored('board',''),byName);
  const now=timeNow(),take=(from,ahead)=>departures(from,now,station,live.values,{limit:Infinity,ahead}).filter(d=>!d.live?.cancelled).slice(0,4);
  let list=station?take(sessions):[];
  if(station&&sessions.length&&list.length<4)list=take(longSessions(now).sessions,21600);
  $('home-board').hidden=!list.length;
  if(list.length){
    text($('home-station'),station);
    $('home-station').setAttribute('aria-label',say('Ouvrir la gare de {0}',station));
    fill($('home-chips'),names,name=>name,name=>({signature:'',build:()=>button('',name,()=>{
      temporaryBoard=store('board',name)?undefined:name;drawExtra();
    })}));
    for(const row of $('home-chips').children)row.firstChild.setAttribute('aria-pressed',row.rowKey===station);
    fill($('home-departures'),list,d=>station+'|'+d.key,d=>departureRow(d,now,station));
  }
  pages.drawHomeRoutes();
  const active=alerts.current();
  if(active.length<=3)expandedTraffic=false;
  $('home-traffic').hidden=!active.length;
  $('home-more').hidden=active.length<=3;
  $('home-more').setAttribute('aria-expanded',expandedTraffic);
  text($('home-more'),expandedTraffic?say('Réduire'):say('Voir plus'));
  drawAlerts('home-alerts',active,expandedTraffic?active.length:3);
  if(!enteredHome){enteredHome=true;if(!calm.matches)glide(extra,{opacity:0},{duration:160});}
}
for(const id of ['home-station','home-all'])$(id).addEventListener('click',()=>{
  // A previous visit may have left the board on arrivals or filtered by destination.
  board.name='';
  open({name:'station',station:$('home-station').textContent});
});
$('home-more').addEventListener('click',()=>{expandedTraffic=!expandedTraffic;drawExtra();});
$('home-plan').addEventListener('click',()=>{pages.tiles.restore();open({name:'plan'});});
$('home-daily').addEventListener('click',()=>open({name:'options-commute'}));
let lateOpen=false,allLate=false,settledAt=Infinity;
let clockTimer,clockMinute;
function syncClock(){
  clearTimeout(clockTimer);
  const element=$('home-clock'),hidden=!tabs.includes(main().name);
  if(element.hidden!==hidden)element.hidden=hidden;
  if(!hidden&&!document.hidden)tickClock();
}
function tickClock(){
  const element=$('home-clock');
  const ms=Date.now(),{minute,second,delay}=clockTick(ms);
  clockTimer=setTimeout(tickClock,delay);
  // Use one instant for both hands, even after a delayed callback.
  if(minute!==clockMinute||element.lang!==language()){
    clockMinute=minute;
    drawClock(element,timeNow(new Date(ms)));
  }
  const node=$('home-second').firstChild;
  if(node.data!==second)node.data=second;
}
function drawClock(element,now){
  const {hour,date,datetime,label}=homeClock(now);
  element.lang=language();element.dateTime=datetime;element.setAttribute('aria-label',label);
  text($('home-hour'),hour);
  text($('home-date'),date);
  text($('greeting-text'),say(greeting(now.seconds/3600))+',');
}
function drawHome(){
  const visible=map.counts().visible,known=trains.filter(t=>t.live&&onMap(t)).length;
  $('filters').hidden=Boolean(onlyLine);$('all-lines').hidden=!onlyLine;text($('filters-title'),onlyLine?say('Seulement {0} sur la carte',onlyLine):say('Afficher sur la carte'));
  // The map and its trains come first: the daily journey is prepared once the page has settled.
  const date=new Date();pages.drawCommute({...timeNow(date),epoch:Math.floor(+date/1000)*1000},sessions.length>0&&!opening()&&performance.now()>settledAt);
  drawExtra();
  roll($('total'),sessions.length?visible:null);
  text($('summary-text'),!sessions.length?'':many('train en circulation','trains en circulation',visible)+(onlyLine?' ('+onlyLine+')':''));
  const delayed=trains.filter(t=>t.late>=3&&onMap(t)).sort((a,b)=>b.late-a.late);
  popIn($('summary-late'),delayed.length>0);count($('summary-late'),say('{0} en retard',delayed.length));
  if(!delayed.length)lateOpen=false;
  $('summary-late').setAttribute('aria-expanded',lateOpen);$('delayed-block').hidden=!lateOpen;map.showLate(lateOpen);
  fill($('delayed'),allLate?delayed:delayed.slice(0,5),t=>t.key,trainRow);
  $('delayed-all').hidden=delayed.length<6;text($('delayed-all'),allLate?say('Réduire'):say('Voir les {0} retards',delayed.length));
  text($('delayed-note'),known?many('Retards connus en direct pour {0} train sur {1}.','Retards connus en direct pour {0} trains sur {1}.',known,trains.filter(onMap).length):'');
}
// The first number counts up while the trains appear on the map.
let rolling=0,rolled=false,rollTo=0;
function roll(element,value){
  if(value&&opening()){text(element,String(value));return;}
  if(value===null||rolled||calm.matches||!value){cancelAnimationFrame(rolling);rolling=0;count(element,value===null?'':String(value));return;}
  rollTo=value;
  if(rolling)return;
  const start=performance.now(),step=time=>{
    const t=Math.min(1,Math.max(0,(time-start)/1100));text(element,String(Math.round(rollTo*(1-(1-t)**4))));
    rolling=t<1?requestAnimationFrame(step):0;rolled=t===1;
  };
  rolling=requestAnimationFrame(step);
}
// Two stations in one question are a journey.
function withRoute(query,stations){
  const route=main().pick||stations.length?null:searchRoute(places,query);
  return route?[{name:route.join(' → '),route}]:stations;
}
let suggested;
function drawResults(){
  const query=$('search').value.trim(),stations=query?withRoute(query,searchStations(places,query)):[...new Set([...pages.stations().map(name=>byName.get(name)).filter(Boolean),...map.placesInView(4),...(main().pick?places.slice(0,8):[])])].slice(0,main().pick?10:6),found=main().pick?[]:query?searchTrains(trains,query):searchTrains(map.trainsInView(),'');
  const word=query.replace(/\s/g,'').toUpperCase(),line=main().pick||!word?null:trains.find(t=>t.line.toUpperCase()===word)?.line;
  // Live train updates redraw the same search between keystrokes.
  const fallback=query&&!stations.length&&!found.length&&!line;
  if(!fallback)suggested=null;
  else if(suggested?.places!==places||suggested.query!==query)suggested={places,query,list:suggestStations(places,query)};
  const guesses=suggested?.list??[];
  stations.push(...guesses);
  $('found-stations-title').classList.toggle('suggestions',Boolean(guesses.length));
  text($('found-stations-title'),guesses.length?say('Vouliez-vous dire'):stations[0]?.route?say('Trajet'):say('Gares'));
  $('found-stations-block').hidden=!stations.length;fill($('found-stations'),stations,p=>p.name,stationRow);
  $('found-trains-block').hidden=!found.length;
  text($('found-trains-title'),query?say('Trains'):say('Trains sur la carte'));
  fill($('found-trains'),found.slice(0,results),t=>t.key,trainRow);
  $('more').hidden=found.length<=results;
  $('nothing').hidden=stations.length+found.length>0;
  // Announce the change once, without repeating the query after every letter.
  text($('search-status'),guesses.length?say('Vouliez-vous dire')+' '+guesses.map(p=>p.name).join(', '):query&&!$('nothing').hidden&&sessions.length&&!problem?say('Aucun résultat. Vérifiez l’orthographe.'):'');
  $('here').hidden=!main().pick||Boolean(query);
  // The name of a line, written in full, can also be the only one on the map.
  $('one-line').hidden=!line;$('one-line').line=line;if(line)text($('one-line'),say('Montrer seulement {0} sur la carte',line));
  text($('nothing'),say(problem)||(!sessions.length?say('Chargement des horaires…'):query&&main().pick?say('Aucune gare pour « {0} ».',query):query?say('Aucune gare et aucun train en circulation pour « {0} ». Essayez une ville ou une ligne, par exemple IC1.',query):say('Aucun train sur cette partie de la carte.')));
}
// The timetable of the next six hours. The map only keeps an hour and a half: the rest is read when a station needs it.
const longer=new Map();
function longSessions(now){
  const targets=targetsFor(now,editions,6*3600),key=targets.map(t=>t.day+':'+t.buckets).join('/');
  if(key===sessionKey)return {sessions,loading:false};
  let entry=longer.get(key);
  if(!entry||(entry.failed&&Date.now()-entry.failed>5000)){
    longer.clear();longer.set(key,entry={files:new Set()});
    const current=()=>longer.get(key)===entry;
    loadSessions(targets,entry.files,current).then(ready=>{entry.sessions=ready;},()=>{entry.failed=Date.now();}).finally(()=>{if(current())refresh();});
  }
  for(const session of entry.sessions??[])session.offset=offsetOf(now.day,session.day);
  return {sessions:entry.sessions??sessions,loading:!entry.sessions&&!entry.failed};
}
// Official disruptions of the open page, each one once. A long text opens with a tap.
function drawAlerts(id,found,most=3){
  alerts.need();
  const items=[...new Map(found.map(item=>[item.alert.title?.[1]||item.alert.id,item])).values()].slice(0,most);
  fill($(id),items.length?[...items,{time:alerts.time()}]:[],({alert,time})=>alert?.id??'time',({alert,line='',time})=>{
    if(!alert)return {signature:time,build:()=>make('p','alert-time',say('Informations officielles de {0}',clock(timeNow(new Date(time*1000)).seconds)))};
    return {signature:[line,language(),...alert.text].join(),build:()=>{
      const [first,rest]=tell(alert),head=[make('i','alert-sign','!'),make('span','',[...(line?[pill(line),' ']:[]),first])];
      if(!rest)return make('div','alert',head);
      const more=make('details','alert',make('summary','',head));more.append(make('p','',rest));return more;
    }};
  });
}
// The board of the open station: how many rows are shown, and where the visitor wants to go.
let board={name:'',size:40,toward:'',arrivals:false};
function drawStation(now){
  const name=shown('station').station;
  if(board.name!==name){board={name,size:40,toward:'',arrivals:false};$('toward').value='';}
  for(const b of document.querySelectorAll('[data-board]'))b.setAttribute('aria-pressed',(b.dataset.board==='arrivals')===board.arrivals);
  placeThumbs();
  if(board.arrivals){drawArrivals(now,name);return;}
  const every={limit:1000};let list=departures(sessions,now,name,live.values,every);const busy=list.length>12;
  // At night the first trains of the morning are more useful than an empty list.
  let loading=false;if(list.length<4){const more=longSessions(now);loading=more.loading;list=departures(more.sessions,now,name,live.values,{limit:board.toward?1000:4,ahead:6*3600});}
  // The first row is the train that really leaves next.
  list.sort((a,b)=>a.expected-b.expected||a.time-b.time);
  $('toward-field').hidden=!busy&&!board.toward;if(board.toward)list=towards(list,board.toward);
  heading($('station-name'),name);
  pages.mark($('favourite'),pages.isStation(name),'station');
  const known=list.filter(d=>d.live).length;
  text($('station-status'),known?many('Horaires actualisés pour {0} départ sur {1}.','Horaires actualisés pour {0} départs sur {1}.',known,list.length):say('Horaire prévu'));
  drawAlerts('station-alerts',alerts.station(byName.get(name)?.number).map(alert=>({alert})));
  fill($('departures'),list.slice(0,board.size),d=>d.key,d=>departureRow(d,now,name));
  $('more-departures').hidden=list.length<=board.size;
  $('no-departures').hidden=list.length>0;text($('no-departures'),board.toward&&!loading?say('Aucun train direct vers « {0} » prochainement. L’onglet Trajet trouve aussi les changements.',board.toward):loading?say('Chargement des horaires…'):say('Aucun départ prévu dans les prochaines heures.'));
}
// Who comes, and from where: for someone who waits at the station.
function drawArrivals(now,name){
  let list=arrivals(sessions,now,name,live.values,{limit:1000}),loading=false;
  if(list.length<4){const more=longSessions(now);loading=more.loading;list=arrivals(more.sessions,now,name,live.values,{limit:4,ahead:6*3600});}
  $('toward-field').hidden=true;heading($('station-name'),name);pages.mark($('favourite'),pages.isStation(name),'station');
  const known=list.filter(d=>d.live).length;
  text($('station-status'),known?many('Horaires actualisés pour {0} arrivée sur {1}.','Horaires actualisés pour {0} arrivées sur {1}.',known,list.length):say('Provenance et heure d’arrivée des trains.'));
  drawAlerts('station-alerts',alerts.station(byName.get(name)?.number).map(alert=>({alert})));
  fill($('departures'),list.slice(0,board.size),d=>'a'+d.key,d=>departureRow(d,now));
  $('more-departures').hidden=list.length<=board.size;
  $('no-departures').hidden=list.length>0;text($('no-departures'),loading?say('Chargement des horaires…'):say('Aucune arrivée prévue dans les prochaines heures.'));
}
function departureRow(d,now,at){
    const late=displayedDelay(d.time,d.expected),wait=countdown(d.expected-now.seconds),platform=!d.platform?'':d.changed?say('Voie\u00a0{0}, changée',d.platform):say('Voie\u00a0{0}',d.platform),cancelled=d.live?.cancelled,busy=d.live?.load===3?say('forte affluence'):'';
    return {signature:[late,wait,platform,Boolean(d.live),cancelled,busy,d.stop,d.arrival].join(),build:()=>Object.assign(button(groupOf(d.line)+'-kind'+(cancelled?' cancelled':''),[pill(d.line),
      make('span','text',[make('strong','',d.destination),make('small',d.changed||cancelled?'late':'',cancelled?say('Supprimé'):[...(platform?[make('span','track'+(d.changed?' late':''),platform)]:[]),[d.stop?say('{0} à {1}',d.stop,clock(d.arrival)):'',busy].filter(Boolean).join(', ')])]),
      make('span','due',[make('b',late>0?'':d.live?'good':'',cancelled?'':wait),make('small','',late>0&&!cancelled?[make('time','old',clock(d.time)),make('time','late',clock(d.expected))]:make('time','',clock(d.time)))])],()=>open({name:'train',key:d.key,at})),{page:d.key})};
}
function drawPortrait(train){
  changed=true;
  const stops=[];for(let i=0;i<train.calls.length;i+=3)stops.push(train.index.stations[train.calls[i]][0]);
  const livery=liveryOf(train.owner,train.line,stops.join('|')),company=companyOf(train.owner);
  $('train-art').innerHTML=drawing.createHTML(livery);
  text($('train-model'),(company?say(company)+'. ':'')+say('Train habituel : {0}',say(liveries[livery].name)));
}
// The ground runs under the train while it moves; it gathers speed and slows down like the train does.
let wheels,speed=0,pace=0,slowing=0,changed=false,arrived=0;
// Out of sight the ground rests: an animation that nobody sees still keeps the browser busy.
function park(){if(wheels){cancelAnimationFrame(slowing);slowing=speed=pace=0;wheels.playbackRate=0;}}
function ride(moving){
  if(calm.matches){cancelAnimationFrame(slowing);slowing=speed=0;wheels?.cancel();wheels=undefined;return;}
  pace=moving?1:0;
  // Another train has a speed of its own.
  if(changed)arrived=performance.now();
  // On a device that is late, it only runs for a moment.
  if(strain.high&&performance.now()-arrived>8000)pace=0;
  if(changed&&wheels){cancelAnimationFrame(slowing);slowing=0;speed=pace;wheels.playbackRate=speed;}
  changed=false;
  if(slowing||(speed===pace&&wheels))return;
  wheels??=$('ground').firstChild.animate([{transform:'translateX(0)'},{transform:'translateX(-48px)'}],
    // Small steps look the same and need half as many pictures.
    {duration:420,iterations:Infinity,easing:'steps(12)'});
  let last=performance.now();
  const step=time=>{
    speed+=Math.sign(pace-speed)*Math.min(Math.max(0,time-last)/800,Math.abs(pace-speed));last=time;wheels.playbackRate=speed;
    slowing=speed===pace?0:requestAnimationFrame(step);
  };
  step(last);
}
// Coaches and expected crowding, read once for the open train.
let formation=null;
const sectors=createSectors({onChange:()=>refresh()});
// `at` is the stop where the section under way begins, `halt` the platform to describe: this one, or the next when the train runs.
function drawFormation(train,at,halt,today,platform){
  const {key,day,calls,index}=train,name=i=>index.stations[calls[i]][0];
  if(formation?.key!==key){formation={key,due:true};$('formation').hidden=true;}
  // A file that did not come is asked for again; what is already shown stays meanwhile.
  if(formation.due){
    const mine=formation,edition=editions.find(e=>day>=e.first&&day<=e.last),read=file=>published?.files[file]?loadFile(file).catch(()=>{setTimeout(()=>{mine.due=true;},8000);return null;}):null;
    mine.due=false;
    if(edition)Promise.all([read('formation-'+edition.year),read('occupancy-'+day)]).then(([plan,forecast])=>{
      const units=unitsOf(plan,train);
      Object.assign(mine,{units:units?.map(({from,to,...unit})=>({...unit,start:from,end:to,since:from?name(from):'',until:to<calls.length-3?name(to):''}))??null,crowds:crowdOf(forecast,train),year:plan?.year,planned:plan?.year===edition.year,ready:true});
      update(false);
    });
  }
  if(!formation.ready)return;
  const stop=Math.min(at,calls.length-6);
  // Only the coaches of this section: others can join or leave on the way.
  const {units}=formation,here=index.stations[calls[halt]],planned=units?.filter(({start,end})=>start<=stop&&end>stop)??null,now=todayUnits(sectors.of(train,here[4],today),planned,platform);
  drawCoaches({...formation,units:now??planned,today:Boolean(now),place:here[0],later:now?'':units?.find(({start})=>start>stop)?.since??'',crowd:formation.crowds?.[stop/3]??null,from:name(stop),to:name(stop+3)},()=>update(false));
}
// Keep observations only while their train or journey is on screen.
let observations=new Map();
function checkPlatforms(now){
  const next=new Map();
  let changed=false;
  function observe(train,i){
    const known=live.values.get(train.key),{calls,index}=train,[name,,,usual]=index.stations[calls[i]];
    if(!usual||known?.cancelled||(known?.calls??calls)[i+2]<now.seconds+offsetOf(now.day,train.day))return;
    const key=train.key+'~'+i,old=observations.get(key),state=platformChange(old,known?.platforms?.[name]);
    if(state)next.set(key,state);
    if(state!==old&&state?.changed)changed=true;
  }
  const train=shown('train')&&findTrip(shown('train').key);
  if(train)for(let i=0;i<train.calls.length;i+=3)observe(train,i);
  const journey=shown('journey')&&pages.journey(shown('journey').key);
  if(journey)for(const leg of journey.trains){observe(leg.train,leg.start);observe(leg.train,leg.end);}
  observations=next;
  if(changed&&!document.hidden)ring('platformSound');
}
function drawTrain(now){
  const running=trains.find(t=>t.key===view.key),train=running??findTrip(view.key);
  if(!train)return;
  if(running)lastTrain=running;
  const known=live.values.get(train.key),times=known?.calls??train.calls,{calls,index}=train,seconds=now.seconds+offsetOf(now.day,train.day);
  let pos=0;while(pos+3<times.length&&times[pos+2]<=seconds)pos+=3;
  const early=seconds<times[2]&&pos===0,over=seconds>=times.at(-1),boardAt=boardOf(train),here=early?boardAt:pos,stop=index.stations[calls[here]],atPlatform=!early&&seconds>=times[pos+1];
  $('train').style.setProperty('--track',`var(--${groupOf(train.line)})`);$('train').style.setProperty('--deep',`var(--${groupOf(train.line)}-deep)`);
  ride(Boolean(running)&&!atPlatform&&!early&&!over&&!known?.cancelled);
  text($('train-line'),train.line);$('train-line').className='pill '+groupOf(train.line);
  heading($('train-destination'),train.destination);
  $('keep-train').hidden=!train.number;pages.mark($('keep-train'),pages.savedAt(train,boarding(train)),'train');
  const time=early?times[here+2]:atPlatform&&pos+3<times.length?times[pos+2]:times[pos+1];
  const gone=Boolean(known?.cancelled);document.querySelector('.next').classList.toggle('cancelled',gone);$('leg').hidden=gone;$('stops').classList.toggle('cancelled',gone);
  text($('next-label'),gone?say('Train supprimé'):over?say('Arrivé à'):early?say('Départ')+(time-seconds>43200?' '+shortDay(dateOf(train.day,time),now.day):''):atPlatform?say('À quai'):pos+3>=calls.length?say('Terminus'):say('Prochain arrêt'));
  text($('next-stop'),stop[0]);
  const platform=known?.platforms?.[stop[0]]||stop[3],moved=Boolean(platform&&stop[3]&&platform!==stop[3]);
  value($('next-platform'),gone||!platform?'':moved?say('Voie {0} → {1}',stop[3],platform):say('Voie\u00a0{0}',platform));$('next-platform').className='track'+(moved&&!gone?' late':'');
  // How far the train is on its way to the next stop.
  const share=over||early||atPlatform||!pos?Number(!early):Math.max(0,Math.min(1,(seconds-times[pos-1])/(times[pos+1]-times[pos-1]))),leg=$('leg'),mark=train.key+pos+atPlatform;
  leg.classList.toggle('gliding',leg.mark===mark);leg.mark=mark;leg.firstChild.style.transform=`translateX(${(share-1)*100}%)`;
  const planned=early||(atPlatform&&pos+3<times.length)?calls[here+2]:calls[pos+1],late=gone?0:displayedDelay(planned,time);
  turn($('next-wait'),gone?'':over?clock(times.at(-2)):countdown(time-seconds),train.key);$('next-wait').classList.toggle('word',!gone&&!over&&time-seconds<60);
  const told=gone||over?'':(late>0?clock(planned)+'|':'')+(atPlatform?say('Départ {0}',clock(time)):clock(time));
  $('next-time').classList.toggle('delayed',late>0);
  if($('next-time').told!==told){$('next-time').told=told;$('next-time').replaceChildren(...(gone||over?[]:[...(late>0?[make('s','',clock(planned))]:[]),(atPlatform?say('Départ {0}',clock(time)):clock(time))]));}
  count($('next-late'),'+'+say('{0} min',late),$('next-late').hidden||$('next-late').key!==train.key);$('next-late').key=train.key;$('next-late').hidden=!(late>0);
  drawOthers(now,train,stop[0],gone||(late>=10&&!over));
  // The crowding is the one of the section under way, or of the one that starts where the visitor gets on.
  const waits=index.stations[calls[boardAt]][0]===view.at&&boardAt>=pos,halt=waits?boardAt:pos,there=index.stations[calls[halt]];
  drawFormation(train,waits?boardAt:atPlatform||early?pos:Math.max(0,pos-3),halt,now.day,known?.platforms?.[there[0]]||there[3]);
  $('train-status').className='freshness '+(known?.cancelled||late>0?'late':known?.delay!=null?'good':'');
  text($('train-status'),known?.cancelled?say('En direct : ce train est supprimé.'):known?.delay!=null?(late>0?say('En direct : {0} min de retard',late):say('En direct : à l’heure'))+(known.load?', '+say('affluence {0} en 2e classe',loads(known.load)):'')+'.':
    over?say('Ce train est arrivé.'):!running&&!early?say('Ce train est hors de Suisse.'):say('Horaire prévu, pas de donnée en direct pour l’instant.'));
  drawAlerts('train-alerts',alerts.train(train).map(alert=>({alert})));
  $('follow').hidden=!running;drawFollow();
  $('train-tools').hidden=gone||over;
  // Stops already served are folded, so the current one is at hand.
  const fold=earlier||over||pos<9?0:pos-3,rows=fold?['earlier']:[];for(let i=fold;i<calls.length;i+=3)rows.push(i);
  fill($('stops'),rows,i=>i,i=>{
    if(i==='earlier')return {signature:String(fold),build:()=>button('earlier',make('span','',many('Voir l’arrêt précédent','Voir les {0} arrêts précédents',fold/3)),()=>{earlier=true;update(false);})};
    const name=index.stations[calls[i]][0],at=i+1+(i===0||i===boardAt&&i+3<calls.length),delay=displayedDelay(calls[at],times[at]),past=over||i<pos,now=!over&&i===pos;
    const usual=index.stations[calls[i]][3],track=known?.platforms?.[name]||usual,changed=Boolean(track&&usual&&track!==usual);
    return {signature:[delay,past,now,track].join(),build:()=>{
      const label=make('span','',name);if(track&&!past)label.append(make('small',changed?'late':'',' '+(changed?say('Voie {0} → {1}',usual,track):say('voie\u00a0{0}',track))));
      const row=button(past?'past':now?'now':'',[label,...(delay>0?[make('time','old',clock(calls[at]))]:[]),make('time',delay>0?'late':'',delay>0?[clock(times[at]),make('small','','+'+say('{0} min',delay))]:clock(times[at]))],
        ()=>byName.has(name)?open({name:'station',station:name}):toast(say('{0} est hors de Suisse.',name)));
      row.setAttribute('aria-label',name+(track&&!past?', '+(changed?say('Voie {0} → {1}',usual,track):say('voie\u00a0{0}',track)):'')+', '+(delay>0?say('prévu {0}, attendu {1}',clock(calls[at]),clock(times[at])):clock(times[at])));
      if(now)row.setAttribute('aria-current','step');
      return row;
    }};
  });
}
// A figure that changes under the eyes turns; the first one of a page does not.
function turn(element,value,key){const still=element.key!==key;element.key=key;count(element,value,still);}
// After a cancellation or a long delay: how to get there anyway.
// Where the visitor takes this train: the station it was opened from, else its first stop.
const boardOf=({calls,index})=>{for(let i=0;i<calls.length-3;i+=3)if(index.stations[calls[i]][0]===view.at)return i;return 0;};
// The Swiss station that stands for a train that is not on the map: where it will leave, else where it was last.
function stationOf(train){
  const {calls,index}=train,times=live.values.get(train.key)?.calls??calls,now=timeNow(),seconds=now.seconds+offsetOf(now.day,train.day),stops=[];
  for(let i=0;i<calls.length;i+=3)stops.push(byName.get(index.stations[calls[i]][0]));
  let at=0;while(at<stops.length-1&&times[3*at+2]<=seconds)at++;
  const early=!at&&seconds<times[2];if(early)at=boardOf(train)/3;
  const next=stops.slice(at),past=stops.slice(0,at+1).reverse();
  return (early?[...next,...past]:[...past,...next]).find(Boolean)??null;
}
function boarding(train){
  for(let i=0;i<train.calls.length-3;i+=3)if(train.index.stations[train.calls[i]][0]===view.at)return view.at;
  return train.origin;
}
function drawOthers(now,train,from,needed){
  const block=$('others-block'),to=train.destination,list=needed&&from!==to?alternatives(sessions,now,from,to,train.key,live.values):[];
  block.hidden=!list.length;
  if(list.length)text($('others-title'),say('Autres trains {de 0} à {1}',from,to));
  fill($('others'),list,d=>d.key,d=>departureRow(d,now,from));
}
// The same audio context serves both notices after a user gesture.
let guide=null,bell=null,watch=0;
function enableBell(){
  try{bell??=new AudioContext();bell.resume().catch(()=>{});}catch{bell=null;}
}
addEventListener('click',()=>{if(bell?.state!=='running'&&(settings.get('platformSound')==='on'||guide&&settings.get('chime')==='on'))enableBell();});
async function ring(setting='chime'){
  if(!bell||settings.get(setting)!=='on')return;
  // A phone can have silenced the page meanwhile.
  try{if(bell.state!=='running')await bell.resume();}catch{}
  if(bell?.state!=='running')return;
  // Three rising notes, like on a platform.
  [659,784,988].forEach((pitch,i)=>{
    const at=bell.currentTime+i*.22,note=bell.createOscillator(),volume=bell.createGain();
    note.frequency.value=pitch;volume.gain.setValueAtTime(0,at);volume.gain.linearRampToValueAtTime(.22,at+.02);volume.gain.exponentialRampToValueAtTime(.001,at+.7);
    note.connect(volume).connect(bell.destination);note.start(at);note.stop(at+.75);
  });
}
function releaseBell(){
  if(bell&&settings.get('platformSound')==='off'&&(!guide||settings.get('chime')==='off')){
    bell.close().catch(()=>{});bell=null;
  }
}
function syncWatch(){
  clearInterval(watch);
  if(guide&&document.hidden)watch=setInterval(drawGuide,15000);
}
function stopGuide(){guide=null;syncWatch();$('alight').classList.remove('on');$('alight').inert=true;releaseBell();keepAwake();}
function startGuide(journey){
  guide={journey,told:'',closed:'',problem:''};
  if(settings.get('chime')==='on')enableBell();
  // A hidden tab does no other work, but this one message still counts.
  syncWatch();
  keepAwake();
}
function drawGuide(){
  const page=shown('journey'),journey=page&&pages.journey(page.key);
  if(guide){
    const {step,over,problem}=pages.progress(guide.journey,timeNow()),box=$('alight'),off=step?.kind==='off'&&step.ready?step:null;
    if(over){stopGuide();}
    else{
      // A broken journey is told once each time; the place to get off now is announced all the same.
      if(!problem)guide.problem='';
      else if(guide.problem!==problem){guide.problem=problem;ring();toast(problem==='cancelled'?say('Un train de ce trajet est supprimé.'):say('Avec les retards actuels, un changement n’est plus possible.'));}
      // The delay has grown since the message: it comes again in time.
      if(step?.kind==='off'&&step.wait>settings.get('notice')*60+60&&guide.told===step.key)guide.told=guide.closed='';
      const on=Boolean(off)&&guide.closed!==off.key;
      if(on){
        text($('alight-at'),off.at);text($('alight-when'),(off.wait<60?say('maintenant'):say('dans {0}',countdown(off.wait)))+(off.platform?', '+say('voie\u00a0{0}',off.platform):''));
        text($('alight-next'),off.next?say('Puis {0} à {1}',off.next.line,clock(off.next.departure))+(off.next.at!==off.at?', '+off.next.at:'')+(off.next.platform?', '+say('voie\u00a0{0}',off.next.platform):''):problem==='cancelled'?say('Un train de ce trajet est supprimé.'):problem?say('Avec les retards actuels, un changement n’est plus possible.'):say('Vous êtes bientôt arrivé.'));
        if(guide.told!==off.key){
          guide.told=off.key;ring();
          // A screen open over the page would hide the message and its button.
          for(const id of ['waiting','choose'])if($(id).open)$(id).close();
          navigator.vibrate?.([200,120,200]);}
      }
      box.classList.toggle('on',on);box.inert=!on;
    }
  }
  if(!journey)return;
  const on=guide?.journey.id===journey.id,{over,problem}=pages.progress(journey,timeNow());
  $('guide-note').hidden=!on;
  if(on)text($('guide-note'),say('Préavis de {0} min. Gardez l’app ouverte.',settings.get('notice')));
  $('guide').hidden=!on&&(over||Boolean(problem));$('guide').setAttribute('aria-pressed',on);text($('guide'),on?say('Alerte activée · {0}',journey.to)+' · '+say('Ne plus me prévenir'):say('Me prévenir avant de descendre'));
}
$('guide').addEventListener('click',()=>{
  const journey=pages.journey(shown('journey').key),on=guide?.journey.id===journey?.id;if(guide)stopGuide();
  if(!on&&journey)startGuide(journey);drawGuide();
});
$('alight-close').addEventListener('click',()=>{if(guide)guide.closed=guide.told;$('alight').classList.remove('on');$('alight').inert=true;});
// Waiting for a train: one screen that is read from afar. The visitor says where, unless the page already knows.
let waitingFor=null;
const clockOf=(train,now)=>now.seconds+offsetOf(now.day,train.day);
function choose(title,train,wanted,then){
  const {calls,index}=train,times=live.values.get(train.key)?.calls??calls,list=[];
  for(let i=0;i<calls.length;i+=3)if(wanted(i,times))list.push(i);
  text($('choose-title'),title);$('choose-list').rows?.clear();$('choose-list').replaceChildren();
  fill($('choose-list'),list,i=>i,i=>({signature:'',build:()=>button('',[make('i','sign'),make('span','text',make('strong','',index.stations[calls[i]][0])),make('time','',clock(times[i+(i?1:2)]))],event=>{const row=event.currentTarget,box=boxOf(row);$('choose').close();then(i,box);})}));
  $('choose').showModal();
}
// The screen comes out of what was touched, and returns to the button of the page when it is still in sight.
const boxOf=element=>{const {left,top,right,bottom,width}=element.getBoundingClientRect();return width&&bottom>0&&top<innerHeight?{left,top,right,bottom}:null;};
const ended=closed=>{if(closed&&$('waiting').open)$('waiting').close();};
function waitFor(train,at,box){waitingFor={key:train.key,at};drawWaiting(timeNow());$('waiting').showModal();keepAwake();pour($('waiting'),$('wait-tint'),box).then(ended);}
function stopWaiting(){const box=boxOf($('wait-here'));pour($('waiting'),$('wait-tint'),box,true).then(ended);}
$('waiting').addEventListener('close',()=>{
  if($('waiting').open)return;
  settle($('waiting'),$('wait-tint'));waitingFor=null;keepAwake();
});
$('waiting').addEventListener('cancel',event=>{event.preventDefault();stopWaiting();});
$('wait-close').addEventListener('click',stopWaiting);$('choose-close').addEventListener('click',()=>$('choose').close());
$('choose').addEventListener('click',({target})=>{if(target===$('choose'))$('choose').close();});
$('wait-here').addEventListener('click',()=>{
  const train=findTrip(view.key);if(!train)return;
  const seconds=clockOf(train,timeNow()),ahead=(i,times)=>i<train.calls.length-3&&times[i+2]>seconds,at=boardOf(train),known=train.index.stations[train.calls[at]][0]===view.at;
  if(known&&ahead(at,live.values.get(train.key)?.calls??train.calls))waitFor(train,at,boxOf($('wait-here')));else choose(say('Où attendez-vous ?'),train,ahead,(at,box)=>waitFor(train,at,box));
});
const far=metres=>new Intl.NumberFormat(locale(),{maximumFractionDigits:metres<10000?1:0}).format(metres/1000)+'\u00a0km';
function drawWaiting(now){
  if(!waitingFor)return;
  const {key,at}=waitingFor,train=findTrip(key);if(!train){$('waiting').close();return;}
  const known=live.values.get(key),times=known?.calls??train.calls,{calls,index}=train,[name,,,usual,number]=index.stations[calls[at]],{state,metres,stops,part,near,wait}=approach(train,times,at,clockOf(train,now)),gone=Boolean(known?.cancelled);
  const box=$('waiting'),group=groupOf(train.line),platform=known?.platforms?.[name]||usual,moved=Boolean(platform&&usual&&platform!==usual),late=displayedDelay(calls[at+2],times[at+2]),here=state==='here',letters=sectorsOf(sectors.of(train,number,now.day),platform);
  box.style.setProperty('--deep',gone?'#a3240f':`var(--${group}-deep)`);
  text($('wait-line'),train.line);text($('wait-to'),train.destination);text($('wait-at'),name);
  text($('wait-label'),gone?'':state==='gone'?'':here?say('À quai, départ dans'):at?say('Arrive dans'):say('Départ dans'));
  count($('wait-time'),gone?say('Supprimé'):state==='gone'?say('Parti'):countdown(wait));$('wait-time').classList.toggle('word',gone||state==='gone'||wait<60||wait>=3600);
  value($('wait-platform'),gone||!platform?'':moved?say('Voie {0} → {1}',usual,platform):say('Voie\u00a0{0}',platform));$('wait-platform').classList.toggle('late',moved);
  text($('wait-sectors'),gone||!letters.length?'':letters.length>1?say('Secteurs {0} à {1}',...letters):say('Secteur {0}',letters[0]));
  $('wait-way').hidden=gone||state!=='far'||!at;
  if(state==='far'){
    $('wait-bar').style.transform=`scaleX(${part})`;
    text($('wait-far'),[metres?say('à {0}',far(metres)):'',stops?many('{0} arrêt avant vous','{0} arrêts avant vous',stops):metres?say('prochain arrêt : ici'):''].filter(Boolean).join(', '));
    text($('wait-near'),near[1]?say('En ce moment à {0}',near[0]):say('A quitté {0}',near[0]));
  }
  text($('wait-leave'),gone||state==='gone'?'':say('Départ {0}',clock(times[at+2]))+(late>0?' (+'+say('{0} min',late)+')':''));
  text($('wait-source'),known?.delay!=null?say('Position calculée, retard en direct'):say('Position calculée selon l’horaire'));
}

// Sharing an arrival: the address holds the trains and the two stations, nothing about the visitor.
// From the page kept as a file, the link leads to the site.
function linkTo(page){return publicLink(location.protocol.startsWith('http')?location.href:'https://boyhood-d.github.io/railview/',hashOf(page));}
function sharing(journey){
  return journey?arrivalText(journey,pages.expected(journey),timeNow().day):'';
}
async function sendArrival(id,to,journey){
  const message=sharing(journey);
  const url=linkTo({name:'meet',key:id});
  try{
    if(navigator.share)await navigator.share({title:say('Mon arrivée à {0}',to),text:message||say('Suivez mon train jusqu’à {0} :',to),url});
    else{await navigator.clipboard.writeText(message?message+'\n'+url:url);toast(say('Lien copié.'));}
  }catch(error){if(error.name!=='AbortError')toast(say('Le lien n’a pas pu être partagé.'));}
}
$('train-arrival').addEventListener('click',()=>{
  const train=findTrip(view.key);if(!train)return;
  const {calls,index}=train,seconds=clockOf(train,timeNow()),times=live.values.get(train.key)?.calls??calls,board=boardOf(train);
  // On board since the station the page was opened from, else since the last one served.
  let start=index.stations[calls[board]][0]===view.at?board:0;if(!start&&seconds>=times[2])while(start+6<calls.length&&times[start+5]<=seconds)start+=3;
  choose(say('Où descendez-vous ?'),train,(i,times)=>i>start&&times[i+1]>seconds,end=>{
    const journey=compose([{key:train.key,start,end}],[train],train.day);
    sendArrival([train.key,start,end].join('~'),index.stations[calls[end]][0],journey);
  });
});
$('journey-arrival').addEventListener('click',()=>{const journey=pages.journey(shown('journey').key);if(journey)sendArrival(journey.id,journey.to,journey);});
$('meet-journey').addEventListener('click',()=>open({name:'journey',key:view.key}));
// The train that carries the visitor now, or the one that comes next.
function legNow(e,seconds){return e.trains.find(t=>seconds<t.arrival)??null;}
function meetOnMap(now){
  const journey=pages.journey(view.key);if(!journey)return;
  const e=pages.expected(journey),seconds=now.seconds+offsetOf(now.day,journey.day),leg=legNow(e,seconds),train=leg&&seconds>=leg.departure?trains.find(t=>t.key===leg.leg.key):null;
  if(!train){if(view.riding!==''){view.riding='';map.selectTrain(null);map.showJourney(journey);}return;}
  // A new train on the way is followed at once; afterwards the map belongs to the visitor.
  const fresh=view.riding!==train.key;view.riding=train.key;if(fresh)map.showJourney(null);
  map.selectTrain(train,pathOf(train),fresh);if(fresh)map.setFollow(true,false);
}
function drawMeet(now){
  const journey=pages.journey(view.key);if(!journey)return;
  const e=pages.expected(journey),seconds=now.seconds+offsetOf(now.day,journey.day),wait=e.arrival-seconds,over=!e.problem&&wait<=0,leg=legNow(e,seconds),last=e.trains.at(-1),group=(leg??last).leg.train.group;
  $('meet').style.setProperty('--deep',e.problem?'#a3240f':`var(--${group}-deep)`);
  heading($('meet-title'),say('Arrivée à {0}',journey.to));
  text($('meet-label'),over?say('Arrivé à'):say('Arrive à'));text($('meet-stop'),journey.to);
  value($('meet-platform'),!e.problem&&!journey.legs.at(-1).walk&&last.leave.platform?say('Voie\u00a0{0}',last.leave.platform):'');
  turn($('meet-wait'),e.problem?'?':over?clock(e.arrival):countdown(wait),journey.id);$('meet-wait').classList.toggle('word',!e.problem&&!over&&wait<60);
  value($('meet-time'),e.problem||over?'':clock(e.arrival));
  $('meet-late').hidden=Boolean(e.problem)||!(e.late>0);count($('meet-late'),'+'+say('{0} min',e.late));
  let where='';
  if(leg&&e.problem!=='cancelled'){
    const {train,start}=leg.leg;
    if(seconds<leg.departure)where=leg===e.trains[0]?say('Départ {de 0} à {1}, avec {2}.',leg.leg.from,clock(leg.departure),train.line):say('Change à {0}, puis {1} à {2}.',leg.leg.from,train.line,clock(leg.departure));
    else{const times=leg.live?.calls??train.calls;let i=start+3;while(i<leg.leg.end&&times[i+2]-train.offset<=seconds)i+=3;where=say('En ce moment dans {0}, prochain arrêt {1}.',train.line,train.index.stations[train.calls[i]][0]);}
  }
  text($('meet-where'),over?say('Ce trajet est terminé.'):where);$('meet-where').hidden=!$('meet-where').textContent;
  $('meet-status').hidden=over;text($('meet-status'),e.problem==='cancelled'?say('Un train de ce trajet est supprimé.'):e.problem==='missed'?say('Avec les retards actuels, un changement n’est plus possible.'):e.arrivalKnown?(e.late>0?say('En direct : arrivée {0} min plus tard.',e.late):say('En direct : à l’heure.')):e.known?say('Données partielles, arrivée selon l’horaire.'):say('Horaire prévu, pas de donnée en direct pour l’instant.'));
  $('meet-status').className='freshness '+(e.problem||e.late>0?'late':e.arrivalKnown?'good':'');
}
// The screen stays on while a train is followed, for those who chose it. The browser lets go when the page is hidden.
let awake=null;
async function keepAwake(){
  const wanted=(guide||waitingFor||followed&&settings.get('awake')==='on')&&!document.hidden;
  if(!wanted){awake?.release?.().catch(()=>{});awake=null;return;}
  if(awake)return;
  const mine=awake={};
  try{
    const lock=await navigator.wakeLock.request('screen');
    if(awake!==mine){lock.release().catch(()=>{});return;}
    awake=lock;lock.addEventListener('release',()=>{if(awake===lock)awake=null;});
  }catch{if(awake===mine)awake=null;}
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)park();syncWatch();keepAwake();});
function drawFollow(){
  keepAwake();
  text($('follow'),followed?say('Arrêter le suivi'):say('Suivre le train'));$('follow').setAttribute('aria-pressed',followed);
  // On the map, one button puts the open train in the middle or lets it go.
  const centre=$('centre'),name=followed?say('Décentrer le train'):say('Centrer le train');
  const absent=centre.hidden,alone=$('recentre').hidden;centre.hidden=view.name!=='train'||$('follow').hidden;
  if(absent&&!centre.hidden&&!alone)glide(centre,{opacity:0,transform:'translateY(-8px)'});
  centre.setAttribute('aria-pressed',followed);centre.setAttribute('aria-label',name);centre.title=name;
  $('recentre-block').hidden=centre.hidden&&$('recentre').hidden;
}
function drawStatus(){
  const count=trains.filter(t=>t.live).length,status=$('status'),offline=!navigator.onLine;
  $('status-text').classList.toggle('loading',!problem&&(!network||!sessions.length));
  status.className='status'+(problem?' error':count&&!offline?' live':'');
  text($('status-text'),say(problem)||(!network?say('Chargement de la carte…'):!sessions.length?say('Chargement des horaires…'):offline?say('Hors ligne'):count?say('En direct'):say('Horaire prévu')));
  let latest=0;
  if(offline)for(const value of live.values.values())latest=Math.max(latest,value.time);
  text($('status-share'),problem?'':offline&&sessions.length?latest?say('Dernière mise à jour à {0}',clock(timeNow(new Date(latest)).seconds)):say('horaire prévu'):'');
}
// A page that is already open changes softly; one that arrives is drawn at once and moves as a whole.
let arriving=false;
const soften=(id,change,onRows=false)=>arriving?change():reflow($(id),change,onRows);
function update(recalculate=true){
  if(!network){drawStatus();if(shown('search'))drawResults();if(shown('plan'))pages.drawPlan(timeNow());return;}
  const now=timeNow();nation.need();
  for(const session of sessions)session.offset=offsetOf(now.day,session.day);
  if(recalculate){
    trains=calculate(sessions,now,border,live.values);
    // What is open stays on the map, whatever its line.
    map.setTrains(onlyLine?trains.filter(t=>t.line===onlyLine||t.key===view.key):trains,now.seconds+(Date.now()%1000)/1000);
  }
  if(view.name==='meet')meetOnMap(now);
  if(view.name==='train'){
    const train=trains.find(t=>t.key===view.key);
    if(train)map.selectTrain(train,pathOf(train));
  }
  drawStatus();
  const redraw=(id,change)=>soften(id,change,recalculate);
  if(shown('home'))redraw('home',drawHome);
  if(shown('search'))redraw('results',drawResults);
  if(shown('station'))redraw('station',()=>drawStation(now));
  if(shown('train'))redraw('train',()=>drawTrain(now));
  if(editions.length||problem){
    if(shown('plan')){
      if(pages.tiles.active())pages.drawPlan(now);
      else redraw('schedule',()=>pages.drawPlan(now));
    }
    if(editions.length&&shown('favourites'))redraw('favourites',()=>pages.drawFavourites(now));
    if(editions.length&&shown('journey'))redraw('journey',()=>pages.drawJourney(now,shown('journey').key));
  }
  if(shown('meet'))redraw('meet',()=>drawMeet(now));
  checkPlatforms(now);drawGuide();drawWaiting(now);
  // The row of what is open beside the list stays marked.
  for(const row of $('panel').querySelectorAll('.rows>li'))row.classList.toggle('chosen',Boolean(left)&&row.rowKey===view.key);
  for(const b of $('favourites').querySelectorAll('.cards button'))b.classList.toggle('chosen',Boolean(left)&&Boolean(b.page)&&b.page===view.key);
}
const pathOf=train=>sessions.find(s=>s.day===train.day)?.path;

// Live requests, most useful first ------------------------------------------------------------
let rotation=0,rotationTime=0,watched=[],watchedAt=0,hiddenAt=0;
function liveJobs(){
  const jobs=[];
  // The home map and board share the national delay file, even when zoomed in.
  if(!sessions.length||view.name==='home')return jobs;
  if(view.name==='train'){const train=findTrip(view.key);if(train?.number)jobs.push({id:'t'+train.key,train,every:45});}
  if(shown('station')){const place=byName.get(shown('station').station);if(place?.number)jobs.push({id:'s'+place.number,station:place.number,every:50,past:12});}
  if(view.name==='meet')jobs.push(...pages.jobs({name:'journey',journey:pages.journey(view.key)},timeNow()));
  if(guide)jobs.push(...pages.jobs({name:'journey',journey:guide.journey},timeNow()));
  for(const open of [view,left])if(open)jobs.push(...pages.jobs(open,timeNow()));
  const close=map.camera().k>=levels.region*1.5;
  if(close)for(const place of map.placesInView(3))jobs.push({id:'s'+place.number,station:place.number,every:150});
  // The service allows about ten thousand requests a day: one every ten seconds goes round thirty stations in five minutes.
  // The round continues, a little slower, behind a train or a station: a known delay is kept for eight minutes only.
  // The most useful boards come first, and faster when the file of the whole country is missing, so delays show soon after opening.
  if(Date.now()-watchedAt>5*60e3&&trains.length){watched=watchList(trains,timeNow().seconds);watchedAt=Date.now();}
  if(Date.now()-rotationTime>(rotation<30&&nation.age()>15*60e3?1.8e3:10e3+(close?2.5e3:0)+(['train','station'].includes(view.name)?2.5e3:0))){rotationTime=Date.now();rotation++;for(const number of watched)jobs.push({id:'s'+number,station:number,every:300});}
  return jobs;
}

// After a long pause the known delays are too old: the first round is quick again.
document.addEventListener('visibilitychange',()=>{if(document.hidden)hiddenAt=Date.now();else if(hiddenAt&&Date.now()-hiddenAt>5*60e3)rotation=0;});

// Data --------------------------------------------------------------------------------------
// The trips of some hours of some days. `used` receives the names of the files.
async function loadSessions(targets,used,current=()=>true){
  const load=name=>{used.add(name);return loadFile(name);};
  return Promise.all(targets.map(async ({day,offset,year,buckets})=>{
    const [index,paths,...parts]=await Promise.all([load('index-'+year),load('paths-'+year),...buckets.map(b=>load('trips-'+year+'-'+b))]);
    if(!current())return;
    createStations(index);
    index.path??=pathIndex(paths,network.rails);
    const trips=new Map(),today=servicesOn(index,day);
    await new Promise(done=>setTimeout(done));
    // A pause between two files keeps the page responsive while it opens.
    for(const part of parts){if(!current())return;for(const trip of decodeTrips(part,service=>today[service]))trips.set(trip[0],trip);await new Promise(done=>setTimeout(done));}
    return {day,offset,index,trips:[...trips.values()],path:index.path};
  }));
}
// The trips that carry one train number, whatever their days.
async function loadNumber(year,bucket,number,line,used){
  const load=name=>{used.add(name);return loadFile(name);},[index,part]=await Promise.all([load('index-'+year),load('trips-'+year+'-'+bucket)]);
  createStations(index);
  return {index,rows:decodeTrips(part,(_,n)=>n===number).filter(trip=>line===null||trip[1]===line)};
}
// A page can stay open for days: from time to time it asks whether the timetable was published again.
let networkPath,checkedAt=Date.now();
async function refreshSessions(now){
  if(sessions.length||problem==='Aucun horaire pour cette date'){
    if(loading===null&&Date.now()-checkedAt>(sessions.length?3*3600e3:600e3)){
      checkedAt=Date.now();
      await renewManifest();
      now=timeNow();
    }
  }
  const manifest=await loadManifest(),targets=targetsFor(now,manifest.editions);editions=manifest.editions;
  const key=targets.map(t=>t.day+':'+t.buckets).join('/');
  // A missing bucket can refresh the manifest before the periodic check.
  if(networkPath!==manifest.files.network){location.reload();return false;}
  if(loading?.key===key&&loading.manifest===manifest)return false;
  if(key===sessionKey&&published===manifest){loading=null;return true;}
  const request=loading={key,manifest};
  try{
    const used=new Set(['network']),ready=await loadSessions(targets,used,()=>loading===request);
    if(loading!==request)return false;
    const ranked=rankStations(ready,border);
    // The page breathes between two long pieces of work.
    await new Promise(done=>setTimeout(done));
    if(loading!==request)return false;
    const current=await loadManifest();
    if(loading!==request||current!==manifest)return false;
    if(published&&published!==current){
      // The site was published again: old numbers mean nothing in the new files.
      navigator.serviceWorker?.controller?.postMessage('refresh');
      live.forget();pages.forget();longer.clear();lastTrain=null;
    }
    published=current;
    const first=!sessions.length;
    sessions=ready;sessionKey=key;lay();keepOnly([...used,...pages.files(),...[...longer.values()].flatMap(entry=>[...entry.files])]);
    places=ranked;byName=new Map(places.map(p=>[p.name,p]));
    map.setPlaces(places);problem=targets.length?'':'Aucun horaire pour cette date';
    // A page the visitor opened while the timetable was loading stays as it is: text, height and place in the list.
    if(first){
      settledAt=performance.now()+3000;
      const step=depth;update();await new Promise(done=>setTimeout(done));
      if(location.hash&&view.name==='home'&&depth===step)fromHash();else if(view.name==='home'&&depth===step&&!kept&&settings.get('start')!=='home')open({name:settings.get('start')});else live.now();
      return 'drawn';
    }
    return true;
  }catch(error){
    if(loading!==request)return false;
    throw error;
  }finally{if(loading===request)loading=null;}
}
let retries=0,retryAt=0;
async function tick(){
  if(document.hidden)return;
  let done=false;
  try{if(Date.now()>=retryAt){done=await refreshSessions(timeNow());if(done){retries=0;if(problem==='Horaires indisponibles, nouvel essai…'){problem='';if(done==='drawn')drawStatus();}}}}
  catch{retryAt=Date.now()+Math.min(120e3,3e3*2**retries++);if(!sessions.length)problem='Horaires indisponibles, nouvel essai…';}
  if(done!=='drawn'&&!document.hidden)refresh();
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
    await Promise.all([Promise.race([ready,wait(4500)]),wait(Math.max(0,appeared+3010-performance.now()))]);
  }else await Promise.race([ready,wait(4500)]);
  const intro=$('intro'),drawing=$('intro-map'),late=!opening();
  // The panel has made its entrance: turning the device does not play it again.
  setTimeout(()=>document.documentElement.classList.add('settled'),1800);
  // Leaving starts before the opening ends: hidden in between, even for an instant, its name would play again.
  if(!late)intro.classList.add('leaving');
  document.documentElement.classList.remove('opening');
  if(erased&&view.name==='home'&&document.activeElement===document.body)document.querySelector('[data-tab="home"]').focus({preventScroll:true});
  // What waited behind the opening: the number that counts up, and the focus of a shared link.
  if(view.name==='home'&&sessions.length)drawHome();
  else if(['station','train'].includes(view.name))$(view.name).querySelector('h2').focus({preventScroll:true});
  const target=late?null:map.country();
  map.reveal(late?0:target?760:200);
  if(late){intro.remove();return;}
  if(target){
    // The camera turns to face the map while it moves, from wherever it is.
    const width=drawing.offsetWidth,x=target.left+target.width/2-drawing.offsetLeft-width/2,y=target.top+target.width*drawing.offsetHeight/width/2-drawing.offsetTop-drawing.offsetHeight/2;
    for(const sheet of drawing.children)sheet.animate([{transform:getComputedStyle(sheet).transform},{transform:`translate(${x}px,${y}px) scale(${target.width/width})`}],{duration:980,easing:'cubic-bezier(.65,0,.2,1)',fill:'forwards'});
  }else intro.classList.add('plain');
  // The lights have faded: they would still be painted at each frame while the map comes.
  setTimeout(()=>intro.querySelector('.runs')?.remove(),520);
  setTimeout(()=>intro.remove(),1350);
}
let startTimer=0;
async function start(){
  startTimer=0;
  if(typeof DecompressionStream==='undefined'){problem='Mettez à jour votre navigateur';drawStatus();openPage();return;}
  let decoded;
  try{
    drawStatus();loadManifest().then(({editions,files})=>{
      networkPath=files.network;
      // The timetable downloads while the map is being decoded.
      for(const {year,buckets} of targetsFor(timeNow(),editions))for(const name of ['index-'+year,'paths-'+year,...buckets.map(b=>'trips-'+year+'-'+b)])loadFile(name).catch(()=>{});
    }).catch(()=>{});
    decoded=await loadFile('network');
  }catch{problem='Carte indisponible, nouvel essai…';update();openPage();startTimer=setTimeout(()=>{if(!document.hidden)start();},5000);return;}
  // Between two long pieces of work, the opening goes on. The map and its border are known together.
  const breath=()=>new Promise(done=>setTimeout(done));await breath();
  const edge=createBorder(decoded.border);await breath();
  problem='';network=decoded;border=edge;map.setNetwork(network);drawStatus();
  const first=tick();openPage(first);
  try{await first;}finally{running=true;}
  keepOffline();
}
// The whole site is copied to the device once the page is open, and again after each publication.
let offlineReady;
function drawOffline(){
  const message=offlineReady===false?say('La copie hors ligne n’a pas pu être mise à jour.'):
    offlineReady?say('Prêt à fonctionner sans connexion sur cet appareil. Les retards et les images satellite demandent du réseau.'):say('Après une première visite avec connexion, RailView garde la carte et les horaires sur cet appareil.');
  text($('offline'),message);
}
async function keepOffline(){
  if(!navigator.serviceWorker||!location.protocol.startsWith('http'))return;
  try{
    navigator.serviceWorker.addEventListener('message',({data})=>{if(typeof data?.ready==='boolean'){offlineReady=data.ready;drawOffline();}});
    await navigator.serviceWorker.register(drawing.createScriptURL('sw.js'),{updateViaCache:'none'});
    (await navigator.serviceWorker.ready).active.postMessage('refresh');
  }catch{}
}
document.addEventListener('visibilitychange',syncClock);
window.addEventListener('pageshow',syncClock);
syncClock();

// Align the existing three-second refresh with wall time, even after sleep.
let pulseTimer,running=false;
function pulse(event){
  clearTimeout(pulseTimer);
  if(document.hidden)return;
  const date=new Date();
  pulseTimer=setTimeout(pulse,3000-date.getTime()%3000);
  // Resume a suspended map retry without waiting for another timeout.
  if(startTimer&&event&&event.type!=='offline'){clearTimeout(startTimer);start();}
  if(running)tick();
}
for(const [target,type] of [[document,'visibilitychange'],[window,'pageshow'],[window,'online'],[window,'offline']])target.addEventListener(type,event=>{retryAt=0;pulse(event);});
pulse();

// Controls ----------------------------------------------------------------------------------
// Each kind of train, with the end of its name that small screens leave out.
const filters=()=>[['all',say('Tous')],['long',...say('Grandes| lignes').split('|')],['regional',say('Régional')],['suburban','S-Bahn']];
function nameFilters(){
  $('filters').querySelectorAll('button').forEach(chip=>chip.remove());
  $('filters').append(...filters().map(([id,name,more])=>{
    const chip=button('',[...(id==='all'?[]:[make('i',id)]),make('span','',[name,...(more?[make('span','more',more)]:[])])],()=>{filter=id;store('filter',id);map.setFilter(id);drawFilters();soften('home',drawHome);});
    chip.dataset.filter=id;return chip;
  }));
}
nameFilters();map.setFilter(filter);
// One line alone on the map, until the visitor wants the others back.
function showLine(line){onlyLine=line;map.setFilter(line?'all':filter);update();drawFilters();}
$('one-line').addEventListener('click',()=>{const {line}=$('one-line');$('search').blur();leave();showLine(line);map.home();});
$('all-lines').addEventListener('click',()=>showLine(''));
function drawFilters(){for(const chip of $('filters').querySelectorAll('button'))chip.setAttribute('aria-pressed',chip.dataset.filter===filter);placeThumbs();}
// The thumb of a segmented control lies under the chosen button.
for(const group of document.querySelectorAll('.segments,.tabs'))group.prepend(make('span','thumb'));
function placeThumbs(){
  for(const group of document.querySelectorAll('.segments,.tabs')){
    const chosen=group.querySelector('[aria-pressed=true],[aria-current]'),thumb=group.querySelector('.thumb');
    if(!chosen?.offsetWidth)continue;
    // The first placement, or one after a resize, does not travel.
    const still=thumb.width!==group.offsetWidth;thumb.width=group.offsetWidth;
    slideThumb(thumb,chosen.offsetLeft,chosen.offsetWidth,still);
  }
}
addEventListener('resize',placeThumbs);
// Crossing the width of two panels keeps the place in both lists. When it is told, the second panel is already gone: its place is noted before.
const read={scroller:0,'detail-scroller':0};
for(const id in read)$(id).addEventListener('scroll',()=>{if($(id).clientHeight)read[id]=$(id).scrollTop;},{passive:true});
wide.addEventListener('change',()=>{
  const place=()=>$(left?'detail-scroller':'scroller'),two=Boolean(left),at=read[place().id],list=two?read.scroller:visits[depth-1]?.scroll??0;
  if(two&&visits[depth-1])visits[depth-1].scroll=list;
  show(view,0);if(left&&!two)$('scroller').scrollTop=list;place().scrollTop=at;
});
function drawPreferences(){
  const daily=$('daily-options');
  if(daily.lang!==language()){
    daily.lang=language();daily.replaceChildren();$('notice-option').replaceChildren();
    function preference(parent,key,title,control){
      control.id='pref-'+key;control.dataset.preference=key;
      const label=make('label','preference',[title,control]);label.htmlFor=control.id;parent.append(label);
      control.addEventListener('change',()=>{
        settings.set(key,control.type==='checkbox'?control.checked?'on':'off':control.value);
        refresh();
      });
    }
    for(const [key,title] of [['outward',say('Vers la gare à l’aller')],['inward',say('Vers la gare au retour')],['returnHour',say('Retour dès')],['notice',say('Préavis avant de descendre')]]){
      const select=make('select');
      for(const value of settings.values(key).sort((a,b)=>a-b)){
        const label=key==='returnHour'?clock(value*3600):+value?say('{0} min',value):say('Sans délai');
        select.append(Object.assign(make('option','',label),{value}));
      }
      preference(key==='notice'?$('notice-option'):daily,key,title,select);
    }
    const days=make('fieldset','',make('legend','',say('Jours de trajet')));daily.append(days);
    const names=[say('Dimanche'),say('Lundi'),say('Mardi'),say('Mercredi'),say('Jeudi'),say('Vendredi'),say('Samedi')];
    for(const i of [1,2,3,4,5,6,0]){
      const day=make('span','',names[i].slice(0,2)),box=Object.assign(make('input'),{type:'checkbox'});
      // Two letters fit on one line, the full name is for screen readers.
      day.setAttribute('aria-hidden','true');box.setAttribute('aria-label',names[i]);
      preference(days,'weekday'+i,day,box);
    }
  }
  for(const control of document.querySelectorAll('[data-preference]')){
    const value=settings.get(control.dataset.preference);
    if(control.type==='checkbox')control.checked=value==='on';else control.value=value;
  }
}
// Keep the release marker intact in index.html and reuse the localized time node.
const version=document.querySelector('.version'),versionLabel=make('span');
version.className='group preference version';
// The word is apart: it changes with the language.
const versionStage=make('span');
version.replaceChildren(versionLabel,make('small','',[version.firstChild.data.match(/\d+\.\d+\.\d+/)[0]+' ',versionStage,', ',version.querySelector('time')]));
function drawOptions(){
  text($('credits'),ground==='satellite'?say('Images © swisstopo, voies OFT'):say('© swisstopo, voies OFT, horaires opentransportdata.swiss'));
  if(!inOptions(view))return;
  text(versionLabel,say('Version'));text(versionStage,say('bêta'));
  if(['options-commute','options-alerts'].includes(view.name))drawPreferences();
  const {home,work}=pages.commute();text($('commute-home'),home||say('Choisir une gare'));text($('commute-work'),work||say('Choisir une gare'));
  $('commute-forget').hidden=!home&&!work;$('daily-options').hidden=!home||!work;
  for(const b of document.querySelectorAll('[data-ground]'))b.setAttribute('aria-pressed',b.dataset.ground===ground);
  for(const b of document.querySelectorAll('[data-theme-choice]'))b.setAttribute('aria-pressed',b.dataset.themeChoice===window.railviewTheme.read());
  for(const group of document.querySelectorAll('[data-setting]'))for(const b of group.querySelectorAll('button'))b.setAttribute('aria-pressed',b.dataset.value===settings.get(group.dataset.setting));
  for(const b of document.querySelectorAll('[data-switch]'))b.setAttribute('aria-checked',settings.get(b.dataset.switch)==='on');
  for(const b of document.querySelectorAll('[data-language]'))b.setAttribute('aria-pressed',b.dataset.language===language());
  if(view.name==='options'){
    const selected=key=>document.querySelector('['+key+'][aria-pressed=true]')?.textContent.trim();
    text($('value-appearance'),selected('data-ground'));
    text($('value-language'),selected('data-language'));
    text($('value-commute'),home&&work?home+' – '+work:say('Non défini'));
    text($('value-journeys'),journeyLimits(settings.get('margin'),settings.get('changes')));
    text($('value-alerts'),settings.get('chime')==='on'||settings.get('platformSound')==='on'?say('Son activé'):say('Son coupé'));
    text($('value-about'),version.textContent.match(/\d+\.\d+\.\d+/)[0]+' '+say('bêta'));
  }
  $('reduce').setAttribute('aria-checked',calm.matches);
  placeThumbs();
}
function applyColors(){
  const style=getComputedStyle(document.documentElement),get=name=>style.getPropertyValue('--'+name).trim();
  map.setColors({...Object.fromEntries(['outside','land','water','border','rail','dot','halo','casing','late','text','muted','long','regional','suburban'].map(n=>[n,get(n)])),
    shade:document.documentElement.dataset.theme==='dark'?'#000000b0':'#2d42503d',shore:document.documentElement.dataset.theme==='dark'?'#1d4a69':'#86bcdc',
    bright:{long:'#ff9c82',regional:'#f5cf6a',suburban:'#8fcdf8',late:'#ffa6cf'}});
}
// Tab passes through the field; a click or typing opens the search, or raises it when the panel was lowered.
const seek=()=>{if(main().name!=='search')open({name:'search'});else if(!['side','full'].includes(sheet.stop()))sheet.set('full');};
$('search').addEventListener('click',seek);
// A phone scrolls the page to the place where the field is when it is touched, low on the screen, while the panel carries it to the top.
// So the field is touched for the browser, and is far above for that instant: there is nothing to scroll to.
let touch=null;
const field=document.querySelector('.search');
field.addEventListener('touchstart',({touches:[{clientX,clientY}],touches,timeStamp})=>{touch=touches.length>1?null:{x:clientX,y:clientY,time:timeStamp};},{passive:true});
field.addEventListener('touchend',event=>{
  const input=$('search'),{clientX,clientY}=event.changedTouches[0],from=touch;touch=null;
  if(!from||!event.cancelable||document.activeElement===input||event.timeStamp-from.time>500||Math.hypot(clientX-from.x,clientY-from.y)>9)return;
  // The cross that empties the field keeps its own touch.
  if(input.value&&clientX>input.getBoundingClientRect().right-48)return;
  event.preventDefault();
  input.style.transform='translateY(-2000px)';input.focus({preventScroll:true});requestAnimationFrame(()=>{input.style.transform='';});
  seek();
},{passive:false});
$('search').addEventListener('input',()=>{results=50;seek();$('scroller').scrollTop=0;soften('results',drawResults);});
$('search').addEventListener('keydown',event=>{
  if(event.key!=='Enter'||event.isComposing)return;
  event.preventDefault();
  if(!$('search').value.trim()){seek();return;}
  if(!suggested?.list.length)$('results').querySelector('.rows button')?.click();
});
$('leave-search').addEventListener('click',event=>{backToField=!event.detail&&!main().pick;$('search').blur();leave();});
$('toward').addEventListener('focus',()=>{if(!['side','full'].includes(sheet.stop()))sheet.set('full');});
$('toward').addEventListener('input',()=>{board.toward=$('toward').value.trim();board.size=40;soften('station',()=>drawStation(timeNow()));});
$('toward').addEventListener('keydown',event=>{if(event.key==='Enter')$('toward').blur();});
for(const b of document.querySelectorAll('[data-board]'))b.addEventListener('click',()=>{
  board.arrivals=b.dataset.board==='arrivals';board.size=40;soften('station',()=>drawStation(timeNow()));
});
$('more-departures').addEventListener('click',()=>{board.size+=40;soften('station',()=>drawStation(timeNow()));});
$('more').addEventListener('click',()=>{results+=50;soften('results',drawResults);});
for(const element of document.querySelectorAll('[data-back]'))element.addEventListener('click',leave);
for(const element of document.querySelectorAll('[data-share]'))element.addEventListener('click',async()=>{
  const page=left&&$('panel').contains(element)?left:view,url=linkTo(page);
  const title=page.name==='station'?say('Départs à {0}',page.station):page.name==='journey'?$('journey-title').textContent:say('{0} vers {1}',$('train-line').textContent,$('train-destination').textContent);
  try{
    const message=page.name==='journey'?sharing(pages.journey(page.key)):'';
    if(navigator.share)await navigator.share(message?{title,text:message,url}:{title,url});
    else{
      await navigator.clipboard.writeText(message?message+'\n'+url:url);toast(say('Lien copié.'));
      element.classList.add('sent');clearTimeout(element.sent);element.sent=setTimeout(()=>element.classList.remove('sent'),1800);
    }
  }catch(error){if(error.name!=='AbortError')toast(say('Le lien n’a pas pu être partagé.'));}
});
$('favourite').addEventListener('click',()=>{
  pages.pop($('favourite'),pages.toggleStation(shown('station').station));update(false);
});
$('keep-train').addEventListener('click',()=>{const train=findTrip(view.key);if(train)pages.pop($('keep-train'),pages.toggleTrain(train,boarding(train)));update(false);});
$('journey-keep').addEventListener('click',()=>{const journey=pages.journey(shown('journey').key);if(journey)pages.pop($('journey-keep'),pages.toggleRoute(journey));update(false);});
// A second tap on the open tab returns to the top of its page; it lowers the panel over the map, and raises the others.
for(const b of document.querySelectorAll('[data-tab]'))b.addEventListener('click',()=>{if(view.name===b.dataset.tab){$('scroller').scrollTop=0;if(sheet.stop()!=='side')sheet.set(view.name==='home'?'peek':'full');}else{if(b.dataset.tab==='plan')pages.tiles.restore();open({name:b.dataset.tab});}});
// Following a train gives the map the whole screen: the panel keeps the next stop in sight.
$('follow').addEventListener('click',()=>{map.setFollow(!followed);if(followed&&sheet.stop()!=='side')sheet.set('peek');});
$('open-options').addEventListener('click',()=>inOptions(view)?back():open({name:'options'}));
for(const b of document.querySelectorAll('[data-ground]'))b.addEventListener('click',()=>{if(ground===b.dataset.ground)return;ground=b.dataset.ground;store('ground',ground);map.setSatellite(ground==='satellite');drawOptions();});
for(const b of document.querySelectorAll('[data-theme-choice]'))b.addEventListener('click',()=>window.railviewTheme.choose(b.dataset.themeChoice));
for(const group of document.querySelectorAll('[data-setting]'))group.addEventListener('click',({target})=>{
  const value=target.closest('button')?.dataset.value;
  if(!value)return;
  // The letters change size everywhere at once: the page melts into the new one, like for the theme.
  const apply=()=>{settings.set(group.dataset.setting,value);drawOptions();};
  if(group.dataset.setting==='text')window.railviewTheme.transition(apply);else apply();
});
// Another language: every list is written again, and the page melts into the new one. The choice is kept on the device.
function speak(code){
  setLanguage(code);syncClock();nameFilters();clearTimeout(erasing);erasing=0;text($('erase'),say('Effacer mes données'));
  for(const list of document.querySelectorAll('ul,ol'))if(list.rows){list.rows.clear();list.replaceChildren();}
  $('next-time').told='';sheet.label();drawOffline();drawFilters();drawOptions();drawFollow();update(false);
}
for(const b of document.querySelectorAll('[data-language]'))b.addEventListener('click',()=>{
  const code=b.dataset.language;settings.set('lang',code);
  if(code===language())return;
  window.railviewTheme.transition(()=>speak(settings.get('lang')));
});
for(const end of ['home','work'])$('commute-'+end+'-button').addEventListener('click',()=>open({name:'search',pick:end}));
$('commute-forget').addEventListener('click',()=>{if(!pages.forgetCommute())return;drawOptions();$('commute-home-button').focus();});
for(const b of document.querySelectorAll('[data-switch]'))b.addEventListener('click',()=>{settings.set(b.dataset.switch,settings.get(b.dataset.switch)==='on'?'off':'on');drawOptions();releaseBell();keepAwake();});
const move=value=>{settings.set('motion',value);reflow($('home'),()=>{$('motion-offer').hidden=true;});drawOptions();};
$('reduce').addEventListener('click',()=>move(calm.matches?'full':'reduced'));
// A device can ask for less without its owner knowing: the question comes once, until it is answered.
$('motion-offer').hidden=!(settings.get('motion')==='unasked'&&matchMedia('(prefers-reduced-motion: reduce)').matches);
$('motion-less').addEventListener('click',()=>move('reduced'));$('motion-keep').addEventListener('click',()=>move('full'));
answerTouch();answerMouse({panels:[$('panel'),$('detail')],clusters:[...document.querySelectorAll('.tools .cluster')]});
$('recentre').addEventListener('pointerenter',()=>measureName($('recentre')));$('recentre').addEventListener('focus',()=>measureName($('recentre')));
$('awake').hidden=!('wakeLock' in navigator);
// Erasing asks for a second tap. Only what belongs to this site goes: the address is shared with other pages.
let erasing=0;
// Another open tab still holds the old lists: it starts again too, so they do not come back.
function recallSettings(){
  settings.recall();releaseBell();
  if(settings.language()!==language())speak(settings.language());
  keepAwake();
}
addEventListener('storage',({key,newValue})=>{if(key==='railview-erased'&&newValue==='1')reloadErased();
  // What another tab keeps or removes counts here too, so that neither tab undoes the other.
  else if(key==='railview-visited'||key==='railview-board'){
    if(key==='railview-board')temporaryBoard=undefined;
    if(shown('home')&&sheet.stop()!=='peek'&&!document.hidden)drawExtra();
  }
  else if(/^railview-(settings|saved|favourites|routes|trains|labels|recent|commute|tiles)$/.test(key)){
    if(key==='railview-settings')recallSettings();else pages.reload(key);
    if(inOptions(view))drawOptions();
    if(view.name==='home'&&sheet.stop()==='peek')sheet.set('peek',{height:restOf()});
    refresh();
  }
});
addEventListener('pageshow',({persisted})=>{
  if(!persisted)return;
  // Back can restore a whole page from before the erasure.
  if(currentGeneration()!==generation){location.reload();return;}
  recallSettings();pages.reload();drawOptions();refresh();
});
function reloadErased(){
  generation=String(Date.now());
  try{sessionStorage.setItem('railview-generation',generation);}catch{}
  history.replaceState({erased:true,generation},'',location.pathname);location.reload();
}
$('erase').addEventListener('click',()=>{
  if(!erasing){text($('erase'),say('Confirmer l’effacement'));erasing=setTimeout(()=>{erasing=0;text($('erase'),say('Effacer mes données'));},5000);return;}
  try{for(const key of Object.keys(localStorage))if(key.startsWith('railview-'))localStorage.removeItem(key);localStorage.setItem('railview-erased','1');localStorage.removeItem('railview-erased');}catch{toast(say('Impossible d’enregistrer les modifications.'));return;}
  reloadErased();
});
addEventListener('themechange',()=>{applyColors();drawOptions();});
for(const [id,factor] of [['zoom-in',1.6],['zoom-out',1/1.6],['option-zoom-in',1.6],['option-zoom-out',1/1.6]])$(id).addEventListener('click',()=>map.zoomBy(factor));
$('delayed-all').addEventListener('click',()=>{allLate=!allLate;$('delayed-all').setAttribute('aria-expanded',allLate);soften('home',drawHome);});
$('summary-late').addEventListener('click',()=>{
  // Under a lowered panel an open list is out of sight: the button shows it.
  const low=sheet.stop()==='peek';lateOpen=low||!lateOpen;if(low)sheet.set('half');soften('home',drawHome);});
$('recentre').addEventListener('click',()=>{
  // The button leaves: the keyboard goes on from the map.
  if(document.activeElement===$('recentre'))$('map').focus({preventScroll:true});
  map.home();
});
$('centre').addEventListener('click',()=>map.setFollow(!followed,false));
function locate(found){
  if(!navigator.geolocation){toast(say('Position indisponible. Cherchez votre gare.'));return;}
  toast(say('Recherche de votre position…'));
  navigator.geolocation.getCurrentPosition(({coords})=>{
    const x=coords.longitude*1e6,y=mercator(coords.latitude*1e6);
    if(!border||!inside(border,x,y)){toast(say('Vous êtes hors de Suisse.'));return;}
    const nearest=places.reduce((best,p)=>{const d=Math.hypot(p.x-x,p.y-y);return d<best[0]?[d,p]:best;},[Infinity,null])[1];
    if(nearest){found(nearest);toast(say('Gare la plus proche : {0}',nearest.name));}
    else map.showPosition(x,y);
  },error=>toast(error.code===1?say('Position refusée. Cherchez votre gare.'):say('Position introuvable. Cherchez votre gare.')),{timeout:10000,maximumAge:60000});
}
// The answer can take a while: it opens nothing once the visitor is elsewhere.
$('locate').addEventListener('click',()=>{const from=view;locate(nearest=>{if(view===from)open({name:'station',station:nearest.name});});});
$('here').addEventListener('click',()=>{const from=view;locate(nearest=>{if(view===from)picked(nearest.name);});});
addEventListener('keydown',event=>{
  if(event.key==='Escape'&&pages.tiles.escape()){event.preventDefault();return;}
  // In a field that holds something, Escape only empties it.
  if(event.key==='Escape'&&event.target===$('toward')&&$('toward').value)return;
  if(document.querySelector('dialog[open]'))return;
  if(event.key==='Escape'&&view.name!=='home'){event.preventDefault();backToField=view.name==='search'&&!view.pick;back();}
  else if(event.key==='/'&&!event.ctrlKey&&!event.altKey&&!event.metaKey&&!opening()&&!/^(input|select|textarea)$/i.test(document.activeElement.tagName)){event.preventDefault();seek();$('search').focus({preventScroll:true});}
});

if(restOf()>222)sheet.set('peek',{instant:true,height:restOf()});
applyColors();drawOptions();drawFilters();if(ground==='satellite')map.setSatellite(true);
if(kept){depth=kept.depth??0;tab=tabs.includes(kept.tab)?kept.tab:tab;}else history.replaceState({generation,name:'home',depth:0},'');
start();
