// The quay of the start page: the next train of one station, as it really looks, standing at the edge of the platform.
import {$,make,text} from './dom.js';
import {calm,count} from './motion.js';
import {clock,countdown,groupOf} from './trains.js';

export function createQuay({open,portrait}){
  const quay=$('quay'),stage=$('quay-train');
  let present=null,place='',moving=null,next=null,first=true;
  quay.addEventListener('click',()=>{if(present)open({name:'train',key:present.key,at:place});});
  function name(train,station,now){
    const late=Math.round((train.expected-train.time)/60),wait=countdown(train.expected-now.seconds),platform=train.platform?', voie\u00a0'+train.platform:'',still=present?.key!==train.key;
    present=train;place=station;
    text($('quay-line'),train.line);$('quay-line').className='pill '+groupOf(train.line);
    text($('quay-to'),train.destination);
    text($('quay-from'),'Prochain départ à '+station);
    $('quay-wait').className=wait==='maintenant'?'now':'';count($('quay-wait'),wait,still);
    const told=clock(train.time)+(late>0?'|'+clock(train.expected):'')+platform;
    if($('quay-time').told!==told){$('quay-time').told=told;$('quay-time').replaceChildren(...(late>0?[make('s','',clock(train.time)),' '+clock(train.expected)+platform]:[clock(train.time)+platform]));}
    quay.setAttribute('aria-label','Prochain départ à '+station+platform+'\u00a0: '+train.line+' pour '+train.destination+', '+(wait==='maintenant'?wait:'dans '+wait)+', départ '+clock(train.time)+(late>0?', attendu '+clock(train.expected):''));
  }
  function enter(train,station,now){
    stage.innerHTML=portrait(train);name(train,station,now);
    if(calm.matches)return;
    moving=stage.animate([{transform:'translateX(-140%)'},{transform:'none'}],{duration:1500,easing:'cubic-bezier(.12,.8,.2,1)',fill:'backwards',delay:first?450:0});
    const coming=moving;first=false;
    coming.finished.then(()=>{if(moving===coming)moving=null;},()=>{});
  }
  // Drawn again with every beat of the page. A train that has just left rolls out before the next one comes in.
  return {draw(train,station,now){
    next=train&&[train,station,now];quay.hidden=!train;
    if(!train){moving?.cancel();moving=null;present=null;stage.replaceChildren();return;}
    if(present?.key===train.key&&place===station){
      if(moving?.leaving){moving.cancel();moving=null;}
      name(train,station,now);return;
    }
    if(moving?.leaving&&place===station)return;
    const gone=present&&place===station?now.seconds-present.expected:-1;
    moving?.cancel();moving=null;
    if(gone<0||gone>10||calm.matches){enter(train,station,now);return;}
    const leaving=moving=stage.animate([{transform:'none'},{transform:'translateX(112%)'}],{duration:1100,easing:'cubic-bezier(.55,0,.9,.6)',fill:'forwards'});
    leaving.leaving=true;
    leaving.finished.then(()=>{if(moving!==leaving)return;moving=null;enter(...next);leaving.cancel();},()=>{});
  }};
}
