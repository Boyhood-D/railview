// The panel: a sheet that is dragged between three heights on a phone, a fixed column elsewhere.
import {calm,curves,motionTimes} from './motion.js';
import {say} from './lang.js';

const $=id=>document.getElementById(id);
export function createSheet({onChange}){
  const panel=$('panel'),grip=$('grip'),scroller=$('scroller'),credits=$('credits'),back=$('back'),shade=$('shade'),tools=document.querySelector('.tools');
  const isSheet=()=>getComputedStyle(grip).display!=='none';
  let stop='peek',offset=innerHeight,drag=null,moving=0,top=0,low=222,minimum=0,places={full:0,half:0,peek:0};
  const radius=parseFloat(getComputedStyle(panel).getPropertyValue('--r-sheet'));
  const height=()=>panel.offsetHeight-40;
  function offsets(){
    const full=height(),screen=innerHeight,safe=parseFloat(getComputedStyle(panel).scrollPaddingBottom)||0,letters=parseFloat(getComputedStyle(document.documentElement).fontSize)/16,peek=Math.min(low*letters+safe,screen*(low>208?.64:.5));
    return places={full:0,half:Math.max(0,full-Math.max(minimum+safe,peek+60,Math.round(screen*(screen<620?.68:.54)))),peek:full-peek};
  }
  function place(value){
    offset=value;panel.style.transform=`translateY(${value}px)`;
    credits.style.transform=`translateY(${top+value-20}px)`;
    // Low, the panel is a card that floats over the map. On its way up it widens to the edges of the screen.
    const open=Math.max(0,Math.min(1,1-value/Math.max(1,places.half))),gap=8*(1-open),round=radius*(1-open),end=40+value+gap;
    back.style.inset=`0 ${gap}px ${end}px`;back.style.borderBottomLeftRadius=back.style.borderBottomRightRadius=round+'px';
    shade.style.inset=`auto ${gap}px ${end}px`;shade.style.borderRadius=`0 0 ${round}px ${round}px`;
    scroller.style.clipPath=open===1?'':`inset(0 ${gap}px ${end}px round 0 0 ${round}px ${round}px)`;
    // The buttons of the map leave before the panel covers them.
    tools.style.opacity=Math.max(0,1-open*2.2);tools.style.visibility=open>.46?'hidden':'';
  }
  // Let the browser sample the same curve as the controls. The lower edge stays anchored.
  function halt(){cancelAnimationFrame(moving);moving=0;}
  function settle(target){
    halt();
    if(document.hidden||calm.matches||target===offset){place(target);return;}
    const start=offset,clock=new Animation(new KeyframeEffect(null,[],{duration:motionTimes.sheet,easing:curves.move,fill:'both'}));
    const since=performance.now();
    const step=time=>{
      clock.currentTime=Math.max(0,time-since);
      if(clock.currentTime>=motionTimes.sheet||calm.matches){clock.cancel();moving=0;place(target);return;}
      place(start+(target-start)*clock.effect.getComputedTiming().progress);
      moving=requestAnimationFrame(step);
    };
    moving=requestAnimationFrame(step);
  }
  function tell(){
    // Its place without the entrance animation.
    if(!isSheet()){const last=[...document.querySelectorAll('.detail.on')].pop()??panel;onChange({left:last.offsetLeft+last.offsetWidth+8,top:54,right:64,bottom:16});return;}
    const covered=height()-Math.max(offsets()[stop],offsets().half);
    onChange({left:8,top:56,right:8,bottom:covered+16});
  }
  const label=()=>grip.setAttribute('aria-label',stop==='full'?say('Réduire le panneau'):say('Agrandir le panneau'));
  // `height` is what the lowest position shows above the tabs.
  function set(next,{instant=false,height=low,room=minimum}={}){
    drag=null;stop=next;low=height;minimum=room;
    if(!isSheet()){halt();panel.style.transform=credits.style.transform=credits.style.opacity=back.style.cssText=shade.style.cssText=tools.style.cssText=scroller.style.clipPath='';panel.classList.remove('full','dragging');scroller.style.removeProperty('--below');tell();return;}
    top=panel.offsetTop;panel.classList.remove('dragging');panel.classList.toggle('full',next==='full');
    const target=offsets()[next];
    // A half sheet that fills the screen must also allow scrolling.
    if(next==='half'&&!target){set('full',{instant});return;}
    scroller.style.setProperty('--below',(next==='full'?0:target)+'px');
    if(next!=='full'&&scroller.scrollTop)scroller.scrollTo({top:0,behavior:instant||calm.matches?'auto':'smooth'});
    credits.style.opacity=next==='full'?0:'';
    grip.setAttribute('aria-expanded',next!=='peek');
    label();
    if(instant){halt();place(target);}else settle(target);
    tell();
  }
  function begin(x,y,time,free){drag={x,y,start:offset,free,caught:Boolean(moving),moved:false,trail:[[y,time]]};halt();}
  function move(x,y,time){
    const dy=y-drag.y;
    if(!drag.moved){
      if(Math.abs(dy)<7&&Math.abs(x-drag.x)<7)return false;
      // Sideways moves belong to the filters; upward moves in an open sheet scroll its content.
      if(!drag.free&&(Math.abs(x-drag.x)>Math.abs(dy)||(stop==='full'&&(dy<0||scroller.scrollTop>0)))){release();return false;}
      drag.moved=true;drag.y=y;panel.classList.add('dragging');return true;
    }
    drag.trail.push([y,time]);if(drag.trail.length>6)drag.trail.shift();
    const wanted=drag.start+dy,limit=places.peek;
    const resist=over=>over*110/(200+Math.abs(over));
    place(wanted<0?resist(wanted):wanted>limit?limit+resist(wanted-limit):wanted);
    return true;
  }
  // A sheet caught in flight and let go without a drag continues its way.
  function release(){const caught=drag?.caught;drag=null;if(caught)set(stop);}
  function end(time){
    if(!drag?.moved){release();return false;}
    const last=drag;drag=null;
    const [y0,t0]=last.trail[0],[y1,t1]=last.trail.at(-1),thrown=time-t1>80?0:(y1-y0)/Math.max(16,t1-t0);
    const aim=offset+thrown*190,all=offsets();
    set(Object.keys(all).reduce((best,name)=>Math.abs(all[name]-aim)<Math.abs(all[best]-aim)?name:best,'peek'));
    return true;
  }
  panel.addEventListener('touchstart',event=>{
    // A carried row or a stroke between stations belongs to the page.
    if(!isSheet()||event.touches.length>1||event.target.closest?.('.handle,.tile')){if(drag)set(stop);return;}
    const {clientX,clientY}=event.touches[0];begin(clientX,clientY,event.timeStamp,!scroller.contains(event.target));
  },{passive:true});
  panel.addEventListener('touchmove',event=>{
    if(drag&&move(event.touches[0].clientX,event.touches[0].clientY,event.timeStamp)&&event.cancelable)event.preventDefault();
  },{passive:false});
  panel.addEventListener('touchcancel',()=>{if(drag)set(stop);},{passive:true});
  panel.addEventListener('touchend',event=>{if(end(event.timeStamp)&&event.cancelable)event.preventDefault();},{passive:false});
  grip.addEventListener('click',()=>set(stop==='full'?'peek':stop==='peek'?'half':'full'));
  // A mouse wheel or keyboard focus reaches content below the fold.
  scroller.addEventListener('wheel',event=>{if(isSheet()&&stop!=='full'&&event.deltaY>0)set('full');},{passive:true});
  scroller.addEventListener('focusin',event=>{
    if(!isSheet()||stop==='full'||!event.target.matches(':focus-visible'))return;
    // Where it will be once the panel has arrived, not where the movement has it now.
    if(event.target.getBoundingClientRect().bottom-offset+offsets()[stop]>shade.getBoundingClientRect().top)set('full');
  });
  // Under a title that stays in place, the content fades once it scrolls.
  for(const area of [scroller,$('detail-scroller')])area.addEventListener('scroll',()=>area.parentElement.classList.toggle('scrolled',area.scrollTop>6),{passive:true});
  // Focus must never scroll the page itself, only the content of the panel.
  const app=panel.parentElement;app.addEventListener('scroll',()=>{app.scrollTop=app.scrollLeft=0;});
  // A phone's keyboard covers the page without resizing it, and may push the whole page up to show the field.
  // The end of the list stays above it (the panel is 40px longer than the screen). The page goes back to its place; as long as the phone holds it higher, the app moves down by as much.
  const seen=visualViewport;
  function fitKeyboard(){
    if(!seen||seen.scale>1.02)return;
    const covered=innerHeight-seen.height,typing=covered>80&&document.activeElement?.matches('input');
    if(scrollY||seen.offsetTop>.5)scrollTo(0,0);
    app.style.translate=typing&&seen.offsetTop>.5?`0 ${seen.offsetTop}px`:'';
    scroller.style.marginBottom=typing&&(!isSheet()||stop==='full')?covered+(isSheet()?40:0)+'px':'';
  }
  for(const type of ['resize','scroll'])seen?.addEventListener(type,fitKeyboard);
  for(const type of ['focusin','focusout'])app.addEventListener(type,()=>requestAnimationFrame(fitKeyboard));
  addEventListener('resize',()=>set(stop,{instant:true}));
  set('peek');
  // Measure once after navigation, before the entrance transforms.
  function reveal(element){
    if(!isSheet()||!element?.offsetHeight)return;
    const room=Math.ceil(element.getBoundingClientRect().bottom-panel.getBoundingClientRect().top)+8;
    if(room>minimum)set(stop,{room});
  }
  return {set,label,reveal,stop:()=>isSheet()?stop:'side'};
}
