// How things move: one set of curves, pages that follow each other, glass that answers the finger.
// Everything here can be interrupted: a movement starts from what is on the screen.

// Fewer movements, as chosen in the settings.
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
// What changes inside a page ----------------------------------------------------------------
// Rows and blocks slide to their new place, what is new comes up softly, what goes fades where it was.
// Only what really moved is touched, so a refresh in the middle of a movement does not disturb it.
const parts=':scope>*,:scope>[id$=-block]>*,:scope>#formation>*,.rows>li,.cards>li,.stops>li,.legs>li',sliding=new WeakMap();
export function vanish(element,box,holder,copy=element.cloneNode(true)){
  const {top,left}=holder.getBoundingClientRect();
  for(const part of [copy,...copy.querySelectorAll('[id]')])part.removeAttribute('id');
  copy.classList.add('ghost');copy.inert=true;copy.hidden=false;copy.setAttribute('aria-hidden','true');
  Object.assign(copy.style,{top:box.top-top-holder.clientTop+'px',left:box.left-left-holder.clientLeft+'px',width:box.width+'px',height:box.height+'px'});
  holder.append(copy);
  copy.animate([{opacity:1},{opacity:0}],{duration:190,easing:'ease-out',fill:'forwards'}).finished.then(()=>copy.remove(),()=>copy.remove());
}
export function reflow(page,change){
  if(calm.matches||!page.offsetParent)return change();
  const boxOf=element=>{const {top,left,width,height}=element.getBoundingClientRect();return {top,left,width,height};};
  const all=()=>[...page.querySelectorAll(parts)].filter(element=>!element.closest('.ghost'));
  const {top:from,bottom:to}=page.parentElement.getBoundingClientRect(),seen=box=>box.height>0&&box.top<to&&box.top+box.height>from;
  // Further than a screen away is not a slide any more: it fades there and comes up here.
  const far=(before,box)=>Math.abs(before.top-box.top)>to-from;
  const old=new Map(all().map(element=>[element,Object.assign(boxOf(element),{list:element.parentElement})])),rows=new Map();
  for(const [element,{list}] of old)if(element.rowKey!==undefined){if(!rows.has(list))rows.set(list,new Map());rows.get(list).set(element.rowKey,element);}
  change();
  const now=all(),boxes=new Map(now.map(element=>[element,boxOf(element)])),shifts=new Map(),fresh=new Set(),counts=new Map();
  const above=element=>{let sum=0;for(let up=element.parentElement;up&&up!==page;up=up.parentElement)sum+=shifts.get(up)??0;return sum;};
  for(const element of now){
    const box=boxes.get(element);
    if(!box.height)continue;
    const twin=old.has(element)?element:rows.get(element.parentElement)?.get(element.rowKey),before=old.get(twin);
    if(!before?.height||far(before,box)&&element.rowKey!==undefined){
      // New: only the outermost part comes up. The first journeys have their own wave.
      if(fresh.has(element.parentElement)){fresh.add(element);continue;}
      fresh.add(element);
      if(!seen(box)||element.wave?.playState==='running')continue;
      const order=counts.get(element.parentElement)??0;counts.set(element.parentElement,order+1);
      glide(element,{opacity:0,transform:'translateY(12px) scale(.985)'},{duration:360,easing:curves.out,delay:40+22*Math.min(order,7)});
      continue;
    }
    const by=before.top-box.top-above(element);
    if(Math.abs(by)>.5&&(seen(before)||seen(box))){
      // Caught on its way, it goes on from where it is.
      const going=sliding.get(twin),rest=going?.playState==='running'?parseFloat(getComputedStyle(twin).translate.split(' ')[1])||0:0,start=Math.max(from-to,Math.min(to-from,by))+rest;
      going?.cancel();shifts.set(element,by);
      sliding.set(element,element.animate([{translate:`0 ${start}px`},{translate:'0 0'}],{duration:380,easing:curves.move}));
    }
    if(twin!==element&&element.wave?.playState!=='running'&&(box.height!==before.height||element.firstElementChild?.className!==twin.firstElementChild?.className))glide(element,{opacity:0},{duration:260});
    // A list that grows opens downwards.
    if(box.height-before.height>8&&element.matches('.rows:not(.journeys),.stops,.legs'))element.animate([{clipPath:`inset(0 0 ${box.height-before.height}px round 22px)`},{clipPath:'inset(0 round 22px)'}],{duration:380,easing:curves.move});
  }
  // What has gone: the rows of a list together, on the ground of that list.
  const gone=new Map();
  for(const [element,box] of old){
    const place=boxes.get(element);
    if(!seen(box)||place?.height&&(element.rowKey===undefined||!far(box,place)))continue;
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
}
// A small button comes and goes with a little spring.
export function popIn(element,on){
  if(on&&element.hidden)glide(element,{opacity:0,transform:'scale(.7)'},{duration:420,easing:curves.spring});
  element.hidden=!on;
}

// A star that was just filled turns into its place and throws a few sparks; the tab where it is kept answers.
// Everything lasts less than a second, moves without a new layout, and leaves nothing behind.
export function celebrate(button,tab){
  if(calm.matches||document.hidden||!button.offsetWidth)return;
  button.querySelector('svg').animate([{transform:'rotate(-72deg) scale(.3)'},{transform:'rotate(8deg) scale(1.32)',offset:.45},{transform:'none'}],{duration:620,easing:curves.out});
  // A device that is late only turns the star.
  if(document.documentElement.dataset.glass==='plain')return;
  // The eight sparks are one drawing: a single layer for the graphics card.
  button.querySelector('.sparks')?.remove();
  const sparks=document.createElement('i'),done=()=>sparks.remove();sparks.className='sparks';button.append(sparks);
  sparks.animate([{transform:'scale(.55)',opacity:0},{transform:'scale(.92)',opacity:1,offset:.4},{transform:'scale(1.04)',opacity:0}],{duration:520,delay:130,easing:'ease-out',fill:'both'}).finished.then(done,done);
  tab?.animate([{transform:'none'},{transform:'translateY(-5px) scale(1.18)',offset:.4},{transform:'none'}],{duration:460,delay:360,easing:'ease-out'});
}

// A screen that pours out of the button that opens it, and back into it. Each edge leaves at its own pace, and four curves without
// a fold join them, so the button swells into a drop, then fills the screen. The outline is worked out once; the browser draws between its steps.
export function drop({left,top,right,bottom,radius},width,height,x){
  const edge=(from,to,begin,length)=>{const t=Math.max(0,Math.min(1,(x-begin)/length));return from+(to-from)*(1-(1-t)**2.6);},wide=60+width*.08,high=60+height*.08;
  const l=edge(left,-wide,.04,.66),r=edge(right,width+wide,.04,.66),t=edge(top,-high,0,.96),b=edge(bottom,height+high,0,.74);
  // How square a corner is: as round as the button, then as a drop, and nearly square at the end, when it is out of sight.
  const swell=Math.sin(Math.PI*Math.min(1,x*1.25))**.7,full=Math.max(0,(x-.4)/.6),square=side=>{const start=1-.45*Math.min(1,2*radius/side);return start+(.6-start)*(x<.4?swell:1)+(1-.6)*full;},h=square(right-left),v=square(bottom-top);
  // The widest places stay near the button for a while: the drop is heavier there.
  const mx=(l+r)/2,rest=(top+bottom)/2,my=(t+b)/2+(rest-(t+b)/2)*.45*swell,n=value=>value.toFixed(1),turn=(...points)=>'C'+points.map(n).join(' ');
  return `path("M${n(mx)} ${n(t)} ${turn(mx+(r-mx)*h,t,r,my-(my-t)*v,r,my)} ${turn(r,my+(b-my)*v,mx+(r-mx)*h,b,mx,b)} ${turn(mx-(mx-l)*h,b,l,my+(b-my)*v,l,my)} ${turn(l,my-(my-t)*v,mx-(mx-l)*h,t,mx,t)} Z")`;
}
// `from` is the box of the button. Resolves to true when the screen ended in its button, to false when it is in place.
// Turned round on its way, it goes back from where it is.
const pouring=new WeakMap();
export async function pour(screen,tint,from,back=false){
  let state=pouring.get(screen);
  if(state){if(state.back!==back){state.back=back;state.rate*=-1;for(const move of state.moves)move.updatePlaybackRate(state.rate*1.4);}}
  else{
    const moves=[];
    if(!from||calm.matches||document.documentElement.dataset.glass==='plain')moves.push(screen.animate([{opacity:0},{opacity:1}],{duration:170,direction:back?'reverse':'normal',easing:'ease-out',fill:'both'}));
    else{
      const steps=Array.from({length:25},(_,i)=>({clipPath:drop(from,innerWidth,innerHeight,i/24)})),timing={duration:back?480:800,direction:back?'reverse':'normal',fill:'both'};
      tint.hidden=false;
      moves.push(screen.animate(steps,timing),tint.animate([{opacity:1},{opacity:0,offset:.24},{opacity:0}],timing));
      // What there is to read comes once there is room for it, one part after the other.
      [...screen.children].filter(part=>part!==tint).forEach((part,i)=>moves.push(back?part.animate([{opacity:1},{opacity:0}],{duration:130,easing:'ease-out',fill:'both'})
        :part.animate([{opacity:0,transform:'translateY(26px) scale(.94)'},{opacity:1,offset:.5},{opacity:1,transform:'none'}],{duration:560,delay:230+i*60,easing:curves.spring,fill:'both'})));
    }
    pouring.set(screen,state={moves,back,rate:1});
  }
  await Promise.all(state.moves.map(move=>move.finished.catch(()=>{})));
  if(pouring.get(screen)===state&&!state.back)settle(screen,tint);
  return state.back;
}
export function settle(screen,tint){for(const move of pouring.get(screen)?.moves??[])move.cancel();pouring.delete(screen);tint.hidden=true;}

// A figure turns like on a station board: only the digits that change move, up when it grows, down when it falls.
// The text of the page is the new value at once; the old digit is only drawn.
const amount=value=>Number(value.replace(/\D/g,''));
export function count(element,value,still=false){
  const before=element.textContent;
  if(before===value)return;
  if(still||calm.matches||document.hidden||!before||!/\d/.test(before)||!/\d/.test(value)||!element.offsetParent){element.textContent=value;return;}
  const way=amount(value)>=amount(before)?1:-1,old=element.turning??new Map(),turning=element.turning=new Map(),nodes=[],timing={duration:420,easing:curves.out};
  [...value].forEach((char,i)=>{
    const place=value.length-i,was=before[before.length-place]??'',going=old.get(place)?.isConnected?old.get(place):null;
    // A digit on its way that keeps its value goes on; any other one starts from where it is.
    if(char===was&&going){nodes.push(going);turning.set(place,going);return;}
    if(char===was||!/\d/.test(char)){nodes.push(char);return;}
    const {opacity,transform}=going?getComputedStyle(going.firstChild):{opacity:1,transform:'none'};
    const digit=document.createElement('rv-digit'),fresh=document.createElement('rv-new'),gone=document.createElement('rv-old');
    fresh.textContent=char;gone.dataset.old=/\d/.test(was)?was:'';digit.append(fresh,gone);
    fresh.animate([{opacity:0,transform:`translateY(${way*62}%)`},{opacity:1,transform:'none'}],timing);
    gone.animate([{opacity,transform},{opacity:0,transform:`translateY(${way*-62}%)`}],{...timing,fill:'forwards'});
    nodes.push(digit);turning.set(place,digit);
  });
  element.replaceChildren(...nodes);
  Promise.all([...turning.values()].flatMap(digit=>digit.getAnimations({subtree:true}).map(move=>move.finished))).then(()=>{
    if(element.turning!==turning)return;
    element.turning=null;if(element.textContent===value)element.textContent=value;
  },()=>{});
}

// A round button opens to say its name, then folds back to its picture. A mouse or the keyboard opens it again (see the styles).
const folding=new WeakMap();
export function sayName(key,time=2600){
  const name=key.querySelector('.name');
  clearTimeout(folding.get(key));measureName(key);
  requestAnimationFrame(()=>name.parentElement.classList.add('said'));
  folding.set(key,setTimeout(()=>key.classList.remove('said'),time));
}
export function measureName(key){const name=key.querySelector('.name');name.style.setProperty('--room',name.scrollWidth+'px');}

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
