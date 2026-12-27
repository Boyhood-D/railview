// The map: a still layer (tiles, country, rails, station dots) that follows gestures as one block,
// and a light layer above it that redraws only trains and names.
import {mercator} from './geo.js';
import {positionOf} from './trains.js';
import {sample} from './paths.js';

const $=id=>document.getElementById(id);
const area=$('map'),world=$('world'),tiles=$('tiles'),still=$('still'),moving=$('moving');
const base=still.getContext('2d'),ctx=moving.getContext('2d');
const calm=matchMedia('(prefers-reduced-motion: reduce)');
const MARGIN=.22,CENTRE=[8225000,mercator(46815000)];
const WMTS='https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/';
export const levels={region:200,local:560,detail:1590};

export function createMap({onSelectTrain,onSelectStation,onMove}){
  let width=1,height=1,ratio=1,camera={x:CENTRE[0],y:CENTRE[1],k:80},fitted=80,drawn=null;
  let network=null,places=[],trains=[],shown=[],labels=[],colors={},satellite=false;
  let selected=null,station=null,route=null,routeStart=0,follow=false,filter='all',hovered=null,badges=[],flight=null,born=0,open=false,settle=0,frame=0,timer=0;
  let free={left:0,top:0,right:0,bottom:0},moved=false,clockBase=[0,0],homeY=CENTRE[1];
  const alphas={long:1,regional:0,suburban:0},labelAlpha=new Map(),bounds=new WeakMap(),images=new Map();
  let focus=0,dim=0,ghost=null,lastFrame=0,trip=null,tripStart=0;

  const seconds=()=>clockBase[0]+(Date.now()-clockBase[1])/1000;
  const middle=()=>[(free.left+width-free.right)/2,(free.top+height-free.bottom)/2];
  const toScreen=(x,y)=>[width/2+(x-camera.x)*camera.k/1e6,height/2-(y-camera.y)*camera.k/1e6];
  const toWorld=(px,py)=>[camera.x+(px-width/2)*1e6/camera.k,camera.y-(py-height/2)*1e6/camera.k];
  const wake=()=>{if(!frame)frame=requestAnimationFrame(paint);};
  const minimum=()=>fitted*.75,maximum=()=>Math.max(12000,fitted*150);

  function wants(group){
    return filter==='all'||filter===group;
  }
  function touched(){
    moved=true;flight=null;onMove?.({moved,follow});
  }
  function refreshStill(delay=110){
    clearTimeout(settle);settle=setTimeout(()=>{drawn=null;wake();},delay);
  }
  function cameraChanged(){
    if(drawn){
      const f=camera.k/drawn.k;
      const dx=(drawn.x-camera.x)*camera.k/1e6,dy=-(drawn.y-camera.y)*camera.k/1e6;
      const slackX=width*(.5+MARGIN)*f-width/2,slackY=height*(.5+MARGIN)*f-height/2;
      if(Math.abs(dx)>slackX||Math.abs(dy)>slackY||f>1.8||f<.7)drawn=null;
    }
    if(drawn)refreshStill();
    wake();
  }
  function stop(){flight=null;}
  function zoomAt(factor,px,py){
    if(follow)[px,py]=middle();
    const [wx,wy]=toWorld(px,py);
    camera.k=Math.max(minimum(),Math.min(maximum(),camera.k*factor));
    camera.x=wx-(px-width/2)*1e6/camera.k;camera.y=wy+(py-height/2)*1e6/camera.k;
    cameraChanged();
  }
  function flyTo(target,duration=520,soft=false){
    if(calm.matches){Object.assign(camera,target);flight=null;cameraChanged();return;}
    flight={from:{...camera},to:{...camera,...target},start:performance.now(),duration,soft};wake();
  }
  // The world point that puts (x, y) in the centre of the part not covered by the panel.
  function aim(x,y,k){
    const [mx,my]=middle();
    return {x:x-(mx-width/2)*1e6/k,y:y+(my-height/2)*1e6/k,k};
  }
  function fit(){
    fitted=Math.min((width-free.left-free.right)/4.85,(height-free.top-free.bottom)/3.15);
  }
  function home(animate=true){
    follow=false;moved=false;flight=null;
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

  // Still layer ------------------------------------------------------------------------------
  function boundsOf(line){
    let box=bounds.get(line);
    if(!box){
      box=[Infinity,Infinity,-Infinity,-Infinity];
      for(let i=0;i<line.length;i+=2){
        box[0]=Math.min(box[0],line[i]);box[1]=Math.min(box[1],line[i+1]);
        box[2]=Math.max(box[2],line[i]);box[3]=Math.max(box[3],line[i+1]);
      }
      bounds.set(line,box);
    }
    return box;
  }
  function trace(target,line,step=.4){
    const s=camera.k/1e6,left=width/2-camera.x*s,top=height/2+camera.y*s;
    let lastX,lastY;
    for(let i=0;i<line.length;i+=2){
      const px=left+line[i]*s,py=top-line[i+1]*s;
      if(i&&i<line.length-2&&Math.abs(px-lastX)<step&&Math.abs(py-lastY)<step)continue;
      if(i)target.lineTo(px,py);else target.moveTo(px,py);
      lastX=px;lastY=py;
    }
  }
  // Only the part of a line that can be seen: close up, most of the network is far outside.
  function traceNear(target,line,west,east,south,north){
    const s=camera.k/1e6,left=width/2-camera.x*s,top=height/2+camera.y*s;let on=false;
    for(let i=2;i<line.length;i+=2){
      const ax=line[i-2],ay=line[i-1],bx=line[i],by=line[i+1];
      if(Math.max(ax,bx)<west||Math.min(ax,bx)>east||Math.max(ay,by)<south||Math.min(ay,by)>north){on=false;continue;}
      if(!on)target.moveTo(left+ax*s,top-ay*s);
      target.lineTo(left+bx*s,top-by*s);on=true;
    }
  }
  function drawStill(){
    drawn={...camera};world.style.transform='';
    base.setTransform(ratio,0,0,ratio,width*MARGIN*ratio,height*MARGIN*ratio);
    const x=-width*MARGIN,y=-height*MARGIN,w=width*(1+2*MARGIN),h=height*(1+2*MARGIN);
    base.clearRect(x,y,w,h);
    const s=camera.k/1e6,west=camera.x-w/2/s,east=camera.x+w/2/s,south=camera.y-h/2/s,north=camera.y+h/2/s;
    if(!satellite){base.fillStyle=colors.outside;base.fillRect(x,y,w,h);}
    if(!network)return;
    const near=line=>{const b=boundsOf(line);return b[2]>=west&&b[0]<=east&&b[3]>=south&&b[1]<=north;};
    base.beginPath();
    for(const ring of network.border){trace(base,ring);base.closePath();}
    if(satellite){base.strokeStyle='#ffffffb0';base.lineWidth=1.4;}
    else{
      // The country has a little thickness, like in the opening: seen from far, its edge and its shadow show below.
      const rise=Math.max(0,Math.min(1,(levels.region*1.5-camera.k)/(levels.region*.5)));
      if(rise>0){
        base.save();base.globalAlpha=rise;base.fillStyle=colors.border;base.shadowColor=colors.shade;base.shadowBlur=26*ratio;base.shadowOffsetY=12*ratio;
        base.translate(0,4);base.fill('evenodd');base.restore();
      }
      base.fillStyle=colors.land;base.fill('evenodd');base.strokeStyle=colors.border;base.lineWidth=1;
    }
    base.lineJoin='round';base.stroke();
    if(!satellite){
      base.beginPath();
      for(const lake of network.lakes)if(near(lake)){trace(base,lake);base.closePath();}
      base.fillStyle=colors.water;base.fill('evenodd');base.strokeStyle=colors.shore;base.lineWidth=1;base.stroke();
    }
    base.beginPath();
    for(const rail of network.rails)if(near(rail)){if(camera.k<levels.local)trace(base,rail);else traceNear(base,rail,west,east,south,north);}
    const thick=camera.k<levels.region?1:camera.k<levels.local?1.4:camera.k<levels.detail?2:2.8;
    if(satellite){base.strokeStyle='#0b1216a0';base.lineWidth=thick+2.4;base.stroke();}
    base.strokeStyle=satellite?'#f4f7f8':colors.rail;base.lineWidth=thick;base.stroke();
    // Close up, the lines show their sleepers.
    if(!satellite&&camera.k>=levels.detail){base.setLineDash([1.3,6]);base.lineCap='butt';base.lineWidth=7;base.globalAlpha=.55;base.stroke();base.setLineDash([]);base.globalAlpha=1;}
    const limit=camera.k<levels.region?40:camera.k<levels.local?260:places.length,radius=camera.k<levels.local?1.8:camera.k<levels.detail?2.6:3.6;
    base.beginPath();
    for(let i=0;i<Math.min(limit,places.length);i++){
      const p=places[i];
      if(p.x<west||p.x>east||p.y<south||p.y>north)continue;
      const [px,py]=toScreen(p.x,p.y),r=radius+(i<14?1.1:0);base.moveTo(px+r,py);base.arc(px,py,r,0,Math.PI*2);
    }
    base.fillStyle=satellite?'#ffffff':colors.land;base.fill();base.strokeStyle=satellite?'#0b1216':colors.dot;base.lineWidth=1.3;base.stroke();
    if(satellite)drawTiles(west,east,south,north);
  }
  function drawTiles(west,east,south,north){
    const z=Math.max(8,Math.min(18,Math.round(Math.log2(camera.k*360/256)+(ratio>1?.4:0)))),count=2**z,span=360e6/count;
    const x0=Math.floor((Math.max(west,5.7e6)+180e6)/span),x1=Math.floor((Math.min(east,10.7e6)+180e6)/span);
    const y0=Math.floor((180e6-Math.min(north,54.9e6))/span),y1=Math.floor((180e6-Math.max(south,51.5e6))/span),wanted=new Set();
    for(let tx=x0;tx<=x1;tx++)for(let ty=y0;ty<=y1;ty++)wanted.add(z+'/'+tx+'/'+ty);
    for(const [key,image] of images)if(image.failed&&Date.now()-image.failed>5000)images.delete(key);
    for(const key of wanted)if(!images.has(key)){
      const image=new Image();
      image.decoding='async';image.alt='';image.draggable=false;
      image.onload=()=>{image.classList.add('ready');prune();};
      image.onerror=()=>{image.failed=Date.now();image.remove();prune();};
      image.src=WMTS+key+'.jpeg';images.set(key,image);tiles.append(image);
    }
    // The pictures stop a little outside the country: their edge fades into the background.
    const fade=(edge,from,x,y,w,h)=>{const g=base.createLinearGradient(...edge);g.addColorStop(from,'#26343a');g.addColorStop(1-from,'#26343a00');base.fillStyle=g;base.fillRect(x,y,w,h);};
    const [l,t]=toScreen(x0*span-180e6,180e6-y0*span),[r,b]=toScreen((x1+1)*span-180e6,180e6-(y1+1)*span),d=90,far=1e4;
    base.globalCompositeOperation='source-over';
    fade([0,t,0,t+d],0,-far,t-2,2*far,d+2);fade([0,b-d,0,b],1,-far,b-d,2*far,d+2);
    fade([l,0,l+d,0],0,l-2,-far,d+2,2*far);fade([r-d,0,r,0],1,r-d,-far,d+2,2*far);
    images.wanted=wanted;prune();
    for(const [key,image] of images){
      const [tz,tx,ty]=key.split('/').map(Number),size=360e6/2**tz,[px,py]=toScreen(tx*size-180e6,180e6-ty*size),side=size*camera.k/1e6;
      image.style.cssText=`width:${side+.6}px;height:${side+.6}px;transform:translate(${px}px,${py}px)`;
    }
  }
  function prune(){
    const wanted=images.wanted??new Set();
    const done=[...wanted].every(key=>images.get(key)?.failed||images.get(key)?.classList.contains('ready'));
    for(const [key,image] of images)if(!wanted.has(key)&&(done||images.size>220)){image.remove();images.delete(key);}
  }

  // Moving layer -----------------------------------------------------------------------------
  function layoutLabels(){
    labels=[];
    const boxes=[...document.querySelectorAll('#status,.cluster,#credits')].map(e=>e.getBoundingClientRect()).filter(b=>b.width).map(b=>[b.left-4,b.top-2,b.right+4,b.bottom+2]);
    const s=camera.k/1e6,edge=free.left>20?free.left-4:4,stops=selected&&route?new Set(route.names):trip?trip.names:null;
    const limit=camera.k<levels.region?(width<720?9:14):camera.k<levels.local?40:camera.k<levels.detail?90:240;
    const list=stops?places.filter(p=>stops.has(p.name)):places;
    const first=station?[station,...list.filter(p=>p!==station)]:list;
    ctx.font='600 13px "Helvetica Neue",Helvetica,Arial,sans-serif';
    let tried=0;
    for(const place of first){
      const px=width/2+(place.x-camera.x)*s,py=height/2-(place.y-camera.y)*s;
      if(px<edge||py<10||px>width-20||py>height-10)continue;
      if(!stops&&place!==station&&++tried>limit*2)break;
      if(labels.length>=limit)break;
      const w=ctx.measureText(place.name).width+4;
      let side=0;
      for(const option of [1,-1]){
        const left=option>0?px+7:px-w-7,box=[left-3,py-10,left+w+3,py+10];
        if(left<edge||left+w>width-4||boxes.some(b=>box[0]<b[2]&&box[2]>b[0]&&box[1]<b[3]&&box[3]>b[1]))continue;
        boxes.push(box);side=option;break;
      }
      if(side)labels.push({place,side,w,strong:place.rank>places[Math.min(12,places.length-1)]?.rank||place===station});
    }
  }
  function capsule(target,px,py,angle,length,breadth){
    const c=Math.cos(angle),s=Math.sin(angle),l=length/2,b=breadth/2;
    const at=(u,v)=>[px+u*c-v*s,py+u*s+v*c];
    target.moveTo(...at(-l,-b));target.lineTo(...at(l-b,-b));
    target.quadraticCurveTo(...at(l,-b),...at(l,0));target.quadraticCurveTo(...at(l,b),...at(l-b,b));
    target.lineTo(...at(-l,b));target.closePath();
  }
  // The windscreen shows which way a train goes.
  function screen(target,px,py,angle,length,breadth){
    const c=Math.cos(angle),s=Math.sin(angle),l=length/2,b=breadth/2,at=(u,v)=>[px+u*c-v*s,py+u*s+v*c];
    target.moveTo(...at(l-b*1.35,-b*.62));target.quadraticCurveTo(...at(l-b*.3,-b*.6),...at(l-b*.3,0));target.quadraticCurveTo(...at(l-b*.3,b*.6),...at(l-b*1.35,b*.62));target.closePath();
  }
  const sizes={long:[12,5.4],regional:[9.5,5],suburban:[7.5,4.8]};
  function drawTrains(now,step){
    const far=camera.k<levels.region,grow=far?(width<720?.6:.72):camera.k<levels.local?.92:camera.k<levels.detail?1.2:1.7;
    const quick=calm.matches?1:step/170;
    const target=selected?1:0,shade=selected||trip||station?1:0;focus+=Math.max(-quick,Math.min(quick,target-focus));dim+=Math.max(-quick,Math.min(quick,shade-dim));
    if(selected||focus<=0)ghost=null;
    let busy=Math.abs(focus-target)>.001||Math.abs(dim-shade)>.001,fastest=false;shown=[];badges=[];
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
        const [x,y,angle]=positionOf(train,now),[px,py]=toScreen(x,y);
        train.angle=angle;
        if(px<-20||py<-20||px>width+20||py>height+20)continue;
        if(!train.atPlatform)fastest=true;
        train.px=px;train.py=py;if(goal)shown.push(train);
        (selected||trip||(station?!callsAt(train):dim>0)?faint:strong).push(train);
      }
      for(const [list,alpha] of [[faint,1-.77*dim],[strong,1]]){
        if(!list.length)continue;
        ctx.globalAlpha=alphas[group]*alpha;ctx.beginPath();
        for(const train of list){
          const s=grow*size(train);
          if(s<=0)continue;
          // From far away local trains are dots, so that all of them fit on the map.
          if(far&&group!=='long'){const r=(width<720?2.1:2.6)*s/grow;ctx.moveTo(train.px+r,train.py);ctx.arc(train.px,train.py,r,0,Math.PI*2);}
          else{capsule(ctx,train.px,train.py,train.angle,length*s,breadth*s);if(camera.k>=levels.detail)coaches(ctx,train,now,length*s,breadth*s,group==='long'?2:1);}
        }
        ctx.lineWidth=far?1.5:2.2;ctx.strokeStyle=satellite?'#0b1216':colors.casing;ctx.stroke();
        ctx.fillStyle=satellite?colors.bright[group]:colors[group];ctx.fill();
        if(camera.k>=levels.local){ctx.beginPath();for(const train of list)screen(ctx,train.px,train.py,train.angle,length*grow*size(train),breadth*grow*size(train));ctx.fillStyle=satellite?'#0b1216':colors.casing;ctx.fill();}
        if(alpha!==1||opening)continue;
        const late=list.filter(t=>t.late>=3);
        if(late.length){
          // A ring marks every late train at any scale, also when there is no room for its minutes.
          ctx.beginPath();for(const t of late){const r=far?5.5:length*grow*.5+4;ctx.moveTo(t.px+r,t.py);ctx.arc(t.px,t.py,r,0,Math.PI*2);}
          ctx.lineWidth=1.8;ctx.strokeStyle=satellite?'#ff8d78':colors.late;ctx.stroke();
        }
        for(const t of list)if(camera.k>=levels.detail||t.late>=(far?5:3)||t.key===hovered)badges.push(t);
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
    if(selected)return;
    // Names of towns stay readable: a badge moves below its train, or leaves only the ring.
    for(const {place,side,w} of labels){const [px,py]=toScreen(place.x,place.y),left=side>0?px+7:px-w-7;taken.push([left,py-8,left+w,py+8]);}
    const rank=t=>t.key===hovered?1e4:t.late;
    for(const train of badges.sort((a,b)=>rank(b)-rank(a))){const box=pill(train,train.group,taken)??pill(train,train.group,taken,37);if(box)taken.push(box);}
  }
  function pill(train,group,taken=[],down=0){
    ctx.font='700 11px "Helvetica Neue",Helvetica,Arial,sans-serif';
    // The line, and next to it the delay in minutes. Further out only the delay is shown.
    const name=train.key===hovered&&train!==selected?train.line+'  '+train.destination:camera.k>=levels.detail||train===selected?train.line:'',late=train.late>0?'+'+train.late:'';
    const a=name?ctx.measureText(name).width+10:0,b=late?ctx.measureText(late).width+10:0,left=train.px-(a+b)/2,top=train.py-(train===selected?39:27)+down,box=[left-2,top-2,left+a+b+2,top+19];
    if(taken.some(o=>box[0]<o[2]&&box[2]>o[0]&&box[1]<o[3]&&box[3]>o[1]))return null;
    ctx.save();ctx.beginPath();ctx.roundRect(left,top,a+b,17,6);ctx.clip();
    ctx.fillStyle=satellite?colors.bright[group]:colors[group];ctx.fillRect(left,top,a,17);
    ctx.fillStyle=satellite?'#fff':colors.text;ctx.fillRect(left+a,top,b,17);
    ctx.fillStyle=satellite?'#10191f':colors.casing;
    if(name)ctx.fillText(name,left+5,top+12.5);
    if(late)ctx.fillText(late,left+a+5,top+12.5);
    ctx.restore();return box;
  }
  // The route of a train just closed fades away instead of vanishing.
  function letGo(){if(selected&&route)ghost=selected;selected=null;}
  function drawRoute(time){
    const shownTrain=selected??ghost;
    if(!route||!shownTrain)return false;
    const progress=calm.matches?1:Math.min(1,(time-routeStart)/600),eased=1-(1-progress)**3;
    const color=satellite?colors.bright[shownTrain.group]:colors[shownTrain.group];
    const [x,y]=positionOf(shownTrain,seconds()),here=toScreen(x,y),points=route.points.map(p=>toScreen(p[0],p[1]));
    const cut=Math.min(points.length,Math.floor(shownTrain.pos/3)+(shownTrain.atPlatform?1:0));
    // Follow the rails between stops; the current leg is split where the train is.
    const past=[points[0]],ahead=[here];
    for(let i=1;i<points.length;i++){
      const way=route.ways[i],leg=way?way.x.map((px,n)=>toScreen(px,way.y[n])):[points[i]];
      if(i<cut)past.push(...leg);
      else if(i>cut||!way||shownTrain.atPlatform)ahead.push(...leg);
      else{
        const done=Math.max(0,Math.min(1,(seconds()+shownTrain.offset-shownTrain.start)/(shownTrain.end-shownTrain.start)))*way.along.at(-1);
        leg.forEach((p,n)=>(way.along[n]<done?past:ahead).push(p));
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
      ctx.beginPath();points.forEach((p,i)=>{if(i&&along[i-1]>left)return;const [px,py]=toScreen(...p);if(i)ctx.lineTo(px,py);else ctx.moveTo(px,py);});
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
      target.moveTo(...at(-l,-b));target.lineTo(...at(l,-b));target.lineTo(...at(l,b));target.lineTo(...at(-l,b));target.closePath();
    }
  }
  function drawSelected(){
    if(!selected)return;
    const [x,y,angle]=positionOf(selected,seconds()),[px,py]=toScreen(x,y),color=satellite?colors.bright[selected.group]:colors[selected.group];
    selected.px=px;selected.py=py;shown.push(selected);
    ctx.globalAlpha=.24*focus;ctx.fillStyle=color;ctx.beginPath();ctx.arc(px,py,12+8*focus,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;
    const size=1.3+.6*focus,many=camera.k>=levels.region?2:0;
    ctx.beginPath();if(many)coaches(ctx,selected,seconds(),12*size,5.6*size,many);
    capsule(ctx,px,py,angle,12*size,5.6*size);
    ctx.lineJoin='round';ctx.lineWidth=3.4;ctx.strokeStyle=satellite?'#fff':colors.casing;ctx.stroke();ctx.fillStyle=color;ctx.fill();
    ctx.beginPath();screen(ctx,px,py,angle,12*size,5.6*size);ctx.fillStyle=satellite?'#0b1216':colors.casing;ctx.fill();
  }
  function drawLabels(step){
    const wanted=new Map(labels.map(l=>[l.place.name,l])),quick=calm.matches?1:step/160;
    for(const [name,entry] of labelAlpha)if(!wanted.has(name)){
      entry.alpha-=quick;if(entry.alpha<=0)labelAlpha.delete(name);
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
  function paint(time){
    frame=0;clearTimeout(timer);
    if(document.hidden||!width)return;
    const step=Math.min(60,time-lastFrame||16);lastFrame=time;
    if(flight){
      const t=Math.min(1,(time-flight.start)/flight.duration),e=flight.soft?1-(1-t)**3:t<.5?4*t**3:1-(-2*t+2)**3/2,{from,to}=flight;
      // Zoom moves evenly on a logarithmic scale; the centre follows what is seen on screen.
      camera.k=from.k*(to.k/from.k)**e;
      const p=Math.abs(to.k-from.k)<1e-6*from.k?e:(1/from.k-1/camera.k)/(1/from.k-1/to.k);
      camera.x=from.x+(to.x-from.x)*p;camera.y=from.y+(to.y-from.y)*p;
      if(t>=1)flight=null;
      cameraChanged();
    }else if(follow&&selected){
      const [x,y]=positionOf(selected,seconds()),next=aim(x,y,camera.k);
      if(Math.hypot(next.x-camera.x,next.y-camera.y)*camera.k/1e6>.25){Object.assign(camera,next);cameraChanged();}
    }
    if(!drawn){drawStill();layoutLabels();}
    else{
      const f=camera.k/drawn.k,dx=(drawn.x-camera.x)*camera.k/1e6,dy=-(drawn.y-camera.y)*camera.k/1e6;
      world.style.transform=f===1&&!dx&&!dy?'':`translate(${dx}px,${dy}px) scale(${f})`;
    }
    ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,width,height);
    if(!network)return;
    const growing=drawRoute(time)||drawJourney(time),{busy,fastest}=drawTrains(seconds(),step);
    drawSelected();
    const fading=drawLabels(step);drawBadges();
    if(flight||growing||busy||fading||(selected?focus<1:focus>0))wake();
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
  function leaveFollow(){if(follow){follow=false;onMove?.({moved:true,follow});}}
  function hit(px,py,touch){
    let nearest=touch?24:14,train=null,place=null;
    for(const item of shown){
      const distance=Math.hypot(item.px-px,item.py-py);
      if(distance<nearest){nearest=distance;train=item;}
    }
    let near=touch?20:12;
    for(const {place:p} of camera.k>=levels.local?places.map(place=>({place})):labels){
      const [x,y]=toScreen(p.x,p.y),distance=Math.hypot(x-px,y-py);
      if(distance<near){near=distance;place=p;}
    }
    for(const {place:p,side} of labels){
      const [x,y]=toScreen(p.x,p.y),w=ctx.measureText(p.name).width+14;
      if(near>8&&Math.abs(py-y)<13&&(px-x)*side>4&&(px-x)*side<w&&(!train||nearest>9)){place=p;near=0;}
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
    if(pointers.size>1){pinch=pinchState();return;}
    if(pinch){const [rest]=pointers.values();pinch=null;drag={...rest,travel:Infinity,slop:0,trail:[]};return;}
    const last=drag;drag=null;area.classList.remove('drag');
    if(!last||event.type!=='pointerup')return;
    if(last.travel<=last.slop){
      const now=event.timeStamp,double=tapped&&now-tapped.time<300&&Math.hypot(tapped.x-event.clientX,tapped.y-event.clientY)<30;
      tapped=double?null:{time:now,x:event.clientX,y:event.clientY};
      if(double)zoomBy(2,event.clientX,event.clientY);else pick(event.clientX,event.clientY,event.pointerType==='touch');
      return;
    }
    // Let the map glide on after a quick throw.
    const recent=last.trail.filter(p=>event.timeStamp-p.t<90);
    if(recent.length>1&&!calm.matches){
      const a=recent[0],b=recent.at(-1),time=Math.max(16,b.t-a.t),vx=(b.x-a.x)/time,vy=(b.y-a.y)/time;
      if(Math.hypot(vx,vy)>.35){
        const from={...camera},reach=170;
        flight={from,to:{...camera,x:camera.x-vx*reach*1e6/camera.k,y:camera.y+vy*reach*1e6/camera.k},start:performance.now()-190,duration:640};
        glide();
      }
    }
  }
  // A throw starts fast and only slows down, unlike a flight between two places.
  function glide(){
    const {from,to}=flight,start=performance.now();flight=null;
    const token=glide.token={};
    const move=time=>{
      if(glide.token!==token||drag||pinch||flight)return;
      const t=Math.min(1,Math.max(0,(time-start)/520)),e=1-(1-t)**3;
      camera.x=from.x+(to.x-from.x)*e;camera.y=from.y+(to.y-from.y)*e;cameraChanged();
      if(t<1)requestAnimationFrame(move);
    };
    requestAnimationFrame(move);
  }
  function zoomBy(factor,px,py){
    if(px===undefined)[px,py]=middle();
    const k=Math.max(minimum(),Math.min(maximum(),(flight?.to.k??camera.k)*factor)),[wx,wy]=toWorld(px,py);
    touched();flyTo(follow&&selected?aim(...positionOf(selected,seconds()).slice(0,2),k):{k,x:wx-(px-width/2)*1e6/k,y:wy+(py-height/2)*1e6/k},320,true);
  }
  area.addEventListener('pointerdown',event=>{
    if(event.button!==0)return;
    glide.token=null;flight=null;area.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    if(pointers.size>1){drag=null;pinch=pinchState();}
    else drag={x:event.clientX,y:event.clientY,travel:0,slop:event.pointerType==='touch'?8:3,trail:[]};
  });
  area.addEventListener('pointermove',event=>{
    const pointer=pointers.get(event.pointerId);
    if(!pointer){if(event.pointerType==='mouse')hover(event);return;}
    pointer.x=event.clientX;pointer.y=event.clientY;
    if(pinch){
      const next=pinchState();
      touched();if(!follow)pan(next.x-pinch.x,next.y-pinch.y);
      zoomAt(next.distance/pinch.distance,next.x,next.y);pinch=next;return;
    }
    if(!drag)return;
    const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
    drag.travel+=Math.abs(dx)+Math.abs(dy);drag.x=event.clientX;drag.y=event.clientY;
    drag.trail.push({x:event.clientX,y:event.clientY,t:event.timeStamp});if(drag.trail.length>12)drag.trail.shift();
    if(drag.travel>drag.slop){leaveFollow();touched();pan(dx,dy);area.classList.add('drag');cameraChanged();}
  });
  area.addEventListener('pointerup',release);area.addEventListener('pointercancel',release);
  area.addEventListener('wheel',event=>{
    event.preventDefault();
    const amount=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?200:1);
    if(!amount)return;
    glide.token=null;touched();zoomAt(Math.exp(-Math.max(-120,Math.min(120,amount))*(event.ctrlKey?.01:.0022)),event.clientX,event.clientY);
  },{passive:false});
  area.addEventListener('keydown',event=>{
    const step={ArrowLeft:[60,0],ArrowRight:[-60,0],ArrowUp:[0,60],ArrowDown:[0,-60]}[event.key];
    if(step){leaveFollow();touched();pan(...step);cameraChanged();}
    else if(event.key==='+'||event.key==='=')zoomBy(1.5);
    else if(event.key==='-')zoomBy(1/1.5);
    else if(event.key==='Home')home();
    else return;
    event.preventDefault();
  });
  function resize(){
    const first=width===1;
    width=area.clientWidth;height=area.clientHeight;
    if(!width||!height)return;
    ratio=Math.min(devicePixelRatio||1,2);
    moving.width=Math.round(width*ratio);moving.height=Math.round(height*ratio);
    still.width=Math.round(width*(1+2*MARGIN)*ratio);still.height=Math.round(height*(1+2*MARGIN)*ratio);
    still.style.cssText=`left:${-MARGIN*100}%;top:${-MARGIN*100}%;width:${100+200*MARGIN}%;height:${100+200*MARGIN}%`;
    fit();drawn=null;if(first||!moved)home(false);
    else if(!follow&&(selected||station))reveal((selected??station).x,(selected??station).y);
    cancelAnimationFrame(frame);frame=0;paint(performance.now());
  }
  new ResizeObserver(resize).observe(area);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)wake();});
  addEventListener('online',()=>{if(satellite){drawn=null;wake();}});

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
      network=value;
      let south=Infinity,north=-Infinity;
      for(const ring of value.border){const b=boundsOf(ring);south=Math.min(south,b[1]);north=Math.max(north,b[3]);}
      homeY=(south+north)/2;drawn=null;world.classList.add('ready');if(!moved)home(false);wake();
    },
    setPlaces(value){places=value;if(station)station=value.find(p=>p.name===station.name)??station;drawn=null;wake();},
    setTrains(value,now){
      trains=value;clockBase=[now,Date.now()];if(open&&!born&&value.length)born=performance.now();
      if(selected){selected=value.find(t=>t.key===selected.key)??null;if(!selected)drawn=null;}
      if(!selected&&follow){follow=false;onMove?.({moved,follow});}
      wake();
    },
    setColors(value){colors=value;drawn=null;wake();},
    setSatellite(on){
      satellite=on;area.classList.toggle('satellite',on);
      if(!on){for(const image of images.values())image.remove();images.clear();images.wanted=null;}
      drawn=null;wake();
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
    selectTrain(train,way){
      const changed=train?.key!==selected?.key;
      selected=train;station=null;if(!train)follow=false;
      if(train&&changed){
        focus=0;routeStart=performance.now();route={names:[],points:[],ways:[]};
        for(let i=0;i<train.calls.length;i+=3){const s=train.index.stations[train.calls[i]];route.names.push(s[0]);route.points.push([s[1],s[2]]);route.ways.push(i&&way?way(train.calls[i-3],train.calls[i]):null);}
        reveal(train.x,train.y,levels.region*1.6);
      }
      if(changed){drawn=null;wake();}
    },
    showJourney(journey){
      if((journey?.id??null)===(trip?.id??null))return;
      trip=null;drawn=null;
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
      const left=follow;letGo();follow=false;station=place;drawn=null;if(left)onMove?.({moved,follow});
      if(place)reveal(place.x,place.y,levels.local*1.3);
      wake();
    },
    setFollow(on){
      follow=on&&Boolean(selected);moved=true;
      if(follow)flyTo(aim(selected.x,selected.y,Math.max(camera.k,1700)),700);
      onMove?.({moved,follow});
    },
    showPosition(x,y){moved=true;flyTo(aim(x,y,Math.max(camera.k,levels.local*1.4)),700);onMove?.({moved,follow});},
    placesInView(limit){
      return places.filter(p=>{const [x,y]=toScreen(p.x,p.y);return x>free.left&&x<width-free.right&&y>free.top&&y<height-free.bottom;}).slice(0,limit);
    },
    trainsInView:()=>trains.filter(t=>{const [x,y]=toScreen(t.x,t.y);return x>free.left&&x<width-free.right&&y>free.top&&y<height-free.bottom;}),
    counts(){return {total:trains.length,visible:trains.filter(t=>wants(t.group)).length};},
    zoomBy,home,wake,camera:()=>({...camera})
  };
}
