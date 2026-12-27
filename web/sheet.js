// The panel: a sheet that is dragged between three heights on a phone, a fixed column elsewhere.
const $=id=>document.getElementById(id);
export function createSheet({onChange}){
  const panel=$('panel'),grip=$('grip'),scroller=$('scroller'),credits=$('credits');
  const isSheet=()=>getComputedStyle(grip).display!=='none';
  const calm=matchMedia('(prefers-reduced-motion: reduce)');
  let stop='peek',offset=innerHeight,drag=null,moving=0,speed=0,top=0;
  const height=()=>panel.offsetHeight-40;
  function offsets(){
    const full=height(),screen=innerHeight,safe=parseFloat(getComputedStyle(panel).scrollPaddingBottom)||0,peek=Math.min(182+safe,screen*.42);
    return {full:0,half:Math.max(0,full-Math.max(peek+60,Math.round(screen*.54))),peek:full-peek};
  }
  function place(value){
    offset=value;panel.style.transform=`translateY(${value}px)`;
    credits.style.transform=`translateY(${top+value-20}px)`;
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
    if(!isSheet()){onChange({left:panel.offsetLeft+panel.offsetWidth+8,top:54,right:64,bottom:16});return;}
    const covered=height()-Math.max(offsets()[stop],offsets().half);
    onChange({left:8,top:56,right:8,bottom:covered+16});
  }
  function set(next,{velocity,instant=false}={}){
    stop=next;
    if(!isSheet()){halt();panel.style.transform=credits.style.transform=credits.style.opacity='';panel.classList.remove('full','dragging');scroller.style.removeProperty('--below');tell();return;}
    top=panel.offsetTop;panel.classList.remove('dragging');panel.classList.toggle('full',next==='full');
    const target=offsets()[next];
    scroller.style.setProperty('--below',(next==='full'?0:target)+'px');
    if(next!=='full')scroller.scrollTop=0;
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
    const wanted=drag.start+dy,limit=offsets().peek;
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
    if(!isSheet()||event.touches.length>1){if(drag)end(event.timeStamp);return;}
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
    if(event.target.getBoundingClientRect().bottom>innerHeight-8)set('full');
  });
  // Focus must never scroll the page itself, only the content of the panel.
  const app=panel.parentElement;app.addEventListener('scroll',()=>{app.scrollTop=app.scrollLeft=0;});
  // The iPhone keyboard covers the page without resizing it.
  visualViewport?.addEventListener('resize',()=>{
    const hidden=Math.max(0,innerHeight-visualViewport.height-visualViewport.offsetTop);
    scroller.style.marginBottom=isSheet()&&stop==='full'&&hidden>80?hidden+'px':'';});
  addEventListener('resize',()=>set(stop,{instant:true}));
  set('peek');
  return {set,stop:()=>isSheet()?stop:'side'};
}
