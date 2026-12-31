// How things move: one set of curves, pages that follow each other, glass that answers the finger.
// Everything here can be interrupted: a movement starts from what is on the screen.

// Fewer movements, as chosen in the settings.
export const calm={get matches(){return document.documentElement.dataset.motion==='reduced';}};
export const curves={out:'cubic-bezier(.23,1,.32,1)',move:'cubic-bezier(.32,.72,0,1)'};

export const motionTimes={fade:120,tab:160,row:180,star:200,value:220,sheet:240,page:260,sparks:380,drop:420,train:520};
// Finish transient effects when the tab disappears or the preference changes.
const moving=new Set();
export function animate(element,frames,timing){
  const move=element.animate(frames,timing),done=()=>moving.delete(move);
  moving.add(move);move.finished.then(done,done);
  return move;
}
function finish(){
  for(const move of moving)if(move.playState==='running')move.finish();
}
export function onScreen(element){
  if(document.hidden||!element?.isConnected)return false;
  const box=element.getBoundingClientRect();
  if(!box.width||!box.height||box.bottom<=0||box.top>=innerHeight||box.right<=0||box.left>=innerWidth)return false;
  const frame=element.closest('.scroller')?.getBoundingClientRect();
  return !frame||box.bottom>frame.top&&box.top<frame.bottom;
}

// Brings an element to its place. Caught on its way, it goes on from where it is.
const gliding=new WeakMap();
export function glide(element,from,{duration=motionTimes.value,easing=curves.move,delay=0}={}){
  const going=gliding.get(element);
  if(!onScreen(element)){going?.cancel();return;}
  if(going?.playState==='running'){
    const {opacity,transform}=getComputedStyle(element);from={opacity,transform};going.cancel();
  }
  if(calm.matches){
    if(from.opacity===undefined)return;
    from={opacity:from.opacity};
  }
  const to={opacity:1};if(from.transform)to.transform='none';
  const move=animate(element,[from,to],{duration:calm.matches?motionTimes.fade:duration,easing,delay:calm.matches?0:delay,fill:'backwards'});
  gliding.set(element,move);
  return move;
}

