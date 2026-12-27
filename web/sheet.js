// The panel: a sheet that is dragged between three heights on a phone, a fixed column elsewhere.
const $=id=>document.getElementById(id);
export function createSheet({onChange}){
  const panel=$('panel'),grip=$('grip'),scroller=$('scroller'),credits=$('credits');
  const isSheet=()=>getComputedStyle(grip).display!=='none';
  let stop='peek',offset=0,drag=null;
  const height=()=>panel.offsetHeight;
  function offsets(){
    const full=height(),screen=innerHeight,peek=Math.min(178,screen*.3);
    return {full:0,half:Math.max(0,full-Math.max(peek+60,Math.round(screen*.54))),peek:full-peek};
  }
  function place(value){
    offset=value;panel.style.transform=`translateY(${value}px)`;
    credits.style.transform=`translateY(${panel.offsetTop+value-20}px)`;
  }
  function tell(){
    const box=panel.getBoundingClientRect();
    if(!isSheet()){onChange({left:box.right+8,top:54,right:64,bottom:16});return;}
    const covered=height()-Math.max(offsets()[stop],offsets().half);
    onChange({left:8,top:56,right:8,bottom:covered+16});
  }
  function set(next){
    stop=next;
    if(!isSheet()){panel.style.transform=credits.style.transform=credits.style.opacity='';panel.classList.remove('full','dragging');scroller.style.removeProperty('--below');tell();return;}
    panel.classList.remove('dragging');panel.classList.toggle('full',next==='full');
    const target=offsets()[next];
    scroller.style.setProperty('--below',(next==='full'?0:target)+'px');
    if(next!=='full')scroller.scrollTop=0;
    credits.style.opacity=next==='full'?0:'';
    grip.setAttribute('aria-expanded',next!=='peek');
    grip.setAttribute('aria-label',next==='full'?'Réduire le panneau':'Agrandir le panneau');
    place(target);tell();
  }
  function begin(x,y,time,free){drag={x,y,start:offset,free,moved:false,trail:[[y,time]]};}
  function move(x,y,time){
    const dy=y-drag.y;
    if(!drag.moved){
      if(Math.abs(dy)<7&&Math.abs(x-drag.x)<7)return false;
      // Sideways moves belong to the filters; upward moves in an open sheet scroll its content.
      if(!drag.free&&(Math.abs(x-drag.x)>Math.abs(dy)||(stop==='full'&&(dy<0||scroller.scrollTop>0)))){drag=null;return false;}
      drag.moved=true;drag.y=y;panel.classList.add('dragging');return true;
    }
    drag.trail.push([y,time]);if(drag.trail.length>6)drag.trail.shift();
    const wanted=drag.start+dy,limit=offsets().peek;
    place(wanted<0?wanted*.2:wanted>limit?limit+(wanted-limit)*.2:wanted);
    return true;
  }
  function end(time){
    const last=drag;drag=null;
    if(!last?.moved)return false;
    const [y0,t0]=last.trail[0],[y1,t1]=last.trail.at(-1),speed=time-t1>80?0:(y1-y0)/Math.max(16,t1-t0);
    const aim=offset+speed*190,all=offsets();
    set(Object.keys(all).reduce((best,name)=>Math.abs(all[name]-aim)<Math.abs(all[best]-aim)?name:best,'peek'));
    return true;
  }
  panel.addEventListener('touchstart',event=>{
    if(!isSheet()||event.touches.length>1){drag=null;return;}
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
  // The iPhone keyboard covers the page without resizing it.
  visualViewport?.addEventListener('resize',()=>{
    const hidden=Math.max(0,innerHeight-visualViewport.height-visualViewport.offsetTop);
    scroller.style.marginBottom=isSheet()&&stop==='full'&&hidden>80?hidden+'px':'';});
  addEventListener('resize',()=>set(stop));
  set('peek');
  return {set};
}
