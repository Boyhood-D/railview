// The map: the camera and its gestures, and a light layer of trains and names above the ground.
import {mercator} from './geo.js';
import {positionOf} from './trains.js';
import {sample} from './paths.js';
import {boundsOf,createGround,levels,ramp} from './ground.js';
import {calm,glide} from './motion.js';
import {strain} from './strain.js';
import {createSlides} from './slides.js';

const $=id=>document.getElementById(id);
const area=$('map'),world=$('world'),moving=$('moving'),ctx=moving.getContext('2d');
const CENTRE=[8225000,mercator(46815000)];

export function createMap({onSelectTrain,onSelectStation,onMove}){
  let width=1,height=1,ratio=1,camera={x:CENTRE[0],y:CENTRE[1],k:80},fitted=80,relabel=true,labelled=0,rested=true,zoom=null,before=null,spot=null,walls=null;
  const ground=createGround(renew);
  let network=null,places=[],trains=[],shown=[],labels=[],colors={},satellite=false;
  let selected=null,station=null,route=null,routeStart=0,follow=false,filter='all',hovered=null,pointed=null,badges=[],flight=null,sent=null,born=0,open=false,marked=false,rings=0,settle=0,frame=0,timer=0;
  let free={left:0,top:0,right:0,bottom:0},moved=false,clockBase=[0,0],homeY=CENTRE[1],land=null;
  const alphas={long:1,regional:0,suburban:0},labelAlpha=new Map(),widths=new Map();
  let focus=0,dim=0,ghost=null,lastFrame=0,trip=null,tripStart=0;

  const seconds=()=>clockBase[0]+(Date.now()-clockBase[1])/1000;
  const middle=()=>[(free.left+width-free.right)/2,(free.top+height-free.bottom)/2];
  const toScreen=(x,y)=>[width/2+(x-camera.x)*camera.k/1e6,height/2-(y-camera.y)*camera.k/1e6];
  const toWorld=(px,py)=>[camera.x+(px-width/2)*1e6/camera.k,camera.y-(py-height/2)*1e6/camera.k];
  const wake=()=>{if(!frame)frame=requestAnimationFrame(paint);};
  const minimum=()=>fitted*.75,maximum=()=>Math.max(12000,fitted*150);

  const slides=createSlides(),whereIs=slides.at;
  function wants(group){
    return filter==='all'||filter===group;
  }
  function touched(){
    moved=true;flight=zoom=null;onMove?.({moved,follow});
  }
  // The ground is drawn again, sharp, once the camera rests.
  function cameraChanged(){
    rested=false;clearTimeout(settle);settle=setTimeout(()=>{rested=true;wake();},90);wake();
  }
  function renew(){ground.renew();relabel=true;wake();}
  function zoomAt(factor,px,py){
    if(follow)[px,py]=middle();
    const [wx,wy]=toWorld(px,py);
    camera.k=Math.max(minimum(),Math.min(maximum(),camera.k*factor));
    camera.x=wx-(px-width/2)*1e6/camera.k;camera.y=wy+(py-height/2)*1e6/camera.k;
    cameraChanged();
  }
  // The wheel and the buttons only set where the zoom goes. A spring without bounce takes the map there, around a point
  // of the screen: it starts softly, and another turn or tap goes on at the speed the map already has.
  function zoomTo(k,px,py,time,speed=0){
    if(follow)[px,py]=middle();
    const [x,y]=toWorld(px,py),pull=2/(calm.matches?Math.min(45,time):time);
    k=Math.max(minimum(),Math.min(maximum(),k));
    const left=Math.log(k/camera.k);
    if(speed*left>0)speed=Math.sign(left)*Math.min(Math.abs(speed),pull*Math.abs(left));
    zoom={k,x,y,px,py,pull,speed,last:0,beat:16};wake();
  }
  const cameraOf=({x,y,px,py},k)=>({k,x:x-(px-width/2)*1e6/k,y:y+(py-height/2)*1e6/k});
  function zoomStep(time){
    // One late image does not make the map leap; a device that is always slow still arrives in time.
    const {pull,speed}=zoom,beat=zoom.last?Math.max(0,time-zoom.last):16,past=Math.min(beat,Math.max(34,zoom.beat*2)),away=Math.log(camera.k/zoom.k),push=speed+pull*away,fade=Math.exp(-pull*past),next=(away+push*past)*fade;
    zoom.speed=(speed-pull*push*past)*fade;zoom.last=time;zoom.beat=beat;
    const done=Math.abs(next)<.001&&Math.abs(zoom.speed)<.0001;
    Object.assign(camera,cameraOf(zoom,done?zoom.k:Math.max(minimum(),Math.min(maximum(),zoom.k*Math.exp(next)))));if(done)zoom=null;
    cameraChanged();if(done&&!drag&&!pinch)comeBack();
  }
  function flyTo(target,duration=520){
    zoom=null;
    if(calm.matches){Object.assign(camera,target);flight=null;cameraChanged();return;}
    flight={from:{...camera},to:{...camera,...target},start:performance.now(),duration};wake();
  }
  // The world point that puts (x, y) in the centre of the part not covered by the panel.
  function aim(x,y,k){
    const [mx,my]=middle();
    return {x:x-(mx-width/2)*1e6/k,y:y+(my-height/2)*1e6/k,k};
  }
  // The country never leaves the screen: the middle of what stays visible remains over it.
  function bounded(at){
    if(!land)return at;
    const [mx,my]=middle(),ox=(mx-width/2)*1e6/at.k,oy=(my-height/2)*1e6/at.k;
    const keep=(value,low,high,span)=>{const inside=Math.min((high-low)/2,span*.15e6/at.k);return Math.max(low+inside,Math.min(high-inside,value));};
    return {...at,x:keep(at.x+ox,land[0],land[2],width-free.left-free.right)-ox,y:keep(at.y-oy,land[1],land[3],height-free.top-free.bottom)+oy};
  }
  // Past the edge the map follows the finger less and less, then comes back.
  function drawBy(dx,dy){
    const {x,y}=camera;pan(dx,dy);
    const near=bounded(camera);
    for(const [axis,old] of [['x',x],['y',y]]){const out=camera[axis]-near[axis],by=camera[axis]-old;if(out*by>0)camera[axis]-=Math.sign(out)*Math.min(Math.abs(out),Math.abs(by))*.72;}
  }
  function comeBack(){
    const near=bounded(camera);
    if(!follow&&Math.hypot(near.x-camera.x,near.y-camera.y)*camera.k/1e6>.5)coast(near,420);
  }
  function fit(){
    fitted=Math.min((width-free.left-free.right)/4.85,(height-free.top-free.bottom)/3.15);
  }
  function home(animate=true){
    follow=false;moved=false;flight=zoom=null;
    const target=aim(CENTRE[0],homeY,fitted);
    if(animate)flyTo(target);else{Object.assign(camera,target);cameraChanged();}
    onMove?.({moved,follow});
  }
  function reveal(x,y,k=0){
    const [px,py]=toScreen(x,y),want=Math.max(camera.k,k);
    const visible=px>free.left+40&&px<width-free.right-40&&py>free.top+50&&py<height-free.bottom-40;
    if(visible&&want===camera.k)return;
    moved=true;flyTo(aim(x,y,want));onMove?.({moved,follow});
  }

  // Moving layer -----------------------------------------------------------------------------
  function layoutLabels(){
    labels=[];
    // The controls do not move during a gesture: they are only measured at rest.
    if(rested||!walls)walls=[...document.querySelectorAll('#status,.cluster,#credits')].map(e=>e.getBoundingClientRect()).filter(b=>b.width).map(b=>[b.left-4,b.top-2,b.right+4,b.bottom+2]);
    const boxes=[...walls];
    // The label of the open train keeps its place free.
    if(selected?.px)boxes.push([selected.px-44,selected.py-41,selected.px+44,selected.py-18]);
    const s=camera.k/1e6,edge=free.left>20?free.left-4:4,stops=selected&&route?new Set(route.names):trip?trip.names:null;
    // Seen whole, the country shows a few names, far from each other.
    const whole=!stops&&camera.k<fitted*1.3,apart=whole?width<720?54:92:0;
    const limit=whole?width<720?7:9:camera.k<levels.region?(width<720?9:14):camera.k<levels.local?40:camera.k<levels.detail?90:240;
    const list=stops?places.filter(p=>stops.has(p.name)):places;
    const first=station?[station,...list.filter(p=>p!==station)]:list;
    ctx.font='600 13px "Helvetica Neue",Helvetica,Arial,sans-serif';
    let tried=0;
    for(const place of first){
      const px=width/2+(place.x-camera.x)*s,py=height/2-(place.y-camera.y)*s;
      if(px<edge||py<10||px>width-20||py>height-10)continue;
      if(!stops&&place!==station&&++tried>limit*(whole?9:2))break;
      if(labels.length>=limit)break;
      if(apart&&labels.some(l=>Math.hypot(l.place.x-place.x,l.place.y-place.y)*s<apart))continue;
      if(!widths.has(place.name))widths.set(place.name,ctx.measureText(place.name).width+4);
      const w=widths.get(place.name);
      let side=0;
      const kept=labelAlpha.get(place.name)?.label.side??1;
      for(const option of [kept,-kept]){
        const left=option>0?px+7:px-w-7,box=[left-3,py-10,left+w+3,py+10];
        if(left<edge||left+w>width-4||boxes.some(b=>box[0]<b[2]&&box[2]>b[0]&&box[1]<b[3]&&box[3]>b[1]))continue;
        boxes.push(box);side=option;break;
      }
      if(side)labels.push({place,side,w,strong:place.rank>places[Math.min(12,places.length-1)]?.rank||place===station});
    }
  }
  function capsule(target,px,py,angle,length,breadth){
    const c=Math.cos(angle),s=Math.sin(angle),l=length/2,b=breadth/2;
    // Hundreds of trains are drawn sixty times a second: no list is made for each corner.
    const lx=l*c,ly=l*s,bx=-b*s,by=b*c,nx=lx-b*c,ny=ly-b*s,x=px+lx,y=py+ly;
    target.moveTo(px-lx-bx,py-ly-by);target.lineTo(px+nx-bx,py+ny-by);
    target.quadraticCurveTo(x-bx,y-by,x,y);target.quadraticCurveTo(x+bx,y+by,px+nx+bx,py+ny+by);
    // Closed by hand: closePath measures the whole path again for each train. One more pixel gives the last corner its shape.
    target.lineTo(px-lx+bx,py-ly+by);target.lineTo(px-lx-bx,py-ly-by);target.lineTo(px-lx-bx+c,py-ly-by+s);
  }
  // The windscreen shows which way a train goes.
  function screen(target,px,py,angle,length,breadth){
    const c=Math.cos(angle),s=Math.sin(angle),l=length/2,b=breadth/2,at=(u,v)=>[px+u*c-v*s,py+u*s+v*c];
    target.moveTo(...at(l-b*1.35,-b*.62));target.quadraticCurveTo(...at(l-b*.3,-b*.6),...at(l-b*.3,0));target.quadraticCurveTo(...at(l-b*.3,b*.6),...at(l-b*1.35,b*.62));
  }
  const sizes={long:[12,5.4],regional:[9.5,5],suburban:[7.5,4.8]};
  function drawTrains(now,step){
    const far=camera.k<levels.region,grow=ramp(camera.k,[[180,width<720?.6:.72],[400,.92],[1100,1.2],[2600,1.7]]),round=ramp(camera.k,[[185,0],[235,1]]),dot=width<720?2.1:2.6,cars=ramp(camera.k,[[1300,0],[1700,1]]);
    const quick=calm.matches?1:step/170;
    // Seen whole, the long-distance trains lead and the local ones stay in the background; they come forward with the zoom.
    const near=ramp(camera.k/fitted,[[1.1,0],[1.9,1]]),ringed=marked||near>.4?1:0;rings+=Math.max(-quick,Math.min(quick,ringed-rings));
    const target=selected?1:0,shade=selected||trip||station?1:0;focus+=Math.max(-quick,Math.min(quick,target-focus));dim+=Math.max(-quick,Math.min(quick,shade-dim));
    if(selected||focus<=0)ghost=null;
    let busy=Math.abs(focus-target)>.001||Math.abs(dim-shade)>.001||Math.abs(rings-ringed)>.001,fastest=false;shown=[];badges=[];pointed=null;
    // On opening, the trains appear in a wave from the middle of the country.
    const age=performance.now()-born,opening=born&&age<1250,[mx,my]=middle(),reach=Math.hypot(width,height)/2;
    if(opening)busy=true;
    const size=train=>{
      if(!opening)return 1;
      const t=Math.max(0,Math.min(1,(age-Math.min(1,Math.hypot(train.px-mx,train.py-my)/reach)*750)/450))-1;
      return 1+2.4*t**3+1.4*t**2;
    };
    for(const group of ['suburban','regional','long']){
      const goal=wants(group)?1:0;
      alphas[group]+=Math.max(-quick,Math.min(quick,goal-alphas[group]));
      if(Math.abs(alphas[group]-goal)>.001)busy=true;
      if(alphas[group]<=0)continue;
      const strong=[],faint=[],[length,breadth]=sizes[group];
      for(const train of trains){
        if(train.group!==group||train.key===selected?.key)continue;
        const [x,y,angle]=whereIs(train,now),[px,py]=toScreen(x,y);
        train.angle=angle;
        if(px<-20||py<-20||px>width+20||py>height+20)continue;
        if(!train.atPlatform)fastest=true;
        train.px=px;train.py=py;if(goal)shown.push(train);
        (selected||trip||(station?!callsAt(train):dim>0)?faint:strong).push(train);
      }
      for(const [list,alpha] of [[faint,1-.77*dim],[strong,1]]){
        if(!list.length)continue;
        ctx.globalAlpha=alphas[group]*alpha*(group==='long'||filter===group?1:.5+.5*near);ctx.beginPath();
        for(const train of list){
          const s=grow*size(train);
          if(s<=0)continue;
          // From far away local trains are dots, so that all of them fit on the map.
          if(!round&&group!=='long'){const r=dot*s/grow;ctx.moveTo(train.px+r,train.py);ctx.arc(train.px,train.py,r,0,Math.PI*2);}
          else{
            // The dots stretch into trains, and the coaches come out of their first one.
            const l=group==='long'?length*s:(2*dot*(1-round)+length*grow*round)*s/grow,b=group==='long'?breadth*s:(2*dot*(1-round)+breadth*grow*round)*s/grow;
            capsule(ctx,train.px,train.py,train.angle,l,b);if(cars)coaches(ctx,train,now,l,b*cars,group==='long'?2:1);
          }
        }
        ctx.lineWidth=ramp(camera.k,[[180,1.5],[260,2.2]]);ctx.strokeStyle=satellite?'#0b1216':colors.casing;ctx.stroke();
        ctx.fillStyle=satellite?colors.bright[group]:colors[group];ctx.fill();
        if(camera.k>=levels.local){ctx.beginPath();for(const train of list)screen(ctx,train.px,train.py,train.angle,length*grow*size(train),breadth*grow*size(train));ctx.fillStyle=satellite?'#0b1216':colors.casing;ctx.fill();}
        pointed=list.find(t=>t.key===hovered)??pointed;
        if(alpha!==1||opening||rings<=0)continue;
        ctx.globalAlpha=alphas[group]*rings;
        const late=list.filter(t=>t.late>=3);
        if(late.length){
          // A ring marks every late train at any scale, also when there is no room for its minutes.
          ctx.beginPath();for(const t of late){const r=5.5*(1-round)+(length*grow*.5+4)*round;ctx.moveTo(t.px+r,t.py);ctx.arc(t.px,t.py,r,0,Math.PI*2);}
          ctx.lineWidth=1.8;ctx.strokeStyle=satellite?colors.bright.late:colors.late;ctx.stroke();
        }
        for(const t of list)if(t!==pointed&&(camera.k>=levels.detail||t.late>=(far?5:3)))badges.push(t);
      }
      ctx.globalAlpha=1;
    }
    return {busy,fastest};
  }
  const callsAt=train=>{
    for(let i=train.pos;i<train.calls.length;i+=3)if(train.index.stations[train.calls[i]][0]===station.name)return true;
    return false;
  };
  // The minutes of the latest trains first; one that would cover another is left out.
  function drawBadges(){
    const taken=[];
    if(selected&&focus>.6){ctx.globalAlpha=(focus-.6)*2.5;taken.push(pill(selected,selected.group));ctx.globalAlpha=1;}
    if(!selected)drawDelays(taken);
    // The train under the mouse says its name over everything else, at any scale.
    if(pointed)pill(pointed,pointed.group);
  }
  function drawDelays(taken){
    // Names of towns stay readable: a badge moves below its train, or leaves only the ring.
    for(const {place,side,w} of labels){const [px,py]=toScreen(place.x,place.y),left=side>0?px+7:px-w-7;taken.push([left,py-8,left+w,py+8]);}
    for(const train of badges.sort((a,b)=>b.late-a.late)){const box=pill(train,train.group,taken)??pill(train,train.group,taken,37);if(box)taken.push(box);}
  }
  const badgeWidths=new Map();
  function badgeWidth(value){
    if(!value)return 0;
    if(!badgeWidths.has(value)){
      if(badgeWidths.size>=512)badgeWidths.clear();
      badgeWidths.set(value,ctx.measureText(value).width+10);
    }
    return badgeWidths.get(value);
  }
  function pill(train,group,taken=[],down=0){
    ctx.font='700 11px "Helvetica Neue",Helvetica,Arial,sans-serif';
    // The line, and next to it the delay in minutes. Further out only the delay is shown.
    const name=train.key===hovered&&train!==selected?train.line+'  '+train.destination:camera.k>=levels.detail||train===selected?train.line:'',late=train.late>0?'+'+train.late:'';
    const a=badgeWidth(name),b=badgeWidth(late),left=train.px-(a+b)/2,top=train.py-(train===selected?39:27)+down,box=[left-2,top-2,left+a+b+2,top+19];
    if(taken.some(o=>box[0]<o[2]&&box[2]>o[0]&&box[1]<o[3]&&box[3]>o[1]))return null;
    const part=(x,w,corners,color)=>{if(!w)return;ctx.beginPath();ctx.roundRect(x,top,w,17,corners);ctx.fillStyle=color;ctx.fill();};
    part(left,a,b?[6,0,0,6]:6,satellite?colors.bright[group]:colors[group]);
    part(left+a,b,a?[0,6,6,0]:6,satellite?colors.bright.late:colors.late);
    ctx.fillStyle=satellite?'#10191f':colors.casing;
    if(name)ctx.fillText(name,left+5,top+12.5);
    if(late)ctx.fillText(late,left+a+5,top+12.5);
    return box;
  }
  // The route of a train just closed fades away instead of vanishing.
  function letGo(){if(selected&&route)ghost=selected;selected=null;}
  function drawRoute(time){
    const shownTrain=selected??ghost;
    if(!route||!shownTrain)return false;
    const progress=calm.matches?1:Math.min(1,(time-routeStart)/600),eased=1-(1-progress)**3;
    const color=satellite?colors.bright[shownTrain.group]:colors[shownTrain.group];
    const [x,y]=whereIs(shownTrain,seconds()),here=toScreen(x,y),points=route.points.map(p=>toScreen(p[0],p[1]));
    const cut=Math.min(points.length,Math.floor(shownTrain.pos/3)+(shownTrain.atPlatform?1:0));
    // Points closer than a pixel to the last one are left out; both ends of a leg always count.
    const add=(list,[px,py],end)=>{const last=list.at(-1);if(end||!last||Math.abs(px-last[0])>.8||Math.abs(py-last[1])>.8)list.push([px,py]);};
    // Follow the rails between stops; the current leg is split where the train is.
    const past=[points[0]],ahead=[here];
    for(let i=1;i<points.length;i++){
      const way=route.ways[i],leg=way?way.x.map((px,n)=>toScreen(px,way.y[n])):[points[i]];
      if(i<cut)leg.forEach((p,n)=>add(past,p,!n||n===leg.length-1));
      else if(i>cut||!way||shownTrain.atPlatform)leg.forEach((p,n)=>add(ahead,p,!n||n===leg.length-1));
      else{
        const done=Math.max(0,Math.min(1,(seconds()+shownTrain.offset-shownTrain.start)/(shownTrain.end-shownTrain.start)))*way.along.at(-1);
        leg.forEach((p,n)=>add(way.along[n]<done?past:ahead,p,!n||n===leg.length-1));
      }
    }
    past.push(here);
    ctx.lineCap=ctx.lineJoin='round';
    const line=(list,share)=>{
      let total=0;for(let i=1;i<list.length;i++)total+=Math.hypot(list[i][0]-list[i-1][0],list[i][1]-list[i-1][1]);
      let left=total*share;ctx.beginPath();ctx.moveTo(...list[0]);
      for(let i=1;i<list.length&&left>0;i++){
        const l=Math.hypot(list[i][0]-list[i-1][0],list[i][1]-list[i-1][1]),f=l?Math.min(1,left/l):1;
        ctx.lineTo(list[i-1][0]+(list[i][0]-list[i-1][0])*f,list[i-1][1]+(list[i][1]-list[i-1][1])*f);left-=l;
      }
    };
    ctx.globalAlpha=.4*focus;ctx.strokeStyle=color;ctx.lineWidth=3;line(past,1);ctx.stroke();
    ctx.globalAlpha=focus;ctx.strokeStyle=satellite?'#0b1216':colors.casing;ctx.lineWidth=7;line(ahead,eased);ctx.stroke();
    ctx.strokeStyle=color;ctx.lineWidth=4;ctx.stroke();
    points.forEach((p,i)=>{
      if((i+1)/points.length>eased+.05&&i>=cut)return;
      ctx.globalAlpha=(i<cut?.5:1)*focus;ctx.beginPath();ctx.arc(p[0],p[1],3.6,0,Math.PI*2);
      ctx.fillStyle=satellite?'#fff':colors.land;ctx.fill();ctx.lineWidth=2;ctx.strokeStyle=color;ctx.stroke();
    });
    ctx.globalAlpha=1;
    return progress<1;
  }
  // A whole journey: each train in the colour of its kind, a white dot at every change.
  function drawJourney(time){
    if(!trip||selected)return false;
    const progress=calm.matches?1:Math.min(1,(time-tripStart)/900),eased=1-(1-progress)**3;let left=trip.length*eased;
    ctx.lineCap=ctx.lineJoin='round';
    for(const {group,points,along} of trip.legs){
      if(left<=0)break;
      let ax=0,ay=0;ctx.beginPath();points.forEach((p,i)=>{if(i&&along[i-1]>left)return;const [px,py]=toScreen(p[0],p[1]);if(i&&i<points.length-1&&along[i]<=left&&Math.abs(px-ax)<.8&&Math.abs(py-ay)<.8)return;ax=px;ay=py;if(i)ctx.lineTo(px,py);else ctx.moveTo(px,py);});
      ctx.strokeStyle=satellite?'#0b1216':colors.casing;ctx.lineWidth=8;ctx.stroke();
      ctx.strokeStyle=satellite?colors.bright[group]:colors[group];ctx.lineWidth=4.5;ctx.stroke();left-=along.at(-1);
    }
    trip.stops.forEach(([x,y,at],i)=>{
      if(at>trip.length*eased+1)return;
      const end=i===0||i===trip.stops.length-1,[px,py]=toScreen(x,y);
      ctx.beginPath();ctx.arc(px,py,end?6.5:5,0,Math.PI*2);ctx.fillStyle=satellite?'#fff':colors.land;ctx.fill();ctx.lineWidth=3;ctx.strokeStyle=satellite?'#10191f':colors.text;ctx.stroke();
    });
    return progress<1;
  }
  // The coaches behind the front of a train follow it round the curves of its line; the first ones wait until it has left.
  function coaches(target,train,now,length,breadth,count){
    const {way}=train,s=camera.k/1e6,gap=length+1.5;
    if(!way||!train.pos)return;
    const total=way.along.at(-1),front=(train.atPlatform?1:Math.max(0,Math.min(1,(now+train.offset-train.start)/(train.end-train.start))))*total;
    for(let n=1;n<=count;n++){
      const back=front-n*gap/s;
      if(back<0)return;
      const [x,y,angle]=sample(way,back/total),[px,py]=toScreen(x,y),c=Math.cos(angle),k=Math.sin(angle),at=(u,v)=>[px+u*c-v*k,py+u*k+v*c],l=length/2,b=breadth/2;
      target.moveTo(...at(-l,-b));target.lineTo(...at(l,-b));target.lineTo(...at(l,b));target.lineTo(...at(-l,b));target.lineTo(...at(-l,-b));target.lineTo(...at(1-l,-b));
    }
  }
  function drawSelected(){
    if(!selected)return;
    const [x,y,angle]=whereIs(selected,seconds()),[px,py]=toScreen(x,y),color=satellite?colors.bright[selected.group]:colors[selected.group];
    selected.px=px;selected.py=py;shown.push(selected);
    ctx.globalAlpha=.24*focus;ctx.fillStyle=color;ctx.beginPath();ctx.arc(px,py,12+8*focus,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;
    const size=1.3+.6*focus,many=ramp(camera.k,[[185,0],[260,1]]);
    ctx.beginPath();if(many)coaches(ctx,selected,seconds(),12*size,5.6*size*many,2);
    capsule(ctx,px,py,angle,12*size,5.6*size);
    ctx.lineJoin='round';ctx.lineWidth=3.4;ctx.strokeStyle=satellite?'#fff':colors.casing;ctx.stroke();ctx.fillStyle=color;ctx.fill();
    ctx.beginPath();screen(ctx,px,py,angle,12*size,5.6*size);ctx.fillStyle=satellite?'#0b1216':colors.casing;ctx.fill();
  }
  function drawLabels(step){
    const wanted=new Map(labels.map(l=>[l.place.name,l])),quick=calm.matches?1:step/160;
    for(const [name,entry] of labelAlpha)if(!wanted.has(name)){
      entry.alpha-=quick*2.5;if(entry.alpha<=0)labelAlpha.delete(name);
    }
    let busy=false;
    for(const [name,label] of wanted){
      const entry=labelAlpha.get(name)??{alpha:0};
      entry.label=label;entry.alpha=Math.min(1,entry.alpha+quick);labelAlpha.set(name,entry);
    }
    ctx.lineJoin='round';
    for(const [name,{label,alpha}] of labelAlpha){
      if(alpha<1)busy=true;
      const [px,py]=toScreen(label.place.x,label.place.y);
      if(px<-150||py<-20||px>width+150||py>height+20)continue;
      ctx.globalAlpha=Math.max(0,alpha);
      ctx.font=(label.strong?'700 14px':'500 13px')+' "Helvetica Neue",Helvetica,Arial,sans-serif';ctx.textAlign=label.side>0?'left':'right';
      if(label.place===station){ctx.beginPath();ctx.arc(px,py,7,0,Math.PI*2);ctx.fillStyle=satellite?'#fff':colors.text;ctx.fill();ctx.beginPath();ctx.arc(px,py,3,0,Math.PI*2);ctx.fillStyle=satellite?'#10191f':colors.land;ctx.fill();}
      const tx=px+label.side*(label.place===station?12:selected&&Math.hypot(selected.px-px,selected.py-py)<16?22:8);
      ctx.lineWidth=4;ctx.strokeStyle=satellite?'#0b1216d0':colors.halo;ctx.strokeText(name,tx,py+4.5);
      ctx.fillStyle=satellite?'#fff':label.strong?colors.text:colors.muted;ctx.fillText(name,tx,py+4.5);
    }
    ctx.globalAlpha=1;ctx.textAlign='left';
    return busy;
  }
  const goal=()=>flight?.to??(zoom?cameraOf(zoom,zoom.k):null);
  // Where the camera is at this moment.
  function steer(time,step){
    if(flight){
      const t=Math.max(0,Math.min(1,(time-flight.start)/flight.duration)),e=t<.5?4*t**3:1-(-2*t+2)**3/2,{from,to}=flight;
      // Zoom moves evenly on a logarithmic scale; the centre follows what is seen on screen.
      camera.k=from.k*(to.k/from.k)**e;
      const p=Math.abs(to.k-from.k)<1e-6*from.k?e:(1/from.k-1/camera.k)/(1/from.k-1/to.k);
      camera.x=from.x+(to.x-from.x)*p;camera.y=from.y+(to.y-from.y)*p;
      if(t>=1){Object.assign(camera,to);flight=null;}
      cameraChanged();
    }else{
      if(zoom)zoomStep(time);
      if(follow&&selected){
        // The train stays in the middle; when the free space changes, the map slides instead of jumping.
        const [x,y]=whereIs(selected,seconds()),next=aim(x,y,camera.k),away=Math.hypot(next.x-camera.x,next.y-camera.y)*camera.k/1e6;
        if(away>.25){const part=away>2&&!calm.matches?1-Math.exp(-step/90):1;camera.x+=(next.x-camera.x)*part;camera.y+=(next.y-camera.y)*part;if(zoom)[zoom.x,zoom.y]=toWorld(zoom.px,zoom.py);if(part<1)cameraChanged();}
      }
    }
  }
  // While a gesture goes on, a device that is late draws the trains and the names one time in three: in between, the layer moves with the ground.
  let laid=null,kept=0,driven=false,drawn=0;
  function slide(){
    const f=camera.k/laid.k,x=(laid.x-camera.x)*camera.k/1e6,y=(camera.y-laid.y)*camera.k/1e6;
    moving.style.transform=`translate(${x}px,${y}px) scale(${f})`;
  }
  function paint(time){
    frame=0;clearTimeout(timer);
    if(document.hidden||!width)return;
    // Only movements that go on by themselves tell how fast the device is: a hand can be slow.
    const alone=Boolean(flight||zoom||coast.token);
    if(alone&&driven)strain.feel(time-lastFrame);
    driven=alone;
    if((alone||pinch||drag?.travel>drag?.slop)&&laid&&strain.high&&kept<2){
      steer(time,Math.min(60,time-lastFrame||16));lastFrame=time;kept++;
      ground.follow(camera,false,goal());slide();wake();return;
    }
    // The time since the last drawing: what fades keeps its pace.
    const step=Math.min(60*(kept+1),time-drawn||16);steer(time,Math.min(60,time-lastFrame||16));lastFrame=drawn=time;kept=0;
    const still=ground.follow(camera,rested&&!flight&&!zoom,goal());
    // The names are chosen again as the scale changes, so that they never pile up, and once the map has been moved.
    const gone=spot&&(rested||follow)?Math.hypot(camera.x-spot.x,camera.y-spot.y)*camera.k/1e6:0;
    if(still.fresh||relabel||gone>24||Math.abs(Math.log(camera.k/labelled))>.12){relabel=false;labelled=camera.k;spot={...camera};layoutLabels();}
    if(moving.style.transform)moving.style.transform='';
    laid={...camera};ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,width,height);
    if(!network)return;
    const growing=drawRoute(time)||drawJourney(time),{busy,fastest}=drawTrains(seconds(),step);
    drawSelected();
    const fading=drawLabels(step);drawBadges();
    if(flight||zoom||still.busy||growing||busy||fading||slides.moving()||(selected?focus<1:focus>0))wake();
    else if((fastest||selected)&&!calm.matches){
      // At 140 km/h a train covers about 0.0005 degree a second: wait until that shows on screen.
      timer=setTimeout(wake,Math.max(40,Math.min(3000,500/ratio/(camera.k*.0005))));
    }
  }

  // Gestures ---------------------------------------------------------------------------------
  const pointers=new Map();
  let drag=null,pinch=null,tapped=null;
  function pinchState(){
    const [a,b]=pointers.values();
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
  }
  function pan(dx,dy){camera.x-=dx*1e6/camera.k;camera.y+=dy*1e6/camera.k;}
  function leaveFollow(){if(follow){follow=false;before=null;onMove?.({moved:true,follow});}}
  function hit(px,py,touch){
    let nearest=touch?24:14,train=null,place=null;
    for(const item of shown){
      const distance=Math.hypot(item.px-px,item.py-py);
      if(distance<nearest){nearest=distance;train=item;}
    }
    let near=touch?20:12;
    const local=camera.k>=levels.local;
    for(const item of local?places:labels){
      const p=local?item:item.place;
      const [x,y]=toScreen(p.x,p.y),distance=Math.hypot(x-px,y-py);
      if(distance<near){near=distance;place=p;}
    }
    for(const {place:p,side,w} of labels){
      const [x,y]=toScreen(p.x,p.y),reach=w+10;
      if(near>8&&Math.abs(py-y)<13&&(px-x)*side>4&&(px-x)*side<reach&&(!train||nearest>9)){place=p;near=0;}
    }
    return place&&(!train||near<nearest)?{place}:train&&train.key!==selected?.key?{train}:{};
  }
  function pick(px,py,touch){
    const {place,train}=hit(px,py,touch);
    if(place)onSelectStation(place.name);else if(train)onSelectTrain(train.key);
  }
  // A mouse shows what a click would open.
  function hover(event){
    const {place,train}=event?hit(event.clientX,event.clientY,false):{};
    area.classList.toggle('over',Boolean(place||train));
    if(hovered!==(train?.key??null)){hovered=train?.key??null;wake();}
  }
  area.addEventListener('pointerleave',()=>hover(null));
  function release(event){
    if(!pointers.delete(event.pointerId))return;
    if(pointers.size>1){pinch={...pinchState(),trail:[]};return;}
    if(pinch){
      // A quick pinch goes on a little after the fingers leave.
      const [rest]=pointers.values(),{x,y}=pinch,trail=pinch.trail.filter(p=>event.timeStamp-p.t<90),pace=trail.length>1?Math.log(trail.at(-1).k/trail[0].k)/Math.max(16,trail.at(-1).t-trail[0].t):0;
      if(event.type==='pointerup'&&Math.abs(pace)>.0007&&!calm.matches)zoomTo(camera.k*Math.exp(Math.max(-.7,Math.min(.7,pace*120))),x,y,110,pace);
      pinch=null;drag={...rest,travel:Infinity,slop:0,trail:[],from:{...rest}};return;}
    const last=drag;drag=null;area.classList.remove('drag');
    if(!last)return;
    if(event.type!=='pointerup'){comeBack();return;}
    if(last.travel<=last.slop){
      const now=event.timeStamp,double=tapped&&now-tapped.time<300&&Math.hypot(tapped.x-event.clientX,tapped.y-event.clientY)<30;
      tapped=double?null:{time:now,x:event.clientX,y:event.clientY};
      if(double)zoomBy(2,event.clientX,event.clientY);
      else{pick(event.clientX,event.clientY,event.pointerType==='touch');if(!flight)comeBack();}
      return;
    }
    // Let the map glide on after a quick throw.
    const recent=last.trail.filter(p=>event.timeStamp-p.t<90);
    if(recent.length>1&&!calm.matches){
      const a=recent[0],b=recent.at(-1),time=Math.max(16,b.t-a.t),vx=(b.x-a.x)/time,vy=(b.y-a.y)/time;
      if(Math.hypot(vx,vy)>.35){
        const reach=170;
        coast(bounded({...camera,x:camera.x-vx*reach*1e6/camera.k,y:camera.y+vy*reach*1e6/camera.k}),520);return;
      }
    }
    if(!zoom)comeBack();
  }
  // A throw starts fast and only slows down, unlike a flight between two places.
  function coast(to,duration){
    if(calm.matches){camera.x=to.x;camera.y=to.y;cameraChanged();return;}
    const from={...camera},start=performance.now(),token=coast.token={};
    const move=time=>{
      if(coast.token!==token)return;
      if(drag||pinch||flight||zoom||follow){coast.token=null;return;}
      const t=Math.min(1,Math.max(0,(time-start)/duration)),e=1-(1-t)**3;
      camera.x=from.x+(to.x-from.x)*e;camera.y=from.y+(to.y-from.y)*e;cameraChanged();
      if(t<1)requestAnimationFrame(move);else coast.token=null;
    };
    requestAnimationFrame(move);
  }
  function zoomBy(factor,px,py){
    if(px===undefined)[px,py]=middle();
    const from=zoom?.k??flight?.to.k??camera.k,speed=zoom?.speed;
    coast.token=null;touched();zoomTo(from*factor,px,py,120,speed);
  }
  area.addEventListener('pointerdown',event=>{
    if(event.button!==0)return;
    // A tap lets the map finish its way back to the whole country; anywhere else the finger catches it.
    coast.token=zoom=null;if(moved)flight=null;area.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    if(pointers.size>1){drag=null;pinch={...pinchState(),trail:[]};}
    else drag={x:event.clientX,y:event.clientY,travel:0,slop:event.pointerType==='touch'?8:3,trail:[]};
  });
  area.addEventListener('pointermove',event=>{
    const pointer=pointers.get(event.pointerId);
    if(!pointer){if(event.pointerType==='mouse')hover(event);return;}
    pointer.x=event.clientX;pointer.y=event.clientY;
    if(pinch){
      const next=pinchState();
      touched();if(!follow)pan(next.x-pinch.x,next.y-pinch.y);
      zoomAt(next.distance/pinch.distance,next.x,next.y);
      pinch={...next,trail:[...pinch.trail.slice(-11),{k:camera.k,t:event.timeStamp}]};return;
    }
    if(!drag)return;
    const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
    drag.travel+=Math.abs(dx)+Math.abs(dy);drag.x=event.clientX;drag.y=event.clientY;
    drag.trail.push({x:event.clientX,y:event.clientY,t:event.timeStamp});if(drag.trail.length>12)drag.trail.shift();
    if(drag.travel>drag.slop){
      // The finger that stays after a pinch moves the point the zoom ends on.
      if(zoom){zoom.px+=dx;zoom.py+=dy;return;}
      // After a pinch, the finger that is about to leave does not let a followed train go.
      if(follow&&drag.from&&Math.hypot(drag.x-drag.from.x,drag.y-drag.from.y)<=8)return;
      leaveFollow();touched();drawBy(dx,dy);area.classList.add('drag');cameraChanged();
    }
  });
  area.addEventListener('pointerup',release);area.addEventListener('pointercancel',release);
  area.addEventListener('lostpointercapture',event=>{if(event.target===area)release(event);});
  area.addEventListener('wheel',event=>{
    event.preventDefault();
    const amount=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?200:1);
    if(!amount)return;
    // A mouse turns in notches, a trackpad sends small steps that are already smooth.
    const from=zoom?.k??flight?.to.k??camera.k,speed=zoom?.speed,factor=Math.exp(-Math.max(-120,Math.min(120,amount))*(event.ctrlKey&&Math.abs(amount)<50?.01:.0022));
    coast.token=null;touched();zoomTo(from*factor,event.clientX,event.clientY,Math.abs(amount)<50?28:80,speed);
  },{passive:false});
  area.addEventListener('keydown',event=>{
    // The shortcuts of the browser stay its own.
    if(event.ctrlKey||event.altKey||event.metaKey)return;
    const step={ArrowLeft:[60,0],ArrowRight:[-60,0],ArrowUp:[0,60],ArrowDown:[0,-60]}[event.key];
    if(step){leaveFollow();touched();pan(...step);Object.assign(camera,bounded(camera));cameraChanged();}
    else if(event.key==='+'||event.key==='=')zoomBy(1.5);
    else if(event.key==='-')zoomBy(1/1.5);
    else if(event.key==='Home')home();
    else return;
    event.preventDefault();
  });
  function resize(){
    const first=width===1;
    // Old pointer coordinates and coast targets belong to the previous viewport.
    pointers.clear();drag=pinch=tapped=coast.token=zoom=laid=null;area.classList.remove('drag');
    width=area.clientWidth;height=area.clientHeight;
    if(!width||!height)return;
    ratio=Math.min(devicePixelRatio||1,2);
    moving.width=Math.round(width*ratio);moving.height=Math.round(height*ratio);
    ground.resize(width,height,ratio);relabel=true;fit();if(first||!moved)home(false);
    else if(!follow&&(selected||station))reveal((selected??station).x,(selected??station).y);
    cancelAnimationFrame(frame);frame=0;paint(performance.now());
  }
  // While an edge of the window is dragged, the picture stretches: it is drawn at the first change and after the last one.
  let sizing=0;
  new ResizeObserver(()=>{
    if(!sizing)resize();
    clearTimeout(sizing);sizing=setTimeout(()=>{sizing=0;if(area.clientWidth!==width||area.clientHeight!==height)resize();},120);
  }).observe(area);
  moving.addEventListener('contextrestored',renew);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)wake();});
  addEventListener('online',()=>{if(satellite){ground.retry();renew();}});

  return {
    // The opening is over: the trains already known appear in their wave, once the country is in place.
    reveal(delay){open=true;if(!born&&trains.length)born=performance.now()+delay;wake();},
    // Where the whole country is on the screen, or null when the map shows something else.
    country(){
      if(!network||moved)return null;
      const boxes=network.border.map(boundsOf),[left,top]=toScreen(Math.min(...boxes.map(b=>b[0])),Math.max(...boxes.map(b=>b[3]))),[right]=toScreen(Math.max(...boxes.map(b=>b[2])),0);
      return {left,top,width:right-left};
    },
    setNetwork(value){
      network=value;ground.set({network:value});relabel=true;
      const boxes=value.border.map(boundsOf),[west,south,east,north]=[Math.min,Math.min,Math.max,Math.max].map((pick,i)=>pick(...boxes.map(b=>b[i])));
      land=[west,south,east,north];homeY=(south+north)/2;world.classList.add('ready');if(!moved)home(false);wake();
    },
    setPlaces(value){places=value;ground.set({places:value});if(station)station=value.find(p=>p.name===station.name)??station;relabel=true;wake();},
    setTrains(value,now){
      const old=trains;trains=value;clockBase=[now,Date.now()];if(calm.matches||document.hidden)slides.clear();else slides.note(old,value,now,(strain.high?8:2)*1e6/camera.k);if(open&&!born&&value.length)born=performance.now();
      if(selected){
        const old=selected;selected=value.find(t=>t.key===old.key)??null;if(!selected)relabel=true;
        else if(sent&&!follow){
          // A delay is often learnt just after the train was opened: it is then elsewhere, and the map goes there too, unless the visitor has moved it.
          const at=seconds(),[x,y]=positionOf(selected,at),[a,b]=positionOf(old,at),to=flight?.to??camera;
          if(to.x!==sent.x||to.y!==sent.y||to.k!==sent.k)sent=null;
          else if(Math.hypot(x-a,y-b)*to.k/1e6>4){sent=aim(x,y,to.k);flyTo(sent);}
        }
      }
      if(!selected&&follow){follow=false;onMove?.({moved,follow});}
      wake();
    },
    setColors(value){colors=value;ground.set({colors:value});relabel=true;wake();},
    setSatellite(on){
      if(on===satellite)return;
      satellite=on;area.classList.toggle('satellite',on);
      ground.set({satellite:on});relabel=true;if(network)glide(world,{opacity:.2},{duration:420,easing:'ease-out'});wake();
    },
    setFilter(value){filter=value;wake();},
    setFree(value,keep=true){
      const before=middle();free=value;
      if(width===1)return;
      fit();
      if(!moved)home(keep);
      else if((selected||station)&&keep&&!follow){const after=middle();if(Math.hypot(after[0]-before[0],after[1]-before[1])>4)reveal((selected??station).x,(selected??station).y);}
      wake();
    },
    // `go` when the visitor has just opened this train: another train is another subject, so the map goes to it, even when it was already in view.
    selectTrain(train,way,go=false){
      const changed=train?.key!==selected?.key;
      selected=train;station=null;if(!train)follow=false;
      if(train&&changed){
        focus=0;routeStart=performance.now();route={names:[],points:[],ways:[]};
        for(let i=0;i<train.calls.length;i+=3){const s=train.index.stations[train.calls[i]];route.names.push(s[0]);route.points.push([s[1],s[2]]);route.ways.push(i&&way?way(train.calls[i-3],train.calls[i]):null);}
        if(go){
          const [x,y]=positionOf(train,seconds()),next=aim(x,y,Math.max(camera.k,levels.region*1.6));
          moved=true;sent=next;flyTo(next,Math.min(900,520+Math.hypot(next.x-camera.x,next.y-camera.y)*camera.k/1e6*.2));onMove?.({moved,follow});
        }else reveal(train.x,train.y,levels.region*1.6);
      }
      if(changed){if(!go)sent=null;before=null;relabel=true;wake();}
    },
    showJourney(journey){
      if((journey?.id??null)===(trip?.id??null))return;
      trip=null;relabel=true;
      if(journey){
        const legs=[],stops=[],names=new Set();let length=0;
        for(const {train:{index,calls,group},start,end} of journey.trains){
          const points=[],along=[];
          const add=(x,y)=>{along.push(points.length?along.at(-1)+Math.hypot(x-points.at(-1)[0],y-points.at(-1)[1]):0);points.push([x,y]);};
          for(let i=start;i<=end;i+=3){
            const way=i>start?index.path?.(calls[i-3],calls[i]):null,s=index.stations[calls[i]];
            if(way)way.x.forEach((x,n)=>add(x,way.y[n]));else add(s[1],s[2]);
            if(i===start||i===end)names.add(s[0]);
          }
          if(!stops.length)stops.push([...points[0],0]);
          length+=along.at(-1);stops.push([...points.at(-1),length]);legs.push({group,points,along});
        }
        trip={id:journey.id,legs,stops,names,length};tripStart=performance.now();letGo();station=null;follow=false;
        const xs=legs.flatMap(l=>l.points.map(p=>p[0])),ys=legs.flatMap(l=>l.points.map(p=>p[1]));
        let west=Infinity,east=-Infinity,south=Infinity,north=-Infinity;for(const x of xs){west=Math.min(west,x);east=Math.max(east,x);}for(const y of ys){south=Math.min(south,y);north=Math.max(north,y);}
        const k=Math.min(levels.detail,(width-free.left-free.right-90)*1e6/Math.max(1,east-west),(height-free.top-free.bottom-90)*1e6/Math.max(1,north-south));
        moved=true;flyTo(aim((west+east)/2,(south+north)/2,Math.max(minimum(),k)),700);onMove?.({moved,follow});
      }
      wake();
    },
    selectStation(place){
      const left=follow;letGo();follow=false;station=place;relabel=true;if(left)onMove?.({moved,follow});
      if(place)reveal(place.x,place.y,levels.local*1.3);
      wake();
    },
    // The train goes to the middle and stays there, close up or at the present scale; letting go returns to the view of before.
    setFollow(on,close=true){
      if(on&&!follow)before={...camera};
      follow=on&&Boolean(selected);moved=true;
      if(follow){const [x,y]=positionOf(selected,seconds());flyTo(aim(x,y,Math.max(camera.k,close?1700:levels.region*1.6)),700);}
      else if(before){flyTo(before,600);before=null;}
      onMove?.({moved,follow});
    },
    showPosition(x,y){moved=true;flyTo(aim(x,y,Math.max(camera.k,levels.local*1.4)),700);onMove?.({moved,follow});},
    placesInView(limit){
      return places.filter(p=>{const [x,y]=toScreen(p.x,p.y);return x>free.left&&x<width-free.right&&y>free.top&&y<height-free.bottom;}).slice(0,limit);
    },
    trainsInView:()=>trains.filter(t=>{const [x,y]=toScreen(t.x,t.y);return x>free.left&&x<width-free.right&&y>free.top&&y<height-free.bottom;}),
    counts(){return {total:trains.length,visible:trains.filter(t=>wants(t.group)).length};},
    // Whether the map is moving: heavy work waits a moment.
    busy:()=>Boolean(flight||zoom||!rested),
    // The late trains stand out from any distance while their list is open.
    showLate(on){if(marked!==on){marked=on;wake();}},
    zoomBy,home,wake,camera:()=>({...camera})
  };
}
