// The panel: a sheet that is dragged between three heights on a phone, a fixed column elsewhere.
import {calm} from './motion.js';

const $=id=>document.getElementById(id);
export function createSheet({onChange}){
  const panel=$('panel'),grip=$('grip'),scroller=$('scroller'),credits=$('credits'),back=$('back'),shade=$('shade'),tools=document.querySelector('.tools');
  const isSheet=()=>getComputedStyle(grip).display!=='none';
  let stop='peek',offset=innerHeight,drag=null,moving=0,speed=0,top=0,low=278,rest=null,places={full:0,half:0,peek:0};
  const height=()=>panel.offsetHeight-40;
  // The lowest position ends right under `rest` when there is one. Its drawing gives way when it would cover too much of the map.
  function resting(letters,safe){
    if(!rest?.offsetParent)return low*letters;
    // Its place in the page, whatever moves at that instant.
    let bottom=rest.offsetHeight;for(let part=rest;part&&part!==panel;part=part.offsetParent)bottom+=part.offsetTop;
    const line=rest.querySelector('.line');bottom-=line.offsetHeight;
    const whole=bottom+parseFloat(getComputedStyle(line).getPropertyValue('--tall'));
    const tight=whole+safe>innerHeight*.56;panel.classList.toggle('tight',tight);
    return tight?bottom:whole;
  }
  function offsets(){
    const full=height(),screen=innerHeight,safe=parseFloat(getComputedStyle(panel).scrollPaddingBottom)||0,letters=parseFloat(getComputedStyle(document.documentElement).fontSize)/16,wanted=resting(letters,safe)+safe,peek=Math.min(wanted,screen*(panel.classList.contains('tight')?.64:.56));
    return places={full:0,half:Math.max(0,full-Math.max(peek+60,Math.round(screen*(screen<620?.68:.54)))),peek:full-peek};
  }
  function place(value){
    offset=value;panel.style.transform=`translateY(${value}px)`;
    credits.style.transform=`translateY(${top+value-20}px)`;
    // Low, the panel is a card that floats over the map. On its way up it widens to the edges of the screen.
    const open=Math.max(0,Math.min(1,1-value/places.half)),gap=8*(1-open),round=34*(1-open),end=40+value+gap;
    back.style.inset=`0 ${gap}px ${end}px`;back.style.borderBottomLeftRadius=back.style.borderBottomRightRadius=round+'px';
    shade.style.inset=`auto ${gap}px ${end}px`;shade.style.borderRadius=`0 0 ${round}px ${round}px`;
    scroller.style.clipPath=open===1?'':`inset(0 ${gap}px ${end}px round 0 0 ${round}px ${round}px)`;
    // The buttons of the map leave before the panel covers them.
    tools.style.opacity=Math.max(0,1-open*2.2);tools.style.visibility=open>.46?'hidden':'';
  }
  // A spring can be caught and thrown again at any moment: it starts from the current place and speed.
  function halt(){cancelAnimationFrame(moving);moving=0;}
  function spring(target,bounce){
    halt();
    const pull=(2*Math.PI/.36)**2,drag=2*(bounce?.8:1)*Math.sqrt(pull);
    let last=performance.now();
    const step=time=>{
      let left=Math.min(.05,Math.max(0,(time-last)/1000));last=time;
      for(;left>0;left-=.004){const dt=Math.min(.004,left);speed+=(pull*(target-offset)-drag*speed)*dt;offset+=speed*dt;}
      if(Math.abs(target-offset)<.4&&Math.abs(speed)<12){speed=0;moving=0;place(target);return;}
      place(offset);moving=requestAnimationFrame(step);
    };
    moving=requestAnimationFrame(step);
  }
  function tell(){
    // Its place without the entrance animation.
    if(!isSheet()){const last=[...document.querySelectorAll('.detail.on')].pop()??panel;onChange({left:last.offsetLeft+last.offsetWidth+8,top:54,right:64,bottom:16});return;}
    const covered=height()-Math.max(offsets()[stop],offsets().half);
    onChange({left:8,top:56,right:8,bottom:covered+16});
  }
  // `height` is what the lowest position shows above the tabs, unless it ends under an element.
  function set(next,{velocity,instant=false,height=low,under=rest}={}){
    stop=next;low=height;rest=under;
    if(!isSheet()){halt();panel.style.transform=credits.style.transform=credits.style.opacity=back.style.cssText=shade.style.cssText=tools.style.cssText=scroller.style.clipPath='';panel.classList.remove('full','low','tight','dragging');scroller.style.removeProperty('--below');tell();return;}
    top=panel.offsetTop;panel.classList.remove('dragging');panel.classList.toggle('full',next==='full');panel.classList.toggle('low',next==='peek');
    const target=offsets()[next];
    scroller.style.setProperty('--below',(next==='full'?0:target)+'px');
    if(next!=='full'&&scroller.scrollTop)scroller.scrollTo({top:0,behavior:instant||calm.matches?'auto':'smooth'});
    credits.style.opacity=next==='full'?0:'';
    grip.setAttribute('aria-expanded',next!=='peek');
    grip.setAttribute('aria-label',next==='full'?'Réduire le panneau':'Agrandir le panneau');
    if(velocity!==undefined)speed=velocity;
    if(instant||calm.matches){halt();speed=0;place(target);}else spring(target,velocity!==undefined);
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
    set(Object.keys(all).reduce((best,name)=>Math.abs(all[name]-aim)<Math.abs(all[best]-aim)?name:best,'peek'),{velocity:thrown*1000});
    return true;
  }
  panel.addEventListener('touchstart',event=>{
    // A row carried by its handle does not move the panel.
    if(!isSheet()||event.touches.length>1||event.target.closest?.('.handle')){if(drag)end(event.timeStamp);return;}
    const {clientX,clientY}=event.touches[0];begin(clientX,clientY,event.timeStamp,!scroller.contains(event.target));
  },{passive:true});
  panel.addEventListener('touchmove',event=>{
    if(drag&&move(event.touches[0].clientX,event.touches[0].clientY,event.timeStamp)&&event.cancelable)event.preventDefault();
  },{passive:false});
  for(const type of ['touchend','touchcancel'])panel.addEventListener(type,event=>{if(end(event.timeStamp)&&event.cancelable)event.preventDefault();},{passive:false});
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
  // The iPhone keyboard covers the page without resizing it.
  visualViewport?.addEventListener('resize',()=>{
    const hidden=Math.max(0,innerHeight-visualViewport.height-visualViewport.offsetTop);
    scroller.style.marginBottom=isSheet()&&stop==='full'&&hidden>80?hidden+'px':'';});
  addEventListener('resize',()=>set(stop,{instant:true}));
  set('peek');
  return {set,stop:()=>isSheet()?stop:'side',held:()=>Boolean(drag)};
}
