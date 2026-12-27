// What follows the hand: a light and a slight pull under a mouse, and rows that are carried to another place.
import {calm} from './motion.js';

// Two springs, across and down. They start from where they are and rest as soon as nothing moves.
function follower(draw,response,damping){
  const at=[0,0],speed=[0,0],goal=[0,0],pull=(2*Math.PI/response)**2,drag=2*damping*Math.sqrt(pull);
  let frame=0,last=0;
  const step=now=>{
    let rest=Math.min(.05,Math.max(0,(now-last)/1000));last=now;
    for(;rest>0;rest-=.004){const dt=Math.min(.004,rest);for(const i of [0,1]){speed[i]+=(pull*(goal[i]-at[i])-drag*speed[i])*dt;at[i]+=speed[i]*dt;}}
    const still=[0,1].every(i=>Math.abs(goal[i]-at[i])<.1&&Math.abs(speed[i])<3);
    if(still)for(const i of [0,1]){at[i]=goal[i];speed[i]=0;}
    draw(at[0],at[1]);frame=still?0:requestAnimationFrame(step);
  };
  return (x,y,jump=false)=>{
    goal[0]=x;goal[1]=y;
    if(jump){at[0]=x;at[1]=y;speed.fill(0);}
    if(!frame){last=performance.now();frame=requestAnimationFrame(step);}
  };
}

// Mouse ------------------------------------------------------------------------------------
// Only for a real pointer: a finger covers what it touches.
const REACH=34;
export function answerMouse({panels,clusters}){
  if(!matchMedia('(hover:hover) and (pointer:fine)').matches)return;
  // A soft light under the mouse, in the panels that keep what overflows to themselves.
  for(const panel of panels){
    const light=document.createElement('i');light.className='spot';panel.append(light);
    let left=0,top=0,inside=false;
    const move=follower((x,y)=>{light.style.transform=`translate(${x}px,${y}px)`;},.16,1);
    const out=()=>{inside=false;light.classList.remove('on');};
    panel.addEventListener('pointermove',({pointerType,clientX,clientY})=>{
      if(pointerType!=='mouse'||calm.matches){if(inside)out();return;}
      const enters=!inside;
      if(enters){if(getComputedStyle(panel).overflowY!=='hidden')return;({left,top}=panel.getBoundingClientRect());inside=true;light.classList.add('on');}
      move(clientX-left,clientY-top,enters);
    },{passive:true});
    panel.addEventListener('pointerleave',out);
  }
  // The buttons of the map lean towards the mouse when it comes close, and spring back when it leaves.
  const magnets=clusters.map(cluster=>({cluster,near:false,move:follower((x,y)=>{
    cluster.style.translate=x||y?`${x}px ${y}px`:'';
    for(const picture of cluster.querySelectorAll('svg'))picture.style.translate=x||y?`${x*.45}px ${y*.45}px`:'';
  },.38,.62)}));
  const limit=value=>Math.max(-6,Math.min(6,value*.2));
  const pullAll=(x,y)=>{
    // Only the closest one: two neighbours never lean into each other.
    let best=null,least=REACH;
    const places=magnets.map(magnet=>{
      const {cluster}=magnet,{offsetWidth:width,offsetHeight:height,offsetParent}=cluster;
      // Its place without its own movement, so the pull never chases itself.
      const left=(offsetParent?.offsetLeft??0)+cluster.offsetLeft,top=(offsetParent?.offsetTop??0)+cluster.offsetTop;
      const away=width?Math.hypot(Math.max(left-x,0,x-left-width),Math.max(top-y,0,y-top-height)):Infinity;
      if(away<least){least=away;best=magnet;}
      return [x-left-width/2,y-top-height/2];
    });
    magnets.forEach((magnet,i)=>{
      const near=magnet===best;
      if(near)magnet.move(limit(places[i][0]),limit(places[i][1]));else if(magnet.near)magnet.move(0,0);
      magnet.near=near;
    });
  };
  addEventListener('pointermove',({pointerType,clientX,clientY})=>{
    if(pointerType!=='mouse'||calm.matches||(clientX<innerWidth-260&&!magnets.some(m=>m.near)))return;
    pullAll(clientX,clientY);
  },{passive:true});
  document.documentElement.addEventListener('pointerleave',()=>pullAll(-1e4,-1e4));
}

// Carrying a row ---------------------------------------------------------------------------
// The row stays under the finger, the others make room at once, and the new order counts when it is let go.
// `drop` receives the two places and a function that puts the styles back: the page calls it when it draws the new order.
export function carry(handle,drop){
  handle.addEventListener('pointerdown',event=>{
    const row=handle.closest('li'),list=row.parentElement,rows=[...list.children],from=rows.indexOf(row);
    if(event.button||rows.length<2||list.classList.contains('sorting'))return;
    const scroller=row.closest('.scroller'),places=rows.map(({offsetTop:top,offsetHeight:height})=>({top,height,middle:top+height/2})),mine=places[from],gap=places[1].top-places[0].top-places[0].height;
    const low=places[0].top-mine.top,high=places.at(-1).top+places.at(-1).height-mine.top-mine.height,begin=event.clientY,scrolled=scroller.scrollTop;
    let y=begin,to=from,frame=0,last=0;
    const resist=over=>over*36/(80+Math.abs(over));
    const place=()=>{
      const wanted=y-begin+scroller.scrollTop-scrolled,by=wanted<low?low+resist(wanted-low):wanted>high?high+resist(wanted-high):wanted,middle=mine.middle+by;
      row.style.transform=`translateY(${by}px)`;to=from;
      rows.forEach((other,i)=>{
        if(i===from)return;
        const way=i<from&&middle<places[i].middle?1:i>from&&middle>places[i].middle?-1:0;
        to-=way;other.style.transform=way?`translateY(${way*(mine.height+gap)}px)`:'';
      });
    };
    // Close to an end of the list, the page scrolls under the row.
    const box=scroller.getBoundingClientRect(),foot=box.bottom-110;
    const roll=now=>{
      const time=Math.min(40,now-last),speed=y<box.top+70?(y-box.top-70)/70:y>foot?(y-foot)/70:0;last=now;
      if(speed){const before=scroller.scrollTop;scroller.scrollTop+=Math.max(-1,Math.min(1,speed))*time*.6;if(scroller.scrollTop!==before)place();}
      frame=requestAnimationFrame(roll);
    };
    const clear=()=>{list.classList.remove('sorting');row.classList.remove('carried');for(const other of rows)other.style.transform='';};
    const move=e=>{if(e.pointerId===event.pointerId){y=e.clientY;place();}};
    const end=(e,keep)=>{
      if(e.pointerId!==undefined&&e.pointerId!==event.pointerId)return;
      cancelAnimationFrame(frame);
      for(const [type,action] of listeners)removeEventListener(type,action,true);
      drop(from,keep?to:from,clear);
    };
    const listeners=[['pointermove',move],['pointerup',e=>end(e,true)],['pointercancel',e=>end(e,false)],['blur',e=>{if(e.target===window)end({},false);}],['keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();end({},false);}}]];
    for(const [type,action] of listeners)addEventListener(type,action,true);
    try{handle.setPointerCapture(event.pointerId);}catch{}
    list.classList.add('sorting');row.classList.add('carried');
    last=performance.now();frame=requestAnimationFrame(roll);
  });
}
