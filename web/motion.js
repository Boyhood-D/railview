// How things move: one set of curves, pages that follow each other, glass that answers the finger.
// Everything here can be interrupted: a movement starts from what is on the screen.

// Fewer movements, as chosen in the settings or, without a choice, as the device asks.
export const calm={get matches(){return document.documentElement.dataset.motion==='reduced';}};
const spring=globalThis.CSS?.supports?.('transition-timing-function','linear(0,1)')?'linear(0,.103,.311,.526,.705,.836,.922,.974,1.001,1.012,1.015,1.014,1.01,1.007,1.004,1.002,1.001,1)':'cubic-bezier(.3,1.25,.4,1)';
export const curves={out:'cubic-bezier(.23,1,.32,1)',move:'cubic-bezier(.32,.72,0,1)',spring};

// Brings an element to its place. Caught on its way, it goes on from where it is.
const gliding=new WeakMap();
export function glide(element,from,{duration=380,easing=curves.move,delay=0}={}){
  if(calm.matches)from={opacity:from.opacity??1};
  const going=gliding.get(element);
  if(going?.playState==='running'){const {opacity,transform}=getComputedStyle(element);from={...from,opacity,transform};going.cancel();}
  const to={opacity:1};if(from.transform)to.transform='none';
  const move=element.animate([from,to],{duration:calm.matches?120:duration,easing,delay:calm.matches?0:delay,fill:'backwards'});
  gliding.set(element,move);
  return move;
}

// Pages ------------------------------------------------------------------------------------
// The page that leaves stays under the new one for a moment. It is only a picture: it takes no tap and no place.
let last=null;
export function keepPage(page,scroller){
  dropPage();
  if(calm.matches||!page||page.hidden)return;
  const {top,left,width}=page.getBoundingClientRect(),shift=scroller.scrollTop;
  last={page,scroller,top,left,width,shift};
  page.classList.add('gone');page.inert=true;
}
export function dropPage(){
  if(!last)return;
  const {page,moves}=last;last=null;
  for(const move of moves??[])move.cancel();
  page.classList.remove('gone');page.inert=false;page.style.cssText='';
  if(page.done)page.hidden=true;
  page.done=false;
}
// `shape` is where it goes: a direction, or the row that its coloured card returns to.
export function leavePage({x=0,row=null,card=null}={}){
  if(!last)return;
  const {page,scroller,top,left,width,shift}=last,own=last;
  page.done=true;
  page.style.cssText=`top:0;left:0;width:${width}px;max-height:${scroller.clientHeight+shift}px`;
  const now=page.getBoundingClientRect();
  page.style.top=top-now.top+'px';page.style.left=left-now.left+'px';
  const quick={duration:170,easing:'ease-out',fill:'forwards'},moves=own.moves=[];
  if(row&&card){
    const from=card.getBoundingClientRect(),to=row.getBoundingClientRect(),cut=Math.max(0,from.height-to.height);
    for(const part of page.children)if(!part.contains(card))moves.push(part.animate([{opacity:1},{opacity:0}],quick));
    moves.push(card.animate([
      {transform:'none',clipPath:'inset(0 0 0 round 26px)',opacity:1},{opacity:1,offset:.45},
      {transform:`translateY(${to.top-from.top}px)`,clipPath:`inset(0 0 ${cut}px round 22px)`,opacity:0}],{duration:360,easing:curves.move,fill:'forwards'}));
    glide(row,{opacity:0},{duration:200,delay:140});
  }else moves.push(page.animate([{opacity:1,transform:'none'},{opacity:0,transform:x?`translateX(${x}px)`:'scale(.985)'}],quick));
  Promise.all(moves.map(m=>m.finished)).then(()=>{if(last===own)dropPage();},()=>{});
}
// What appears in the middle of a page pushes the rest down softly.
export function unfold(element,open){
  if(element.hidden!==open)return;
  const height=()=>element.offsetHeight+parseFloat(getComputedStyle(element).marginBottom),before=open?0:height();
  element.hidden=!open;
  if(calm.matches||!element.parentElement.offsetHeight)return;
  const by=before-(open?height():0);
  if(open)glide(element,{opacity:0,transform:'translateY(-12px) scale(.97)'},{duration:420,easing:curves.spring});
  for(let next=element.nextElementSibling;next;next=next.nextElementSibling)if(!next.hidden)next.animate([{transform:`translateY(${by}px)`},{transform:'none'}],{duration:380,easing:curves.move});
}