// Pages ------------------------------------------------------------------------------------
// The page that leaves stays under the new one for a moment. It is only a picture: it takes no tap and no place.
let last=null;
export function keepPage(page,scroller){
  if(calm.matches||!onScreen(page))return;
  const {top,left}=page.getBoundingClientRect(),width=page.offsetWidth,shift=scroller.scrollTop;
  last={page,scroller,top,left,width,shift};
  page.classList.add('gone');page.inert=true;
}
export function dropPage(next){
  if(!last)return;
  const current=last.page===next&&last.move?.playState==='running'?getComputedStyle(next):null;
  const from=current?{opacity:current.opacity,transform:current.transform}:null;
  const {page,move}=last;last=null;move?.cancel();
  page.classList.remove('gone');page.inert=false;page.style.cssText='';
  if(move)page.hidden=true;
  return from;
}
// Reverse an unfinished entrance from its current pixels.
export function leavePage({x=0,row=null,duration=motionTimes.tab}={}){
  if(!last)return;
  const {page,scroller,top,left,width,shift}=last,own=last;
  page.style.cssText=`top:0;left:0;width:${width}px;max-height:${scroller.clientHeight+shift}px`;
  const now=page.getBoundingClientRect();
  page.style.top=top-now.top+'px';page.style.left=left-now.left+'px';
  const back=row&&onScreen(row);
  const {opacity,transform}=getComputedStyle(page);
  gliding.get(page)?.cancel();
  const dest=back?row.getBoundingClientRect():null,source=back?page.getBoundingClientRect():null;
  const end=back?`translate(${dest.left-source.left}px,${dest.top-source.top}px) scale(.96)`:`translateX(${x}px)`;
  own.move=animate(page,[{opacity,transform},{opacity:0,transform:end}],{duration:back?motionTimes.page:duration,easing:back?curves.move:curves.out,fill:'forwards'});
  own.move.finished.then(()=>{if(last===own)dropPage();},()=>{});
}
// What changes inside a page ----------------------------------------------------------------
// Rows and blocks slide to their new place, what is new comes up softly, what goes fades where it was.
// Only what really moved is touched, so a refresh in the middle of a movement does not disturb it.
const parts=':scope>*,:scope>[id$=-block]>*,:scope>#formation>*',sliding=new WeakMap();
export function vanish(element,box,holder,copy){
  if(document.hidden||box.bottom<=0||box.top>=innerHeight||!box.height)return;
  copy??=element.cloneNode(true);
  const {top,left}=holder.getBoundingClientRect();
  for(const part of [copy,...copy.querySelectorAll('[id]')])part.removeAttribute('id');
  copy.classList.add('ghost');copy.inert=true;copy.hidden=false;copy.setAttribute('aria-hidden','true');
  Object.assign(copy.style,{top:box.top-top-holder.clientTop+'px',left:box.left-left-holder.clientLeft+'px',width:box.width+'px',height:box.height+'px'});
  holder.append(copy);
  animate(copy,[{opacity:1},{opacity:0}],{duration:motionTimes.tab,easing:curves.out,fill:'forwards'}).finished.then(()=>copy.remove(),()=>copy.remove());
}
let pending=null;
export function beforeRows(list){
  if(pending?.page.contains(list))pending.start();
}
export function reflow(page,change,onRows=false){
  if(calm.matches||document.hidden)return change();
  // Periodic updates often change only a clock. Wait for the first row edit.
  const previous=pending;
  let finish;
  const start=()=>{pending=null;finish=measure(page,onRows);};
  if(onRows)pending={page,start};else start();
  try{change();}finally{pending=previous;}
  finish?.();
}
function measure(page,onRows){
  if(!page.offsetParent)return;
  const frame=page.parentElement.getBoundingClientRect(),from=Math.max(0,frame.top),to=Math.min(globalThis.innerHeight??frame.bottom,frame.bottom);
  const seen=box=>box.height>0&&box.top<to&&box.top+box.height>from;
  function snapshot(){
    const boxes=new Map();
    for(const element of page.querySelectorAll(parts))if(!element.closest('.ghost'))boxes.set(element,element.getBoundingClientRect());
    for(const list of page.querySelectorAll('.rows,.cards,.stops,.legs')){
      if(list.closest('.ghost')||!seen(list.getBoundingClientRect()))continue;
      // Rows have variable heights. Find the onScreen range without reading every stop.
      const rows=list.children;
      let low=0,high=rows.length;
      while(low<high){
        const mid=(low+high)>>1;
        if(rows[mid].getBoundingClientRect().bottom<from-80)low=mid+1;else high=mid;
      }
      for(let i=low;i<rows.length;i++){
        const box=rows[i].getBoundingClientRect();
        if(box.top>to+80)break;
        boxes.set(rows[i],box);
      }
    }
    return boxes;
  }
  // Further than a screen away is not a slide any more: it fades there and comes up here.
  const far=(before,box)=>Math.abs(before.top-box.top)>to-from;
  const old=snapshot(),rows=new Map();
  for(const [element,box] of old)box.list=element.parentElement;
  for(const [element,{list}] of old)if(element.rowKey!==undefined){if(!rows.has(list))rows.set(list,new Map());rows.get(list).set(element.rowKey,element);}
  return ()=>{
    const boxes=snapshot(),shifts=new Map(),fresh=new Set(),counts=new Map(),replaced=new Set();
    const above=element=>{let sum=0;for(let up=element.parentElement;up&&up!==page;up=up.parentElement)sum+=shifts.get(up)??0;return sum;};
    for(const [element,box] of boxes){
      if(!box.height)continue;
      const twin=old.has(element)?element:rows.get(element.parentElement)?.get(element.rowKey),before=old.get(twin);
      // A rebuilt row already paints the new values in the old row's place.
      if(twin&&twin!==element&&!far(before,box))replaced.add(twin);
      if(!before?.height||far(before,box)&&element.rowKey!==undefined){
        // New: only the outermost part comes up. The first journeys have their own wave.
        if(fresh.has(element.parentElement)){fresh.add(element);continue;}
        fresh.add(element);
        if(!seen(box)||element.wave?.playState==='running'||element.matches('.empty,.welcome,#plan-again')||onRows)continue;
        const order=counts.get(element.parentElement)??0;counts.set(element.parentElement,order+1);
        arrive(element,order);
        continue;
      }
      const by=before.top-box.top-above(element);
      if(Math.abs(by)>.5&&(seen(before)||seen(box))){
        // Caught on its way, it goes on from where it is.
        const going=sliding.get(twin),rest=twin===element&&going?.playState==='running'?new DOMMatrixReadOnly(getComputedStyle(twin).transform).m42:0;
        going?.cancel();shifts.set(element,by);
        if(seen(box))sliding.set(element,animate(element,[{transform:`translateY(${by+rest}px)`},{transform:'none'}],{duration:motionTimes.value,easing:curves.move}));
      }
    }
    // What has gone: the rows of a list together, on the ground of that list.
    if(onRows)return;
    const gone=new Map();
    for(const [element,box] of old){
      if(replaced.has(element))continue;
      const place=boxes.get(element);
      if(element.matches?.('.empty,.welcome,#plan-again')||!seen(box)||place?.height&&(element.rowKey===undefined||!far(box,place)))continue;
      if([...old.keys()].some(other=>other!==element&&other.contains(element)&&!boxes.get(other)?.height&&other.isConnected))continue;
      if(element.isConnected&&!place?.height){vanish(element,box,page);continue;}
      if(!old.get(box.list)?.height)continue;
      gone.set(box.list,[...gone.get(box.list)??[],[element,box]]);
    }
    for(const [list,lost] of gone){
      const box=old.get(list),copy=list.cloneNode(false);
      for(const [item,place] of lost){const row=item.isConnected?item.cloneNode(true):item;row.style.cssText=`top:${place.top-box.top}px;height:${place.height}px`;copy.append(row);}
      vanish(list,box,page,copy);
    }
  };
}
export function arrive(element,index){
  return glide(element,{opacity:0,transform:'translateY(6px)'},{duration:motionTimes.row,delay:20*Math.min(index,2),easing:curves.out});
}

