// The Trajet and Favoris tabs: journeys between two stations, and everything the visitor keeps.
import {$,button,fill,icon,letGo,make,pill,store,stored,text} from './dom.js';
import {locale,many,say} from './lang.js';
import {calendar,instant,changeTime,expect,fastest,journeyMinutes,leaveIn,outward,nextRun,preparePlanner,stepNow,through} from './journeys.js';
import {celebrate,glide,popIn,value} from './motion.js';
import {createTiles} from './touch.js';
import {carry} from './pointer.js';
import {clock,countdown,departures,displayedDelay,momentOf,offsetOf,targetsFor,timeNow,validDay} from './trains.js';

const AHEAD=12*3600,LIMIT=50;
const icons={up:'M6 15l6-6 6 6',down:'M6 9l6 6 6-6',remove:'M6 7h12M10 7V5h4v2M8 7l1 12h6l1-12',carry:'M5 8.5h14M5 15.5h14',swap:'M8 4v15M4.5 15.5 8 19l3.5-3.5M16 20V5M12.5 8.5 16 5l3.5 3.5'};
const isText=value=>typeof value==='string'&&value.length>0&&value.length<=120;
const label=value=>typeof value==='string'?value.slice(0,30):'';
// What an older version or another page left in the storage is checked before use.
const list=(key,check,read,data)=>{const value=data?data[key]:stored(key,[]);return Array.isArray(value)?value.filter(v=>v&&check(v)).map(read).slice(0,LIMIT):[];};
const unique=(values,keyOf)=>[...new Map(values.map(v=>[keyOf(v),v])).values()];
const isRoute=r=>isText(r.from)&&isText(r.to)&&r.from!==r.to,routeKey=r=>r.from+'|'+r.to+(r.via?'|'+r.via:''),trainKey=t=>[t.line,t.number,t.at].join('|');
export function homeStations(favourites,visited,choice,places){
  const recent=Array.isArray(visited)?visited.slice(0,5):[];
  const names=[...new Set([...favourites,...recent,'Zürich HB','Bern','Genève','Lausanne','Basel SBB'])].filter(name=>places.has(name)).slice(0,5);
  return {names,station:places.has(choice)?choice:names[0]};
}
export function homeRoutes(recent,routes,place){
  return unique([...recent,...routes],routeKey).filter(r=>place(r.from)&&place(r.to)&&(!r.via||place(r.via))).slice(0,3);
}
const changesOf=n=>many('{0} changement','{0} changements',n),soonest=wait=>wait<60?say('part maintenant'):say('dans {0}',countdown(wait));
export function journeyDuration(day,{departure,arrival}){
  // Keep timetable minutes when an endpoint falls in the missing spring hour.
  const start=instant(day,departure),end=instant(day,arrival);
  if(timeNow(start).seconds!==((departure%86400)+86400)%86400||timeNow(end).seconds!==((arrival%86400)+86400)%86400)return arrival-departure;
  return (end-start)/1000;
}
function lasting(seconds){
  const minutes=journeyMinutes(seconds);
  return seconds<3600?minutes+'\u00a0min':Math.floor(minutes/60)+'\u00a0h\u00a0'+String(minutes%60).padStart(2,'0');
}
const dayName=(day,today)=>{
  const days=today?(Date.parse(day)-Date.parse(today))/86400000:null;
  return days===0?say('aujourd’hui'):days===1?say('demain'):new Intl.DateTimeFormat(locale(),{timeZone:'UTC',weekday:'long',day:'numeric',month:'long'}).format(Date.parse(day));
};

export const shortDay=(day,today)=>{
  const days=today?(Date.parse(day)-Date.parse(today))/86400000:null;
  return days===0||days===1?dayName(day,today):new Intl.DateTimeFormat(locale(),{timeZone:'UTC',weekday:'short',day:'numeric',month:'short'}).format(Date.parse(day)).replace(',','');
};

// Swiss local time and UTC share the same second within a minute.
export function clockTick(ms){
  const minute=Math.floor(ms/60000);
  return {minute,second:String(Math.floor(ms/1000)%60).padStart(2,'0'),delay:1000-ms%1000};
}

export function homeClock({day,seconds}){
  const hour=clock(seconds),date=shortDay(day);
  return {hour,date,datetime:day+'T'+hour,label:say('{0} à {1}',dayName(day),hour)};
}

// The date of a time counted from the midnight of another day: night trains keep the day they started.
export const dateOf=(day,seconds)=>new Date(Date.parse(day)+Math.floor(seconds/86400)*86400000).toISOString().slice(0,10);

export function recentDestinations(recent,{from,to,via}){
  const choices=new Map();
  for(const r of recent){
    const pair={from:from||r.from,to:to||r.to},key=to?pair.from:pair.to;
    if(isRoute(pair)&&pair.from!==via&&pair.to!==via&&!choices.has(key))choices.set(key,pair);
    if(choices.size===3)break;
  }
  return [...choices.values()];
}
export function arrivalText({day,from,to,trains},{departure,arrival,problem},today){
  if(problem)return '';
  const end=dateOf(day,arrival),start=dateOf(day,departure);
  const when=(seconds,date)=>clock(seconds)+(date===today?'':' '+dayName(date,today));
  return say('J’arrive à {0} à {1} ({2}, départ {de 3} à {4}).',to,when(arrival,end),trains.map(t=>t.train.line).join(' → '),from,start===end?clock(departure):when(departure,start));
}
export function returnMoment(day,arrival,now){
  const earliest=now?Math.max(arrival,now.seconds+offsetOf(now.day,day)):arrival;
  const at=Math.ceil(earliest/300)*300;
  return timeNow(instant(day,at));
}
export function nextDeparture(moment,arrive){
  const at=moment.seconds+(arrive?0:AHEAD);
  return momentOf(dateOf(moment.day,at),at%86400);
}
// Compare civil timetable seconds even when the planner starts on another day.
export function previousPage(candidates,first,count=5){
  const start=j=>j.departure+offsetOf(j.day,first.day);
  return candidates.filter(j=>start(j)<first.departure).sort((a,b)=>start(a)-start(b)).slice(-count);
}
export function beforeArrival(journey){
  const end=journey.arrival-1;
  return momentOf(dateOf(journey.day,end),((end%86400)+86400)%86400);
}

// A reverse search may start before the first published midnight.
export function arrivalWindow(moment,first){
  const start=moment.seconds-AHEAD;
  if(start>=0)return {moment:momentOf(moment.day,start),end:moment.seconds};
  if(moment.yesterday<first)return {moment:momentOf(moment.day,0),end:moment.seconds};
  return {moment:momentOf(moment.yesterday,start+86400),end:moment.seconds+86400};
}

export function commuteEnds({home,work},now,get){
  if(!home||!work||get('weekday'+new Date(now.day).getUTCDay())!=='on')return null;
  return outward(now.seconds,+get('returnHour'))?[home,work]:[work,home];
}

export function commuteChoices(list,live,now,minutes){
  const epoch=now.epoch??instant(now.day,now.seconds).getTime();
  const options=list.map(journey=>{
    const e=expect(journey,live);
    const train=(instant(journey.day,e.trains[0].departure)-epoch)/1000;
    const elapsed=e.trains[0].departure-train;
    return {journey,e,wait:e.departure-elapsed,left:leaveIn(e,elapsed,minutes),train};
  }).filter(o=>minutes?o.left>=0:o.wait>0).sort((a,b)=>minutes?a.train-b.train:a.wait-b.wait);
  return options.find(o=>!o.e.problem)??options[0];
}