// Liquid thumb -----------------------------------------------------------------------------
// Its two sides are two springs. The one in front leaves first, so it stretches on its way and gathers on arrival.
export function slideThumb(thumb,left,width,instant){
  const goal=[left,left+width],place=()=>{
    const [a,b]=thumb.sides,stretch=Math.max(0,b-a-width);
    thumb.style.width=Math.max(8,b-a)+'px';thumb.style.transform=`translateX(${a}px) scaleY(${1-Math.min(.14,stretch/width*.2)})`;
  };
  if(instant||calm.matches||!thumb.sides){cancelAnimationFrame(thumb.frame);thumb.frame=0;thumb.goal=goal;thumb.sides=[...goal];thumb.speeds=[0,0];place();return;}
  if(thumb.goal?.[0]===goal[0]&&thumb.goal[1]===goal[1])return;
  thumb.goal=goal;thumb.front=goal[0]+goal[1]>thumb.sides[0]+thumb.sides[1]?1:0;
  if(thumb.frame)return;
  let time=performance.now();
  const step=now=>{
    let rest=Math.min(.05,Math.max(0,(now-time)/1000)),still=true;time=now;
    for(;rest>0;rest-=.004){
      const dt=Math.min(.004,rest);
      for(const side of [0,1]){
        const pull=(2*Math.PI/(side===thumb.front?.26:.4))**2;
        thumb.speeds[side]+=(pull*(thumb.goal[side]-thumb.sides[side])-2*.86*Math.sqrt(pull)*thumb.speeds[side])*dt;
        thumb.sides[side]+=thumb.speeds[side]*dt;
      }
    }
    for(const side of [0,1])if(Math.abs(thumb.goal[side]-thumb.sides[side])>.3||Math.abs(thumb.speeds[side])>8)still=false;
    if(still){thumb.sides=[...thumb.goal];thumb.speeds=[0,0];thumb.frame=0;}else thumb.frame=requestAnimationFrame(step);
    place();
  };
  thumb.frame=requestAnimationFrame(step);
}

// Touch ------------------------------------------------------------------------------------
// Pressed glass swells a little and lights up under the finger. A quick tap still shows it.
export function answerTouch(){
  let held=null;
  const release=()=>{
    if(!held)return;
    const {glass,light,since}=held;held=null;
    setTimeout(()=>{
      glass?.classList.remove('held');
      light.animate([{opacity:getComputedStyle(light).opacity},{opacity:0}],{duration:460,easing:'ease-out',fill:'forwards'}).finished.then(()=>light.remove(),()=>light.remove());
    },Math.max(0,130-(performance.now()-since)));
  };
  addEventListener('pointerdown',({target,clientX,clientY,button})=>{
    release();
    const key=button?null:target.closest?.('.tool,.tabs button,.main-action,.quiet,.icon,.segments button');
    if(!key||key.disabled||calm.matches)return;
    const glass=key.closest('.cluster,.tabs'),{left,top}=key.getBoundingClientRect(),light=document.createElement('u');
    light.className='light';light.style.setProperty('--x',clientX-left+'px');light.style.setProperty('--y',clientY-top+'px');
    if(glass){const box=glass.getBoundingClientRect();glass.style.transformOrigin=`${clientX-box.left}px ${clientY-box.top}px`;glass.classList.add('held');}
    key.append(light);light.animate([{opacity:0},{opacity:1}],{duration:90,easing:'ease-out'});
    held={glass,light,since:performance.now()};
  },{passive:true});
  for(const type of ['pointerup','pointercancel','blur'])addEventListener(type,release,{passive:true});
}