// A small button comes and goes with a little spring.
export function popIn(element,on){
  const show=on&&element.hidden;element.hidden=!on;
  if(show)glide(element,{opacity:0,transform:'scale(.85)'},{duration:motionTimes.row,easing:curves.out});
}

export function celebrate(button,added){
  const star=button.querySelector('svg');
  button.querySelector('.sparks')?.remove();
  // A failed save leaves the button in its old state.
  if(button.getAttribute('aria-pressed')===String(added)||!onScreen(star))return;
  const start=star.pulse?.playState==='running'?getComputedStyle(star).transform:'scale(.88)';
  star.pulse?.cancel();
  if(!added||calm.matches){glide(star,{opacity:.35},{duration:motionTimes.fade});return;}
  gliding.get(star)?.cancel();
  star.pulse=animate(star,[{transform:start},{transform:'scale(1.08)',offset:.45},{transform:'none'}],{duration:motionTimes.star,easing:curves.out});
  if(document.documentElement.dataset.glass==='plain')return;
  const sparks=document.createElement('i'),done=()=>sparks.remove();sparks.className='sparks';button.append(sparks);
  animate(sparks,[{transform:'scale(.65)',opacity:0},{transform:'scale(.92)',opacity:1,offset:.28},{transform:'scale(1.04)',opacity:0}],{duration:motionTimes.sparks,easing:curves.out}).finished.then(done,done);
}

// The top lags behind the sides so the drop stretches as it rises.
export function drop({left,top,right,bottom},width,height,x){
  const edge=(from,to,begin,length)=>{const t=Math.max(0,Math.min(1,(x-begin)/length));return from+(to-from)*(1-(1-t)**2.6);},wide=60+width*.08,high=60+height*.08;
  const l=edge(left,-wide,.04,.66),r=edge(right,width+wide,.04,.66),t=edge(top,-high,0,.96),b=edge(bottom,height+high,0,.74);
  return [l,t,r,b];
}
// `from` is the box of the button. Resolves to true when the screen ended in its button, to false when it is in place.
// Turned round on its way, it goes back from where it is.
const pouring=new WeakMap();
export async function pour(screen,tint,from,back=false){
  let state=pouring.get(screen);
  if(state){if(state.back!==back){state.back=back;state.rate*=-1;for(const move of state.moves)move.updatePlaybackRate(state.rate*1.4);}}
  else{
    const moves=[];
    const timing={duration:motionTimes.drop,direction:back?'reverse':'normal',fill:'both'};
    if(!from||calm.matches||document.hidden||document.documentElement.dataset.glass==='plain'){
      moves.push(animate(screen,[{opacity:0},{opacity:1}],{...timing,duration:document.hidden?0:motionTimes.fade,easing:curves.out}));
    }else{
      // Only the rounded layer stretches. Type stays at its natural size.
      tint.hidden=false;screen.classList.add('pouring');
      const steps=Array.from({length:25},(_,i)=>{
        const [l,t,r,b]=drop(from,innerWidth,innerHeight,i/24);
        return {transform:`translate(${l}px,${t}px) scale(${(r-l)/innerWidth},${(b-t)/innerHeight})`};
      });
      moves.push(animate(tint,steps,timing));
      for(const part of screen.children)if(part!==tint&&onScreen(part))moves.push(animate(part,[
        {opacity:0,transform:'translateY(12px)'},{opacity:0,offset:.25,easing:curves.move},{opacity:1,transform:'none'}],timing));
    }
    pouring.set(screen,state={moves,back,rate:1});
  }
  await Promise.all(state.moves.map(move=>move.finished.catch(()=>{})));
  // A cancelled exit must not close a dialog that has since reopened.
  if(pouring.get(screen)!==state)return false;
  if(!state.back)settle(screen,tint);
  return state.back;
}
export function settle(screen,tint){for(const move of pouring.get(screen)?.moves??[])move.cancel();pouring.delete(screen);tint.hidden=true;screen.classList.remove('pouring');}