export function createPages(app){
  // These lists are filled in place: an offer to undo a removal still holds them.
  const stations=[],routes=[],saved=[],names=new Map(),commute={home:'',work:''};let recent=[];
  function loadRecent(){recent=unique(list('recent',isRoute,({from,to})=>({from,to})),routeKey).slice(0,4);}
  function loadCommute(){
    const daily=stored('commute',{});for(const end of ['home','work'])commute[end]=isText(daily?.[end])?daily[end]:'';
  }
  let snapshot;
  function load(){
    const data=stored('saved',null);snapshot=JSON.stringify(data);
    const refill=(values,items)=>values.splice(0,Infinity,...items);
    refill(stations,unique(list('favourites',isText,v=>v,data),v=>v));
    refill(routes,unique(list('routes',isRoute,({from,to,via,label:l})=>({from,to,via:isText(via)&&via!==from&&via!==to?via:'',label:label(l)}),data),routeKey));
    refill(saved,unique(list('trains',t=>isText(t.line)&&Number.isInteger(t.number)&&isText(t.at)&&isText(t.to)&&Number.isInteger(t.time)&&t.time>=0&&t.time<172800,({line,number,at,to,time,label:l})=>({line,number,at,to,time,label:label(l)}),data),trainKey));
    loadRecent();loadCommute();
    names.clear();for(const [k,v] of Object.entries((data?data.labels:stored('labels',{}))??{}).filter(([k,v])=>isText(k)&&isText(v)).slice(0,LIMIT))names.set(k,label(v));
  }
  load();
  const route={from:'',to:'',via:'',moment:null,mode:'now'},journeys=new Map(),trains=new Map(),answers=new Map(),runs=new Map();
  let wanted=5,editing=false,landing=null;

  // Timetable of the next twelve hours, kept for the present and for one other moment --------------------------
  const planners=new Map();
  function plannerFor(moment){
    const targets=targetsFor(moment,app.editions(),AHEAD),key=moment.day+' '+targets.map(t=>t.day+':'+t.buckets).join('/');
    let entry=planners.get(key);
    if(entry?.failed&&Date.now()-entry.failed>5000){planners.delete(key);entry=null;}
    if(!entry){
      // The answers keep this mark and not the planner itself, whose tables are large.
      entry={files:new Set(),mark:{}};planners.set(key,entry);
      while(planners.size>2)planners.delete(planners.keys().next().value);
      const current=()=>planners.get(key)===entry;
      app.loadSessions(targets,entry.files,current).then(async sessions=>{
        if(!current())return;
        // The page breathes during and after this work, so what moves on the screen goes on.
        const planner=await preparePlanner(sessions,moment.day,current);
        if(!current())return;
        await new Promise(done=>setTimeout(done));
        if(current())entry.planner=planner;
      }).catch(()=>{if(current())entry.failed=Date.now();}).finally(()=>{if(current())app.refresh();});
    }else{planners.delete(key);planners.set(key,entry);}
    return entry;
  }
  const cancelled=()=>new Set([...app.live()].filter(([,v])=>v.cancelled).map(([key])=>key).sort());
  // An answer is kept until its first journey leaves: until then a new search would find the same ones.
  // In a list of questions each new search has its own turn, so the page never stops for all of them together.
  let turn=0,busy=false;
  const rest=()=>{turn||=setTimeout(()=>{turn=0;busy=false;app.refresh();});};
  function ask(from,to,moment,count,oneByOne=false,arrive=false,via='',history=false){
    // Before an arrival, it is the twelve hours that end there which are read.
    let end=0;
    if(arrive)({moment,end}=arrivalWindow(moment,app.editions()[0]?.first));
    const entry=plannerFor(moment);
    const gone=cancelled(),rules=app.rules(),key=[from,to,count,arrive,via,history].join('|'),same=[count,rules.margin,rules.changes].join(),time=Date.parse(moment.day)/1000+moment.seconds,stamp=[moment.day,Math.floor(moment.seconds/60),end,same,...gone].join();
    let answer=answers.get(key);
    // While the files of the next hours load, the answer of a moment ago stays.
    const before=!history&&answer?.same===same&&Math.abs(time-answer.time)<=180?answer:null;
    if(!entry.planner)return before??{waiting:!entry.failed,failed:Boolean(entry.failed),list:[]};
    const start=Math.floor(moment.seconds/60)*60,barred=[...gone].join();
    // The hours searched move on with the clock: a short list can grow, so it is only kept for ten minutes.
    if(!arrive&&answer?.mark===entry.mark&&answer.same===same&&answer.day===moment.day&&answer.barred===barred&&start>=answer.start&&answer.list[0]?.departure>=start&&(answer.list.length>=count||start-answer.start<600)){answer.stamp=stamp;answer.time=time;}
    if(answer?.stamp!==stamp||answer.mark!==entry.mark){
      if(oneByOne&&busy){rest();return before??{waiting:true,list:[]};}
      if(oneByOne){busy=true;rest();}
      answer={stamp,same,time,start,barred,day:moment.day,mark:entry.mark,list:via?through(entry.planner,from,via,to,arrive?end:start,{arrive,count,cancelled:gone,...rules}):entry.planner[arrive?'before':'search'](from,to,arrive?end:start,{count,cancelled:gone,...rules})};
      answers.delete(key);answers.set(key,answer);
      if(answers.size>60)answers.delete(answers.keys().next().value);
      // The same trains can also appear in a search without the chosen via.
      const openId=app.shown('journey')?.key;
      for(const journey of answer.list)if(journey.id!==openId)remember(journey);
    }
    return answer;
  }
  function remember(journey){
    journeys.delete(journey.id);journeys.set(journey.id,journey);
    for(const leg of journey.trains){trains.delete(leg.key);trains.set(leg.key,leg.train);}
    // A page that stays open for days does not keep every train it has seen; those of the journeys above always fit.
    while(trains.size>1600)trains.delete(trains.keys().next().value);
    if(journeys.size>200)journeys.delete(journeys.keys().next().value);
  }

  // The journey at a glance: each train as long as it lasts, with the changes between them.
  function shape(e){
    const bar=make('span','shape');let last=e.departure;
    const piece=(kind,length)=>{if(length>0){const part=make('i',kind);part.style.flexGrow=length;bar.append(part);}};
    for(const {leg,departure,arrival} of e.trains){piece('',departure-last);piece(leg.train.group,arrival-departure);last=arrival;}
    piece('',e.arrival-last);return bar;
  }
  // Rows ---------------------------------------------------------------------------------------------------------
  function journeyRow(journey,now,shown=now.day){
    const e=expect(journey,app.live()),from=now.seconds+offsetOf(now.day,journey.day),wait=e.departure-from,platform=e.trains[0].board.platform;
    const note=e.problem==='cancelled'?say('Train supprimé'):e.problem==='missed'?say('Changement manqué'):e.tight?say('Changement court'):'';
    const date=dateOf(journey.day,e.departure),soon=wait<0?(from<e.arrival?say('en route'):say('terminé')):wait<3600?soonest(wait):'',late=e.lateStart>0,arrives=e.late>0;
    const signature=[now.day,journey.via,e.departure,e.arrival,platform,note,soon,date===shown,e.known].join();
    return {signature,e,wait,build:()=>Object.assign(button('journey'+(e.problem?' broken':''),[
      make('span','times',[make('span','',[...(late?[make('time','old',clock(journey.departure))]:[]),make('time',late?'late':'',clock(e.departure)),make('i','arrow','→'),...(arrives?[make('time','old',clock(journey.arrival))]:[]),make('time',arrives?'late':'',clock(e.arrival))]),make('b','',lasting(journeyDuration(journey.day,e)))]),
      make('span','lines',journey.trains.map(leg=>pill(leg.train.line))),shape(e),
      make('small',note?'late':'',[note||(journey.changes?changesOf(journey.changes):say('Direct')),platform?say('voie\u00a0{0}',platform):'',soon,date===shown?'':dayName(date,now.day)].filter(Boolean).join(', '))
    ],()=>{remember(journey);app.open({name:'journey',key:journey.id});}),{page:journey.id})};
  }

  // Trajet -------------------------------------------------------------------------------------------------------
  // The evening ends at four in the morning: night trains still count.
  const lateNight=now=>momentOf(now.seconds<4*3600?now.day:now.tomorrow,4*3600);
  const moment=now=>route.mode==='last'?lateNight(now):route.moment??now;
  let editingPlan=false;
  let listed=[],extra=[],past=[],pending=false,exhausted=false,query='',pinned=null;const unfolded=new Set();
  const tiles=createTiles(app,()=>({commute,stations,recent,routes,names}),(from,to,via)=>{
    route.mode='now';route.moment=null;setRoute(from,to,via);app.routeChanged();
  });
  function saveJourney(key,next){
    if(!store(key,next)){app.toast(say('Impossible d’enregistrer les modifications.'));return false;}
    if(key==='recent')recent=next;else Object.assign(commute,next);
    return true;
  }
  function setRoute(from,to,via=''){
    if(from&&to)tiles.schedule();
    editingPlan=false;query='';extra=[];route.from=from;route.to=to;route.via=via===from||via===to?'':via;wanted=5;if(route.mode==='last')route.mode='now';
    // Kept without a word: a full device must not interrupt a search.
    if(from&&to){loadRecent();recent=unique([{from,to},...recent],routeKey).slice(0,4);store('recent',recent);}
  }
  function choose(end,name){
    if(end in commute){
      // The same station at both ends would be no journey: the other one is asked for again.
      loadCommute();const other=end==='home'?'work':'home';saveJourney('commute',{[end]:name,[other]:commute[other]===name?'':commute[other]});return;
    }
    if(end==='via'){if([route.from,route.to].includes(name))app.toast(say('Cette gare est déjà dans le trajet.'));else setRoute(route.from,route.to,name);return;}
    const other=end==='from'?'to':'from';
    // Choosing the station of the other end turns the journey round.
    const swapped=route[other]===name?route[end]:route[other];
    if(end==='from')setRoute(name,swapped,route.via);else setRoute(swapped,name,route.via);
  }
  function drawPlan(now){
    const request=JSON.stringify([route,app.rules()]);
    if(query!==request){if(query)extra=[];query=request;past=[];pending=exhausted=false;pinned=null;}
    if(tiles.draw())return;
    for(const end of ['from','to']){text($('plan-'+end),route[end]||(end==='from'?say('Choisir le départ'):say('Choisir l’arrivée')));$('plan-'+end).classList.toggle('blank',!route[end]);}
    const complete=Boolean(route.from&&route.to),{via}=route;
    const compact=complete&&!editingPlan,summary=$('plan-edit');
    $('schedule').classList.toggle('compact',compact);
    summary.hidden=!compact;text(summary,[route.from,via,route.to].filter(Boolean).join(' → '));
    $('plan-from-button').hidden=$('plan-to-button').hidden=compact;
    $('plan-clock').hidden=!compact;$('plan-done').hidden=!complete||compact;
    text($('plan-clock'),route.moment?[(route.mode==='arrive'?say('Arrivée à'):say('Départ à')),shortDay(route.moment.day,now.day),clock(route.moment.seconds)].join(' '):route.mode==='last'?say('Dernier trajet du soir'):say('Maintenant'));
    $('plan-via-button').hidden=compact||!via;text($('plan-via'),via);$('plan-step').hidden=compact||!complete;text($('plan-step'),via?say('Retirer l’étape'):say('Ajouter une étape'));
    const kept=routes.some(r=>routeKey(r)===routeKey(route));
    popIn($('plan-keep'),complete);mark($('plan-keep'),kept,'route');
    for(const b of document.querySelectorAll('[data-when]'))b.setAttribute('aria-pressed',b.dataset.when===(route.mode==='last'?'now':route.mode));
    app.placeThumbs();
    $('plan-moment').hidden=!route.moment;
    if(route.moment){const name=shortDay(route.moment.day,now.day);text($('plan-date-text'),name[0].toUpperCase()+name.slice(1));text($('plan-time-text'),clock(route.moment.seconds));}
    const last=route.mode==='last',arrive=last||route.mode==='arrive',count=last?2:wanted,reply=complete?ask(route.from,route.to,pinned??moment(now),count,false,arrive,via):{list:[]};
    // What has already left is of no use to someone who must arrive.
    const answer=arrive?{...reply,list:reply.list.filter(j=>expect(j,app.live()).departure>now.seconds+offsetOf(now.day,j.day))}:{...reply};
    listed=answer.list;
    // These trains are already known. Keep live requests tied to the original results.
    if(extra.length&&route.mode==='now'){
      extra=extra.filter(j=>expect(j,app.live()).departure>now.seconds+offsetOf(now.day,j.day));
      const retained=extra.filter(j=>!listed.some(row=>row.id===j.id));
      if(retained.length)answer.list=[...retained,...listed].sort((a,b)=>a.departure-b.departure+offsetOf(a.day,b.day));
    }
    const shown=(route.moment||last)&&answer.list.length?dateOf(answer.list[0].day,answer.list[0].departure):now.day;
    const first=past[0]??answer.list[0],previous=$('previous'),rows=$('journeys');
    let anchor,top;
    if(pending&&first){
      const page=ask(route.from,route.to,beforeArrival(first),8,false,true,via,true);
      if(!page.waiting){
        pending=false;
        const more=previousPage(page.list,first);
        exhausted=!page.failed&&!more.length;
        anchor=rows.rows?.get(first.id);top=anchor?.getBoundingClientRect().top;
        if(more.length){
          past=[...more,...past];
        }else if(page.failed)app.toast(say('Horaires indisponibles.'));
      }
    }
    const focused=document.activeElement===previous,keyboard=focused&&previous.matches(':focus-visible');
    previous.hidden=arrive||!first||past.length>=30||exhausted||
      dateOf((past[0]??first).day,(past[0]??first).departure-1)<app.editions()[0]?.first;
    previous.setAttribute('aria-disabled',String(pending));
    const ids=new Set(answer.list.map(j=>j.id)),all=[...past.filter(j=>!ids.has(j.id)),...answer.list];
    const drawn=[];
    fill(rows,all,j=>j.id,j=>{
      const row=journeyRow(j,now,shown);
      // Journeys before the chosen time are only there to look at.
      if(!route.moment||ids.has(j.id))drawn.push({id:j.id,wait:row.wait,e:row.e});
      return row;
    });
    // Reused rows can gain or lose the lead without a timetable change.
    const due=moment(now),deadline=due.seconds+offsetOf(due.day,now.day)-now.seconds;
    const winner=rows.rows.get(fastest(drawn,arrive,deadline))??null;
    if(rows.leader!==winner){
      rows.leader?.querySelector('.fastest')?.remove();
      winner?.querySelector('.lines').append(make('span','fastest'));
      rows.leader=winner;
    }
    if(winner)text(winner.querySelector('.fastest'),say('Le plus rapide'));
    if(focused&&(previous.hidden||keyboard&&past.length&&past[0]!==first))rows.querySelector('button')?.focus();
    // Keep the old first row under the same point after asynchronous loads.
    if(!(focused&&previous.hidden)&&!keyboard&&anchor&&rows.rows.has(anchor.rowKey))$('scroller').scrollTop+=rows.rows.get(anchor.rowKey).getBoundingClientRect().top-top;
    for(const [i,row] of [...$('journeys').children].entries())row.classList.toggle('ink',!i);
    const {margin,changes}=app.rules(),limits=[changes===0?say('Trajets directs seulement'):changes===1?say('1 changement au maximum'):'',margin&&changes!==0?say('{0} min de plus par changement',margin/60):''].filter(Boolean).join(', ');
    $('plan-rules').hidden=!complete;text($('plan-rules-text'),limits||say('Paramètres'));
    $('later').hidden=last||listed.length<(via?1:wanted)||wanted>=30;text($('later'),arrive?say('Trajets plus tôt'):say('Trajets suivants'));
    $('last-one').hidden=!complete||Boolean(route.moment)||Boolean(answer.waiting)&&!last;text($('last-one'),last?say('Revenir aux prochains trajets'):say('Dernier trajet du soir'));
    $('last-note').hidden=!last||!answer.list.length;
    text($('plan-day'),!answer.list.length?'':last?say('Dernier trajet du soir'):arrive?say('Arrivée avant {0}',clock(route.moment.seconds))+(route.moment.day===now.day?'':', '+shortDay(route.moment.day,now.day)):route.moment?say('Départs {0}',dayName(shown,now.day)):'');$('plan-day').hidden=!$('plan-day').textContent||compact&&(last||arrive||shown===route.moment?.day);
    const problem=answer.list.length?'':say(app.problem());
    const empty=complete&&!first&&!answer.waiting;
    $('plan-empty').hidden=!problem&&(!complete||Boolean(first));
    $('plan-again').hidden=!empty;
    text($('plan-again'),answer.failed||problem?say('Réessayer'):say('Départ suivant'));
    $('plan-again').dataset.action=answer.failed||problem?'retry':'next';
    text($('plan-empty'),problem?problem+(problem.endsWith('…')?'':'.'):answer.waiting?say('Recherche des trajets…'):answer.failed?(navigator.onLine?say('Horaires indisponibles, nouvel essai…'):say('Cet horaire n’est pas encore sur votre appareil. Il se chargera avec une connexion.')):last?say('Plus aucun trajet en train avant 4 h.'):arrive?say('Aucun trajet en train ne permet d’arriver avant cette heure.'):limits?say('Aucun trajet en train trouvé dans les 12 heures. Essayez une autre heure ou changez les réglages ci-dessus.'):say('Aucun trajet en train trouvé dans les 12 heures. Essayez une autre heure.'));
    const earlier=complete?[]:recentDestinations(recent,route);
    $('recent-block').hidden=!earlier.length;
    fill($('recent'),earlier,routeKey,r=>({signature:'',build:()=>button('',[make('i','sign'),make('span','text',[make('strong','',r.to),make('small','',say('depuis {0}',r.from))])],()=>{setRoute(r.from,r.to,route.via);app.routeChanged();})}));
  }
  const daily=now=>commuteEnds(commute,now,app.settings.get);
  const access=ends=>+app.settings.get(ends[0]===commute.home?'outward':'inward');
  let recentCommute=[];
  // Before the page has settled, the line only keeps its place.
  function drawCommute(now,ready){
    const ends=daily(now);$('commute-block').hidden=!ends;
    if(!ends)return;
    const minutes=access(ends),answer=ready?ask(...ends,now,minutes?15:3,true):{waiting:true,list:[]},live=app.live(),limits=JSON.stringify(app.rules());
    // Keep delayed departures even after the planner moves past their scheduled minute.
    const retained=$('commute').limits===limits?recentCommute.filter(j=>j.from===ends[0]&&j.to===ends[1]&&expect(j,live).departure>now.seconds+offsetOf(now.day,j.day)):[];
    recentCommute=[...new Map([...retained,...answer.list].map(j=>[j.id,j])).values()];
    let choice=commuteChoices(recentCommute,live,now,minutes);
    // A busy corridor can have a whole page of departures inside the access time.
    if(minutes&&!choice&&answer.list.length===15){
      const at=Math.ceil(now.seconds/60)*60+minutes*60,after=momentOf(dateOf(now.day,at),at%86400);
      const later=ask(...ends,after,3);
      choice=commuteChoices(later.list,live,now,minutes);
      if(choice)recentCommute.push(choice.journey);
    }
    const {journey,e,wait,left}=choice??{};
    text($('commute-title'),ends.join(' → '));
    const platform=e?.trains[0].board.platform,late=e?.lateStart>0,bad=e?.problem==='cancelled'?say('Train supprimé'):e?.problem==='missed'?say('Changement manqué'):'';
    text($('commute-text'),!journey?answer.waiting?app.problem()?say(app.problem()):say('Recherche des trajets…'):answer.failed?say('Horaires indisponibles.'):minutes&&recentCommute.length?say('Voir tous les départs'):say('Aucun trajet dans les 12 heures.'):
      bad||[journey.trains[0].train.line,platform?say('voie\u00a0{0}',platform):'',late?'+'+e.lateStart+'\u00a0min':''].filter(Boolean).join(', '));
    $('commute-text').className=bad||late?'late':'';
    text($('commute-time'),e?clock(minutes?e.trains[0].departure:e.departure):'');
    text($('commute-wait'),e&&minutes?left<60?say('Partez maintenant'):say('Partez dans {0}',countdown(left)):e?wait<60?say('maintenant'):countdown(wait):'');
    $('commute').journey=journey?.id??null;$('commute').limits=limits;
  }
  $('commute').addEventListener('click',()=>{
    const id=$('commute').journey,ends=daily(timeNow());
    if(!ends)return;
    if(id&&journeys.has(id)&&!access(ends)){app.open({name:'journey',key:id});return;}
    route.moment=null;route.mode='now';setRoute(...ends);
    if(access(ends)){wanted=15;extra=recentCommute.filter(j=>j.from===ends[0]&&j.to===ends[1]);}
    app.open({name:'plan'});
  });
  function mark(element,on,what){
    const name=what==='route'?on?say('Retirer ce trajet des favoris'):say('Ajouter ce trajet aux favoris'):what==='station'?on?say('Retirer cette gare des favoris'):say('Ajouter cette gare aux favoris'):on?say('Retirer ce train des favoris'):say('Ajouter ce train aux favoris');
    element.setAttribute('aria-pressed',on);element.setAttribute('aria-label',name);
  }

  function drawJourney(now,id){
    const journey=journeys.get(id);
    if(!journey)return;
    const e=expect(journey,app.live()),from=now.seconds+offsetOf(now.day,journey.day),wait=e.departure-from;
    const back=$('journey-return'),moment=returnMoment(journey.day,e.arrival,now);
    back.hidden=!known(moment.day);
    back.onclick=()=>{
      const moment=returnMoment(journey.day,expect(journey,app.live()).arrival,timeNow());
      if(!known(moment.day)){app.toast(say('Aucun horaire pour cette date.'));return;}
      setRoute(journey.to,journey.from,journey.via);
      route.mode='leave';route.moment=moment;write(moment);bound();
      app.open({name:'plan'});
    };
    $('calendar').journey=id;$('calendar').hidden=from>=e.departure;
    text($('journey-title'),journey.from+' → '+journey.to);
    mark($('journey-keep'),routes.some(r=>routeKey(r)===routeKey(journey)),'route');
    value($('journey-times'),clock(e.departure)+' → '+clock(e.arrival));
    const form=[id,e.departure,e.arrival].join();if($('journey-shape').form!==form){$('journey-shape').form=form;$('journey-shape').replaceChildren(shape(e));}
    const day=dateOf(journey.day,e.departure);
    const step=stepNow(e,from),usual=step?.usual,soon=step&&(step.wait<60?say('maintenant'):say('dans {0}',countdown(step.wait))),track=step?.platform?', '+(usual&&usual!==step.platform?say('Voie {0} → {1}',usual,step.platform):say('voie {0}',step.platform)):'';
    value($('journey-now'),!step||(step.kind==='leave'||step.kind==='walk')&&step.wait>=12*3600?'':step.kind==='walk'?say('Partez à pied {de 0} vers {1} {2}.',step.at,step.to,soon):step.kind==='lateWalk'?say('Si vous êtes encore à {0}, il reste trop peu de temps pour rejoindre {1} à pied.',step.at,step.to):step.kind==='off'?say('Descendez à {0} {1}',step.at,soon)+track:step.kind==='change'?say('Changez à {0} : {1} {2}',step.at,step.line,soon)+track:say('Départ {de 0} {1}',step.at,soon)+track);
    $('journey-now').hidden=!$('journey-now').textContent;
    text($('journey-about'),[lasting(journeyDuration(journey.day,e)),journey.changes?changesOf(journey.changes):say('direct'),from>=e.arrival?say('terminé'):from>=e.departure?say('en route'):!$('journey-now').hidden?'':wait<12*3600?soonest(wait):dayName(day,now.day)].filter(Boolean).join(', '));
    const status=e.problem==='cancelled'?say('Un train de ce trajet est supprimé.'):e.problem==='missed'?say('Avec les retards actuels, un changement n’est plus possible.'):e.tight?say('Un changement est plus court que d’habitude.'):e.arrivalKnown?(e.late>0?say('En direct : arrivée {0} min plus tard.',e.late):say('En direct : à l’heure.')):e.known?say('Données partielles, arrivée selon l’horaire.'):say('Horaire prévu, pas de donnée en direct pour l’instant.');
    app.drawAlerts('journey-alerts',[...journey.trains.flatMap(leg=>app.alerts.train(leg.train).map(alert=>({alert,line:leg.train.line}))),
      ...[...new Set(journey.trains.flatMap(leg=>[leg.from,leg.to]))].flatMap(name=>app.alerts.station(app.place(name)?.number).map(alert=>({alert})))],4);
    text($('journey-status'),status);$('journey-status').className='freshness '+(e.problem||e.tight||e.late>0?'late':e.arrivalKnown?'good':'');
    const parts=[];
    journey.legs.forEach((leg,n)=>{
      if(leg.walk){parts.push({key:'w'+n,walk:leg});return;}
      const train=e.trains.find(t=>t.leg===leg);
      if(train.gap!==null)parts.push({key:'c'+n,change:train});
      parts.push({key:'t'+n,train});
    });
    fill($('legs'),parts,p=>id+p.key,({walk,change,train})=>{
      if(walk)return {signature:'',build:()=>make('p','between walk',say('À pied jusqu’à {0}, {1} min',walk.to,walk.seconds/60))};
      if(change){
        const minutes=Math.floor(change.gap/60),state=change.missed?'missed':change.tight?'tight':'';
        return {signature:minutes+state,build:()=>make('p','between '+(state?'late':''),change.missed?say('Changement manqué à {0}',change.leg.from):change.walk?say('{0} min pour changer, marche comprise',minutes):say('{0} min pour changer à {1}',minutes,change.leg.from))};
      }
      const {leg,departure,arrival,board,leave}=train,stops=(leg.end-leg.start)/3-1;
      const stop=(name,time,planned,track)=>{
        const delay=displayedDelay(planned,time);
        const at=make('span','at',delay>0?[make('time','old',clock(planned)),make('time','late',clock(time)),make('span','late','+'+say('{0} min',delay))]:make('time','',clock(time)));
        return make('span','stop',[at,make('strong','',name),make('small','',track.platform?make('span','track'+(track.changed?' late':''),track.changed?say('Voie {0} → {1}',index.stations[calls[track===board?leg.start:leg.end]][3],track.platform):say('Voie\u00a0{0}',track.platform)):'')]);
      };
      // The stops on the way, folded until they are asked for.
      const mark=id+'#'+leg.key+'~'+leg.start,open=unfolded.has(mark),{calls,index,offset}=leg.train,times=train.live?.calls??calls,middle=[];
      if(open)for(let i=leg.start+3;i<leg.end;i+=3)middle.push([index.stations[calls[i]][0],times[i+2]-offset,displayedDelay(calls[i+2],times[i+2])>0]);
      return {signature:[departure,arrival,board.platform,leave.platform,train.cancelled,open,...middle.map(([,time])=>time)].join(),build:()=>{
        const row=button('leg-card '+leg.train.group+'-way'+(train.cancelled?' cancelled':''),[stop(leg.from,departure,leg.departure,board),
          make('span','ride',[pill(leg.train.line),make('small',train.cancelled?'late':'',train.cancelled?say('Train supprimé'):say('direction {0}',leg.train.destination)+', '+(stops?many('{0} arrêt','{0} arrêts',stops):say('sans arrêt')))]),
          ...(open?[make('span','middle',middle.map(([name,time,late])=>make('span','',[make('time',late?'late':'',clock(time)),name])))]:[]),stop(leg.to,arrival,leg.arrival,leave)],()=>app.open({name:'train',key:leg.key,at:leg.from}));
        if(!stops)return row;
        const toggle=button('text-button through',open?say('Masquer les arrêts'):say('Voir les arrêts'),()=>{if(!unfolded.delete(mark)){unfolded.add(mark);if(unfolded.size>200)unfolded.delete(unfolded.values().next().value);}app.refresh();});
        toggle.setAttribute('aria-expanded',open);return [row,toggle];
      }};
    });
    // When the plan breaks: how to go on from there.
    let others=[];
    if(e.stuck){
      const at=e.stuck.leg.from,before=e.trains[e.trains.indexOf(e.stuck)-1],start=Math.max(from,before?before.arrival+changeTime(at):from);
      others=ask(at,journey.to,momentOf(journey.day,start),3).list.filter(j=>j.id!==id);
      text($('rescue-title'),say('Prochains trajets depuis {0}',at));
    }
    $('rescue-block').hidden=!others.length;fill($('rescue'),others,j=>j.id,j=>journeyRow(j,now));
  }

  // Favoris --------------------------------------------------------------------------------------------------------
  // One write commits all four lists or leaves the previous snapshot intact.
  function keepAll(){
    const labels=Object.fromEntries([...names].filter(([name,value])=>value&&stations.includes(name)));
    const next={favourites:stations,routes,trains:saved,labels};
    // A storage event can still be queued when the user edits this tab.
    if(JSON.stringify(stored('saved',null))===snapshot&&store('saved',next)){
      snapshot=JSON.stringify(next);return true;
    }
    editing=false;load();app.refresh();app.toast(say('Impossible d’enregistrer les favoris.'));return false;
  }
  function editRow(title,value,index,length,values,rename){
    const field=make('input');field.type='text';field.maxLength=30;field.value=value;field.placeholder=title;field.setAttribute('aria-label',say('Nom pour {0}',title));
    field.addEventListener('input',()=>{rename(field.value.trim());keepAll();});
    field.addEventListener('keydown',event=>{if(event.key==='Enter')field.blur();});
    const tool=(name,path,action,off)=>{const b=button('icon',icon(path),action);b.setAttribute('aria-label',name+' '+title);b.disabled=off;return b;};
    const move=(to,clear)=>{landing=clear??null;if(to!==index&&to>=0&&to<length)values.splice(to,0,...values.splice(index,1));keepAll();app.refresh();landing?.();landing=null;};
    const handle=tool(say('Déplacer'),icons.carry,()=>{});handle.classList.add('handle');handle.title=say('Glisser pour déplacer');
    handle.addEventListener('keydown',event=>{const by={ArrowUp:-1,ArrowDown:1}[event.key];if(by){event.preventDefault();move(index+by);}});
    carry(handle,(from,to,clear)=>{
      const list=handle.closest('ul'),key=handle.closest('li').rowKey;letGo();move(to,clear);
      const moved=list.rows.get(key);if(moved)glide(moved,{transform:'scale(1.025)'});
    });
    return make('div','edit',[handle,field,tool(say('Monter'),icons.up,()=>move(index-1),index===0),tool(say('Descendre'),icons.down,()=>move(index+1),index===length-1),tool(say('Retirer'),icons.remove,event=>{
      const all=()=>[...document.querySelectorAll('.edit .icon:last-child')].filter(b=>!b.closest('.ghost')),at=all().indexOf(event.currentTarget);
      const [gone]=values.splice(index,1);if(!keepAll())return;
      app.refresh();
      const left=all();(left[at]??left[at-1]??document.querySelector('#favourites h2')).focus({preventScroll:true});
      app.toast(say('{0} : retiré des favoris.',title),putBack(values,gone,index));})]);
  }
  // What was removed returns to its place, with its name.
  const keyFor=values=>values===stations?v=>v:values===routes?routeKey:trainKey;
  const putBack=(values,item,index)=>()=>{
    const keyOf=keyFor(values);
    if(values.length>=LIMIT||values.some(v=>keyOf(v)===keyOf(item)))return;
    values.splice(Math.min(index,values.length),0,item);keepAll();app.refresh();
  };
  function stationCard(name,index,now){
    if(editing)return {signature:'edit'+index+'/'+stations.length,build:()=>editRow(name,names.get(name)??'',index,stations.length,stations,v=>names.set(name,v))};
    const live=app.live(),sessions=app.sessions(),take=(ahead,from=sessions)=>departures(from,now,name,live,{limit:12,ahead}).filter(d=>!d.live?.cancelled).sort((a,b)=>a.expected-b.expected).slice(0,3);
    let next=take(5400),loading=!sessions.length;if(next.length<3){const more=app.longSessions(now);next=take(6*3600,more.sessions);loading||=more.loading;}
    const rows=next.map(d=>[d,app.departureRow(d,now,name)]),given=names.get(name);
    return {signature:given+rows.map(([d,row])=>d.key+row.signature).join('/')+loading,build:()=>[button('card-head',[make('i','sign'),make('span','text',[make('strong','',given||name),...(given?[make('small','',name)]:[])]),icon('M9 6l6 6-6 6')],()=>app.open({name:'station',station:name})),
      ...(rows.length?rows.map(([,row])=>row.build()):[make('p','quiet-note',loading?say('Chargement des horaires…'):say('Aucun départ prévu dans les prochaines heures.'))])]};
  }
  const titleOf=({from,to,via})=>from+' → '+to+(via?', '+say('via {0}',via):'');
  function routeCard(r,index,now){
    const title=titleOf(r);
    if(editing)return {signature:'edit'+index+'/'+routes.length,build:()=>editRow(title,r.label,index,routes.length,routes,v=>{r.label=v;})};
    const answer=ask(r.from,r.to,now,3,true,false,r.via),rows=answer.list.slice(0,2).map(j=>[j,journeyRow(j,now)]);
    return {signature:title+r.label+rows.map(([j,row])=>j.id+row.signature).join('/')+answer.waiting,build:()=>{
      const turn=button('icon',icon(icons.swap),()=>{
        const twin=routes.find(o=>o!==r&&o.from===r.to&&o.to===r.from&&o.via===r.via);
        if(twin){app.toast(say('Le trajet inverse est déjà dans vos favoris.'));return;}
        [r.from,r.to]=[r.to,r.from];keepAll();app.refresh();
      });
      turn.setAttribute('aria-label',say('Inverser le trajet {0}',title));
      return [make('div','card-top',[button('card-head',make('span','text',r.label?[make('strong','',r.label),make('small','',title)]:[make('strong','',r.from+' → '+r.to),...(r.via?[make('small','','via '+r.via)]:[])]),()=>{route.moment=null;route.mode='now';setRoute(r.from,r.to,r.via);app.open({name:'plan'});}),turn]),
        ...(rows.length?rows.map(([,row])=>row.build()):[make('p','quiet-note',answer.waiting?say('Recherche des trajets…'):answer.failed?say('Horaires indisponibles.'):app.rules().changes===undefined?say('Aucun trajet dans les 12 heures.'):say('Aucun trajet avec vos réglages dans les 12 heures.'))])];
    }};
  }
  // The trips with the number of a saved train: only the file of its time of the day is read.
  function runOf(t,now){
    const key=trainKey(t),load=edition=>{
      const entry={files:new Set(),edition};runs.set(key,entry);
      app.loadNumber(edition.year,Math.floor(t.time/21600),t.number,t.line,entry.files).then(found=>{Object.assign(entry,found);},()=>{entry.failed=Date.now();}).finally(app.refresh);
      return entry;
    },minute=now.day+Math.floor(now.seconds/60);
    let entry=runs.get(key);
    if(!entry||(entry.failed&&Date.now()-entry.failed>5000)){
      const edition=entry?.edition??app.editions().find(e=>now.day<=e.last&&now.day>=e.first);
      if(!edition){runs.set(key,entry={files:new Set(),failed:Date.now()});return entry;}
      entry=load(edition);
    }
    if(entry.rows&&entry.minute!==minute){
      entry.minute=minute;entry.next=nextRun(entry.rows,entry.index,t.at,now,{...entry.edition,live:app.live()});
      if(entry.next)trains.set(entry.next.train.key,entry.next.train);
      else{
        // At the end of a timetable year, the train goes on in the next one.
        const soon=dateOf(now.day,14*86400),following=app.editions().find(e=>e.first>entry.edition.last);
        if(following&&following.first<=soon)return load(following);
        entry.ends=!following&&entry.edition.last<soon;
      }
    }
    return entry;
  }
  function trainCard(t,index,now){
    const title=say('{0} vers {1}',t.line,t.to);
    if(editing)return {signature:'edit'+index+'/'+saved.length,build:()=>editRow(title,t.label,index,saved.length,saved,v=>{t.label=v;})};
    const entry=runOf(t,now),next=entry.next;
    let when='',due=[],track='',delay='';
    if(next){
      const {train,start}=next,known=app.live().get(train.key),times=known?.calls??train.calls,time=times[start+2]-train.offset,late=Math.round((times[start+2]-train.calls[start+2])/60);
      const station=train.index.stations[train.calls[start]],platform=known?.platforms?.[station[0]]||station[3];
      const off=time<=now.seconds;
      when=off?say('en route'):dayName(dateOf(train.day,times[start+2]),now.day);track=platform&&!off?', '+say('voie\u00a0{0}',platform):'';delay=known?.cancelled?say('supprimé'):late>0?'+'+late+'\u00a0min':known?.delay!=null?say('à l’heure'):when;
      due=[make('time',late>0?'late':'',clock(times[start+2])),make('small',known?.cancelled||late>0?'late':known?.delay!=null?'good':'',delay)];
      if(known?.delay!=null&&when!==say('aujourd’hui'))track+=', '+when;
    }
    return {signature:[t.label,next?.train.key,due.map(d=>d.textContent),track,delay,Boolean(entry.rows),Boolean(entry.ends)].join(),build:()=>Object.assign(button('',[pill(t.line),make('span','text',[make('strong','',t.label||t.to),make('small','',(t.label?say('{de 0} vers {1}',t.at,t.to):say('{de 0}',t.at))+(next?track:entry.rows?', '+(entry.ends?say('le prochain horaire n’est pas encore connu'):say('aucun départ ces 14 prochains jours')):''))]),make('span','due',due)],
      ()=>next?app.open({name:'train',key:next.train.key,at:t.at}):app.toast(entry.ends?say('Le prochain horaire n’est pas encore connu.'):say('Ce train ne circule pas ces prochains jours.'))),{page:next?.train.key})};
  }
  function drawFavourites(now){
    // A row that was carried lies down here, so it slides from the finger to its place.
    landing?.();landing=null;
    const total=stations.length+routes.length+saved.length;
    if(!total)editing=false;
    $('favourites-empty').hidden=total>0;$('edit').hidden=!total;text($('edit'),editing?say('Terminé'):say('Modifier'));$('edit').setAttribute('aria-pressed',editing);
    $('my-routes-block').hidden=!routes.length;$('my-stations-block').hidden=!stations.length;$('my-trains-block').hidden=!saved.length;
    fill($('my-routes'),routes.map((r,i)=>[r,i]),([r])=>editing?r:r,([r,i])=>routeCard(r,i,now));
    fill($('my-stations'),stations.map((s,i)=>[s,i]),([s])=>s,([s,i])=>stationCard(s,i,now));
    fill($('my-trains'),saved.map((t,i)=>[t,i]),([t])=>trainKey(t),([t,i])=>trainCard(t,i,now));
  }
  function toggle(values,item,keyOf,name){
    const at=values.findIndex(v=>keyOf(v)===keyOf(item));
    if(at<0&&values.length>=LIMIT){app.toast(say('Retirez d’abord un favori, la liste est pleine.'));return false;}
    const [gone]=at<0?[values.push(item)]:values.splice(at,1);
    if(!keepAll())return false;
    app.toast(at<0?say('{0} : ajouté aux favoris.',name):say('{0} : retiré des favoris.',name),at<0?null:putBack(values,gone,at));return at<0;
  }
  const toggleRoute=({from,to,via=''})=>toggle(routes,{from,to,via,label:''},routeKey,titleOf({from,to,via}));

  // Controls -------------------------------------------------------------------------------------------------------
  $('plan-again').addEventListener('click',()=>{
    if($('plan-again').dataset.action==='retry'){
      for(const [key,entry] of planners)if(entry.failed)planners.delete(key);
      if(app.problem())app.retry();
      app.refresh();return;
    }
    const next=nextDeparture(moment(timeNow()),route.mode==='last'||route.mode==='arrive');
    if(!known(next.day)){app.toast(say('Aucun horaire pour cette date.'));return;}
    editingPlan=false;route.mode='leave';route.moment=next;write(next);bound();wanted=5;app.routeChanged();
  });
  $('plan-done').addEventListener('click',()=>{editingPlan=false;app.refresh();$('plan-edit').focus();});
  $('plan-edit').addEventListener('click',()=>{editingPlan=true;app.refresh();$('plan-from-button').focus();});
  $('plan-clock').addEventListener('click',()=>{
    editingPlan=true;
    if(!route.moment)document.querySelector('[data-when=leave]').click();else app.refresh();
    hour.focus();hour.click();
  });
  $('plan-from-button').addEventListener('click',()=>app.open({name:'search',pick:'from'}));
  $('plan-to-button').addEventListener('click',()=>app.open({name:'search',pick:'to'}));
  $('plan-via-button').addEventListener('click',()=>app.open({name:'search',pick:'via'}));
  $('plan-step').addEventListener('click',()=>{if(route.via){setRoute(route.from,route.to);app.routeChanged();}else app.open({name:'search',pick:'via'});});
  $('calendar').addEventListener('click',()=>{
    const journey=journeys.get($('calendar').journey);if(!journey)return;
    const notes=journey.trains.map(({train,from,to,departure,arrival,start})=>{const track=train.index.stations[train.calls[start]][3];return [clock(departure)+' '+from+(track?', '+say('voie\u00a0{0}',track):''),train.line+' '+say('direction {0}',train.destination),clock(arrival)+' '+to].join('\n');}).join('\n\n')+'\n\n'+say('Horaire prévu : vérifiez les retards avant de partir.');
    const link=make('a'),url=URL.createObjectURL(new Blob([calendar(journey,{title:journey.from+' → '+journey.to,place:journey.from,notes,address:location.protocol==='https:'?app.linkTo({name:'journey',key:journey.id}):''})],{type:'text/calendar;charset=utf-8'}));
    link.href=url;link.download='RailView.ics';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60e3);
    app.toast(say('Ouvrez le fichier pour l’ajouter à votre calendrier.'));
  });
  $('plan-swap').addEventListener('click',()=>{
    setRoute(route.to,route.from,route.via);app.routeChanged();
    $('plan-swap').classList.toggle('reversed');
  });
  $('plan-keep').addEventListener('click',()=>{celebrate($('plan-keep'),toggleRoute(route));app.refresh();});
  $('forget').addEventListener('click',()=>{
    const gone=recent;if(!saveJourney('recent',[]))return;app.refresh();
    ($('plan-edit').hidden?$('plan-from-button'):$('plan-edit')).focus();
    app.toast(say('Trajets récents effacés.'),()=>{if(saveJourney('recent',unique([...recent,...gone],routeKey).slice(0,4)))app.refresh();});
  });
  $('plan-rules').addEventListener('click',app.openRules);
  $('previous').addEventListener('click',()=>{
    if(pending)return;
    pinned??=moment(timeNow());pending=true;app.refresh();
  });
  $('later').addEventListener('click',()=>{wanted+=5;app.refresh();});
  $('last-one').addEventListener('click',()=>{route.mode=route.mode==='last'?'now':'last';wanted=5;app.refresh();});
  $('edit').addEventListener('click',()=>{editing=!editing;app.refresh();});
  $('empty-station').addEventListener('click',()=>app.open({name:'search'}));
  $('empty-route').addEventListener('click',()=>app.open({name:'plan'}));
  // The page writes the date and the time itself; the fields of the system lie over them, unseen, and open its own pickers.
  const date=$('plan-date'),hour=$('plan-time'),write=({day,seconds})=>{date.value=day;hour.value=clock(seconds);};
  for(const b of document.querySelectorAll('[data-when]'))b.addEventListener('click',()=>{
    query='';extra=[];route.mode=b.dataset.when;
    if(route.mode==='now')route.moment=null;
    else if(!route.moment||route.mode==='arrive'&&route.moment.seconds-offsetOf(timeNow().day,route.moment.day)<=timeNow().seconds){
      const now=timeNow();route.moment=momentOf(now.day,Math.floor(now.seconds/60)*60);
      // An arrival is wanted later than now: in three hours is a fair start.
      if(route.mode==='arrive'){const at=Math.ceil((now.seconds+10800)/1800)*1800;route.moment=at<86400?momentOf(now.day,at):momentOf(now.tomorrow,at-86400);}
      write(route.moment);bound();
    }
    wanted=5;app.routeChanged();app.placeThumbs();
  });
  const bound=()=>{const editions=app.editions();if(editions.length){date.min=timeNow().day;date.max=editions.at(-1).last;}};
  const known=day=>validDay(day)&&app.editions().some(e=>day>=e.first&&day<=e.last);
  for(const field of [date,hour]){
    // A complete value counts at once, so nothing moves under the finger when the field is left. A browser also tells each
    // digit of a date being typed: only leaving the field corrects it.
    for(const type of ['input','change'])field.addEventListener(type,()=>{
      const day=date.value,[h,m]=hour.value.split(':');
      if(!route.moment)return;
      if(!day||!m)return;
      if(day===route.moment.day&&h*3600+m*60===route.moment.seconds)return;
      if(!known(day))return;
      route.moment=momentOf(day,h*3600+m*60);wanted=5;app.routeChanged();
    });
    field.addEventListener('blur',()=>{if(!route.moment)return;if(date.value&&!known(date.value))app.toast(say('Aucun horaire pour cette date.'));write(route.moment);});
    // On a computer only the small icon of the field would open the picker.
    field.addEventListener('click',()=>{try{field.showPicker();}catch{}});
  }

  return {
    restorePlan(plan){
      Object.assign(route,plan);wanted=5;editingPlan=false;
      if(route.moment){write(route.moment);bound();}
    },
    tiles,choose,setRoute,toggleRoute,pop:celebrate,
    // The chosen hour as an address keeps it: D for a departure, A for an arrival. A journey keeps its own departure.
    whenOf(id=null){
      const write=(letter,day,seconds)=>letter+dateOf(day,seconds)+'T'+clock(seconds);
      if(id){const journey=journeys.get(id);return journey?write('D',journey.day,journey.departure):'';}
      return route.moment?write(route.mode==='arrive'?'A':'D',route.moment.day,route.moment.seconds):'';
    },
    setWhen(text=''){
      const [,letter,day,h,m]=text.match(/^([AD])(\d{4}-\d\d-\d\d)T([01]\d|2[0-3]):([0-5]\d)$/)??[];
      route.mode='now';route.moment=null;
      // A train of last night can still be on its way.
      const now=timeNow();if(!day||!known(day)||day<now.day&&offsetOf(now.day,day)+now.seconds-h*3600-m*60>4*3600)return;
      route.mode=letter==='A'?'arrive':'leave';route.moment=momentOf(day,h*3600+m*60);write(route.moment);bound();
    },
    drawHomeRoutes(){
      const items=homeRoutes(recent,routes,app.place);
      $('home-resume').hidden=!items.length;$('home-plan').hidden=Boolean(items.length);
      $('home-daily').hidden=Boolean(commute.home&&commute.work);
      fill($('home-routes'),items,routeKey,r=>({signature:titleOf(r),build:()=>button('',make('span','text',make('strong','',titleOf(r))),()=>{
        setRoute(r.from,r.to,r.via);route.mode='now';route.moment=null;app.open({name:'plan'});
      })}));
    },
    route:()=>route,stations:()=>stations,isStation:name=>stations.includes(name),
    toggleStation(name){return toggle(stations,name,v=>v,name);},
    savedAt:(train,at)=>saved.some(t=>trainKey(t)===trainKey({...train,at})),
    toggleTrain(train,at){
      let i=0;while(i<train.calls.length-3&&train.index.stations[train.calls[i]][0]!==at)i+=3;
      return toggle(saved,{line:train.line,number:train.number,at,to:train.destination,time:train.calls[i+2],label:''},trainKey,say('{0} de {1}',train.line,clock(train.calls[i+2])));
    },
    journey:id=>journeys.get(id),keepJourney:remember,expected:journey=>expect(journey,app.live()),train:key=>trains.get(key),keepTrain:train=>{trains.set(train.key,train);},
    drawPlan,drawJourney,drawFavourites,mark,
    drawCommute,daily,commute:()=>commute,
    forgetCommute(){return saveJourney('commute',{home:'',work:''});},
    // Where a guided journey stands, with what is known live.
    progress(journey,now){
      const e=expect(journey,app.live()),seconds=now.seconds+offsetOf(now.day,journey.day);
      return {problem:e.problem,over:seconds>=e.arrival,step:stepNow(e.problem?{initial:e.initial,trains:e.trains.slice(0,e.trains.indexOf(e.stuck)),problem:''}:e,seconds,+app.settings.get('notice'))};
    },
    leave(){editing=false;},
    // Another tab has changed the lists.
    reload(key){
      if(key==='railview-tiles'){tiles.reload();return;}
      if(key==='railview-recent'){loadRecent();return;}
      if(key==='railview-commute'){loadCommute();return;}
      editing=false;load();tiles.reload();
    },
    // Files the open pages still need, so that they stay in memory.
    files:()=>[...planners.values(),...runs.values()].flatMap(entry=>[...entry.files]),
    // The site was published again: numbers of the old files mean nothing in the new ones.
    // Journeys and trains already shown carry their own stations, so an open page goes on.
    forget(){recentCommute=[];extra=[];past=[];query='';planners.clear();answers.clear();runs.clear();},
    // Live questions of the open tab: the trains that leave soon, then the boards of the stations.
    jobs(view,now){
      const jobs=[],soon=(train,time,every)=>{const wait=time-now.seconds-offsetOf(now.day,train.day);if(train.number&&wait<2*3600&&train.calls.at(-1)-offsetOf(now.day,train.day)>now.seconds)jobs.push({id:'t'+train.key,train,every});};
      const board=(name,every)=>{const place=app.place(name);if(place?.number)jobs.push({id:'s'+place.number,station:place.number,every,past:12});};
      if(view.name==='journey')for(const leg of (view.journey??journeys.get(view.key))?.trains??[])soon(leg.train,leg.train.calls[leg.start+2],50);
      if(view.name==='plan'&&!tiles.active()&&route.from&&route.to){
        if(!route.moment)board(route.from,90);
        for(const journey of listed.slice(0,3))for(const leg of journey.trains)soon(leg.train,leg.train.calls[leg.start+2],150);
      }
      if(view.name==='favourites'){
        for(const t of saved){const next=runs.get(trainKey(t))?.next;if(next)soon(next.train,next.train.calls[next.start+2],90);}
        for(const name of new Set([...routes.map(r=>r.from),...stations].slice(0,12)))board(name,120);
      }
      return jobs;
    }
  };
}