// Only the new value participates in layout.
export function value(element,next){
  const old=element.textContent;
  if(old===next)return;
  if(/\d/.test(old)&&/\d/.test(next))return count(element,next);
  element.textContent=next;
  if(old&&next)glide(element,{opacity:.25},{duration:motionTimes.value,easing:curves.out});
}

export function dismisses(dx,dy,width){
  return Math.abs(dx)>=Math.min(80,width*.3)&&Math.abs(dx)>Math.abs(dy);
}
export function swipeToast(box,hide){
  let drag=null,exit=null;
  function reset(){
    exit?.cancel();exit=null;
    if(drag&&box.hasPointerCapture(drag.id))box.releasePointerCapture(drag.id);
    drag=null;box.classList.remove('swiping');box.style.transform='';box.style.opacity='';
  }
  box.addEventListener('pointerdown',event=>{
    if(event.button||!event.isPrimary||!box.classList.contains('on'))return;
    drag={id:event.pointerId,x:event.clientX,y:event.clientY,width:box.offsetWidth};
  });
  box.addEventListener('pointermove',event=>{
    if(event.pointerId!==drag?.id)return;
    const dx=event.clientX-drag.x;
    // Leave an ordinary tap on Undo alone.
    if(!drag.sliding){
      if(Math.abs(dx)<8||Math.abs(dx)<Math.abs(event.clientY-drag.y))return;
      box.setPointerCapture(drag.id);drag.sliding=true;box.classList.add('swiping');
    }
    if(!calm.matches)box.style.transform=`translateX(calc(-50% + ${dx}px))`;
    box.style.opacity=Math.max(.15,1-Math.abs(dx)/drag.width);
  });
  box.addEventListener('pointerup',event=>{
    if(event.pointerId!==drag?.id)return;
    const dx=event.clientX-drag.x;
    if(!drag.sliding||!dismisses(dx,event.clientY-drag.y,drag.width)){reset();return;}
    const {opacity,transform}=getComputedStyle(box);
    hide();
    const end=calm.matches?transform:`translateX(calc(-50% + ${dx+Math.sign(dx)*48}px))`;
    exit=animate(box,[{opacity,transform},{opacity:0,transform:end}],{duration:motionTimes.tab,easing:curves.out,fill:'forwards'});
    const own=exit,done=()=>{if(exit===own){exit.cancel();exit=null;}};
    own.finished.then(done,done);
  });
  for(const type of ['pointercancel','lostpointercapture'])box.addEventListener(type,event=>{if(event.pointerId===drag?.id&&(type==='pointercancel'||event.target===box))reset();});
  // A mouse can leave before the swipe captures it.
  addEventListener('pointerup',event=>{if(drag&&event.pointerId===drag.id&&!drag.sliding)reset();});
  addEventListener('blur',reset);
  return reset;
}

// A figure turns like on a station board: only the digits that change move, up when it grows, down when it falls.
// The text of the page is the new value at once; the old digit is only drawn.
const amount=value=>Number(value.replace(/\D/g,''));
export function count(element,value,still=false,before=element.textContent){
  if(before===value)return;
  if(still||calm.matches||document.hidden||!before||!/\d/.test(before)||!/\d/.test(value)||!onScreen(element)){element.turning=null;element.textContent=value;return;}
  const way=amount(value)>=amount(before)?1:-1,old=element.turning??new Map(),turning=element.turning=new Map(),nodes=[],timing={duration:motionTimes.value,easing:curves.out};
  [...value].forEach((char,i)=>{
    const place=value.length-i,was=before[before.length-place]??'',going=old.get(place)?.isConnected?old.get(place):null;
    // A digit on its way that keeps its value goes on; any other one starts from where it is.
    if(char===was&&going){nodes.push(going);turning.set(place,going);return;}
    if(char===was||!/\d/.test(char)){nodes.push(char);return;}
    const {opacity,transform}=going?getComputedStyle(going.firstChild):{opacity:1,transform:'none'};
    const digit=document.createElement('rv-digit'),fresh=document.createElement('rv-new'),gone=document.createElement('rv-old');
    fresh.textContent=char;gone.dataset.old=/\d/.test(was)?was:'';digit.append(fresh,gone);
    animate(fresh,[{opacity:0,transform:`translateY(${way*62}%)`},{opacity:1,transform:'none'}],timing);
    animate(gone,[{opacity,transform},{opacity:0,transform:`translateY(${way*-62}%)`}],{...timing,fill:'forwards'});
    nodes.push(digit);turning.set(place,digit);
  });
  element.replaceChildren(...nodes);
  Promise.allSettled([...turning.values()].flatMap(digit=>digit.getAnimations({subtree:true}).map(move=>move.finished))).then(()=>{
    if(element.turning!==turning)return;
    element.turning=null;if(element.textContent===value)element.textContent=value;
  });
}

// A round button opens to say its name, then folds back to its picture. A mouse or the keyboard opens it again (see the styles).
const folding=new WeakMap();
export function sayName(key,time=2600){
  clearTimeout(folding.get(key));measureName(key);
  key.classList.add('said');
  folding.set(key,setTimeout(()=>key.classList.remove('said'),time));
}
export function measureName(key){const name=key.querySelector('.name');name.style.setProperty('--room',name.scrollWidth+'px');}

// Commit the new width once. The old visual width survives in the first scale.
export function slideThumb(thumb,left,width,instant){
  const target=`translateX(${left}px)`;
  if(!instant&&thumb.style.transform===target&&thumb.style.width===width+'px')return;
  const travel=!instant&&!calm.matches&&onScreen(thumb),matrix=travel?new DOMMatrixReadOnly(getComputedStyle(thumb).transform):null;
  const old=travel?thumb.offsetWidth:0;
  thumb.slide?.cancel();thumb.style.width=width+'px';thumb.style.transform=target;
  if(travel)thumb.slide=animate(thumb,[{transform:`translateX(${matrix.e}px) scaleX(${matrix.a*old/width})`},{transform:target}],{duration:motionTimes.row,easing:curves.move});
}

// Touch ------------------------------------------------------------------------------------
// Pressed glass swells a little and lights up under the finger. A quick tap still shows it.
export function answerTouch(){
  for(const key of ['tab','row','value'])document.documentElement.style.setProperty('--'+key+'-time',motionTimes[key]+'ms');
  document.addEventListener('visibilitychange',()=>{if(document.hidden)finish();});
  new MutationObserver(()=>{if(calm.matches)finish();}).observe(document.documentElement,{attributes:true,attributeFilter:['data-motion']});
  let held=null,pressed=null;
  const release=()=>{
    pressed?.classList.remove('pressed');pressed=null;
    if(!held)return;
    const {glass,light,since}=held;held=null;
    setTimeout(()=>{
      if(held?.glass!==glass)glass?.classList.remove('held');
      if(!onScreen(light)){light.remove();return;}
      animate(light,[{opacity:getComputedStyle(light).opacity},{opacity:0}],{duration:motionTimes.tab,easing:curves.out,fill:'forwards'}).finished.then(()=>light.remove(),()=>light.remove());
    },Math.max(0,90-(performance.now()-since)));
  };
  addEventListener('pointerdown',({target,clientX,clientY,button})=>{
    release();
    if(button||calm.matches||document.hidden)return;
    pressed=target.closest?.('.tile,.switches button,.summary button,.segments button');
    if(pressed&&!pressed.disabled)pressed.classList.add('pressed');
    const key=target.closest?.('.tool,.tabs button,.main-action,.quiet,.icon,.segments button');
    if(!key||key.disabled)return;
    const glass=key.closest('.cluster,.tabs'),{left,top}=key.getBoundingClientRect(),light=document.createElement('u');
    light.className='light';light.style.setProperty('--x',clientX-left+'px');light.style.setProperty('--y',clientY-top+'px');
    if(glass){const box=glass.getBoundingClientRect();glass.style.transformOrigin=`${clientX-box.left}px ${clientY-box.top}px`;glass.classList.add('held');}
    key.append(light);animate(light,[{opacity:0},{opacity:1}],{duration:90,easing:curves.out});
    held={glass,light,since:performance.now()};
  },{passive:true});
  for(const type of ['pointerup','pointercancel','blur'])addEventListener(type,release,{passive:true});
}
