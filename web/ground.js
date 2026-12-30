// The ground of the map: satellite pictures, country, lakes, rails and station dots.
// It is drawn piece by piece on a hidden sheet while the last sheet follows the gesture, so a zoom never waits for it.
import {createBorder,inside,mercator} from './geo.js';
import {strain} from './strain.js';

const WMTS='https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/';
const MARGIN=.22,PIXELS=16e6;
export const levels={region:200,local:560,detail:1590};
// Sizes grow evenly with the scale: nothing jumps from one level to the next.
export function ramp(k,steps){
  if(k<=steps[0][0])return steps[0][1];
  for(let i=1;i<steps.length;i++)if(k<steps[i][0]){
    const [a,from]=steps[i-1],[b,to]=steps[i];
    return from+(to-from)*Math.log(k/a)/Math.log(b/a);
  }
  return steps.at(-1)[1];
}
// Neighbouring lines one after the other, strip by strip: a path through close lines covers a small part of the sheet.
// One that goes round the whole country costs a graphics card the whole sheet, each time it is drawn.
export function neighbours(lines){
  const STRIP=250000,at=new Map(lines.map(line=>{const [west,south,east,north]=boundsOf(line);return [line,[Math.floor((south+north)/2/STRIP),west+east]];}));
  return [...lines].sort((a,b)=>{const [row,x]=at.get(a),[other,y]=at.get(b);return row-other||(row%2?y-x:x-y);});
}
// The box around a line, measured once.
const bounds=new WeakMap();
export function boundsOf(line){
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

export function createGround(restore){
  const world=document.getElementById('world'),tiles=document.getElementById('tiles'),images=new Map();
  const sheet=(canvas,margin)=>({canvas,ctx:canvas.getContext('2d'),margin,scale:1,view:null});
  let front=sheet(document.getElementById('still'),MARGIN),back=sheet(document.createElement('canvas'),MARGIN);
  // The whole country, kept under the sheets: a fast zoom out shows it at the edges until the next sheet is ready.
  const under=sheet(document.createElement('canvas'),0);
  for(const {canvas} of [front,back,under])canvas.addEventListener('contextrestored',restore);
  world.insertBefore(under.canvas,front.canvas);world.append(back.canvas);
  // The same for the satellite: a few light pictures of the whole country stay below the others.
  const floor=document.createElement('div');floor.className='tiles';world.prepend(floor);
  let width=1,height=1,dense=1,redo=false,network=null,places=[],colors={},satellite=false,home=null;
  let border=null,rails=[],swiss=new WeakMap(),stale=true,job=null,fading=0,shadow=null,tileView=null,last=null,pace={x:0,y:0,k:0};

  const same=(a,b)=>a.x===b.x&&a.y===b.y&&a.k===b.k;
  const offset=(view,camera)=>[(view.x-camera.x)*camera.k/1e6,(camera.y-view.y)*camera.k/1e6,camera.k/view.k];
  // Whether a sheet still fills the screen, with some room to spare.
  function covers(view,camera,spare=0){
    const [dx,dy,f]=offset(view,camera);
    return Math.abs(dx)<=width*((.5+MARGIN)*f-.5)-spare&&Math.abs(dy)<=height*((.5+MARGIN)*f-.5)-spare;
  }
  function place(element,view,camera){
    let [dx,dy,f]=offset(view,camera);
    // At its own scale a sheet lies on whole pixels, so its lines stay sharp.
    if(f===1){dx=Math.round(dx*dense)/dense;dy=Math.round(dy*dense)/dense;}
    element.style.transform=f===1&&!dx&&!dy?'':`translate(${dx}px,${dy}px) scale(${f})`;
  }
  // The soft shadow is blurred once; after that it is only a picture.
  function shadowOf(){
    if(shadow)return shadow;
    const boxes=network.border.map(boundsOf),west=Math.min(...boxes.map(b=>b[0])),east=Math.max(...boxes.map(b=>b[2])),south=Math.min(...boxes.map(b=>b[1])),north=Math.max(...boxes.map(b=>b[3]));
    const s=700/(east-west),near=700/((east-west)*home.k/1e6),pad=70*near,canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    canvas.addEventListener('contextrestored',()=>{if(shadow?.canvas===canvas){shadow=null;restore();}});
    canvas.width=700+2*pad;canvas.height=(north-south)*s+2*pad;
    ctx.shadowColor=colors.shade;ctx.shadowBlur=26*near;ctx.shadowOffsetY=12*near;ctx.beginPath();
    for(const ring of network.border)for(let i=0;i<ring.length;i+=8)ctx[i?'lineTo':'moveTo'](pad+(ring[i]-west)*s,pad+(north-ring[i+1])*s);
    ctx.fillStyle=colors.border;ctx.fill('evenodd');
    return shadow={canvas,west:west-pad/s,north:north+pad/s,width:canvas.width/s,height:canvas.height/s};
  }
  // Whether a lake touches the country, looked at once.
  function ours(lake){
    if(!swiss.has(lake)){
      border??=createBorder(network.border);let found=false;
      for(let i=0;i<lake.length&&!found;i+=6)found=inside(border,lake[i],lake[i+1]);
      swiss.set(lake,found);
    }
    return swiss.get(lake);
  }
  // Every `yield` is a place to stop until the next frame.
  function* paint({ctx,margin,scale},view){
    const s=view.k/1e6,w=width*(1+2*margin),h=height*(1+2*margin),x=-width*margin,y=-height*margin,left=width/2-view.x*s,top=height/2+view.y*s;
    const west=view.x-w/2/s,east=view.x+w/2/s,south=view.y-h/2/s,north=view.y+h/2/s;
    ctx.setTransform(scale,0,0,scale,-x*scale,-y*scale);ctx.globalAlpha=1;ctx.lineJoin='round';ctx.lineCap='butt';ctx.setLineDash([]);
    ctx.clearRect(x,y,w,h);
    if(!satellite){ctx.fillStyle=colors.outside;ctx.fillRect(x,y,w,h);}
    if(!network)return;
    const detail=Math.max(.4,.8/scale),near=line=>{const b=boundsOf(line);return b[2]>=west&&b[0]<=east&&b[3]>=south&&b[1]<=north;};
    // A shape keeps its detail on the sheet; far outside it only has to go round.
    const shape=(path,ring)=>{
      let lastX,lastY;
      for(let i=0;i<ring.length;i+=2){
        const px=left+ring[i]*s,py=top-ring[i+1]*s,step=px<x-60||px>x+w+60||py<y-60||py>y+h+60?40:detail;
        if(i&&Math.abs(px-lastX)<step&&Math.abs(py-lastY)<step)continue;
        if(i)path.lineTo(px,py);else path.moveTo(px,py);
        lastX=px;lastY=py;
      }
      path.closePath();
    };
    // Only the part of a line that can be seen.
    const trace=(path,line)=>{
      let on=false,lastX,lastY,drawn=0;
      for(let i=2;i<line.length;i+=2){
        const ax=line[i-2],ay=line[i-1],bx=line[i],by=line[i+1];
        if(Math.max(ax,bx)<west||Math.min(ax,bx)>east||Math.max(ay,by)<south||Math.min(ay,by)>north){on=false;continue;}
        if(!on){lastX=left+ax*s;lastY=top-ay*s;path.moveTo(lastX,lastY);on=true;}
        const px=left+bx*s,py=top-by*s;
        if(i<line.length-2&&Math.abs(px-lastX)<detail&&Math.abs(py-lastY)<detail)continue;
        path.lineTo(px,py);lastX=px;lastY=py;drawn+=2;
      }
      return drawn;
    };
    const country=new Path2D();
    for(const ring of network.border)shape(country,ring);
    yield;
    if(satellite){ctx.strokeStyle='#ffffffb0';ctx.lineWidth=1.4;}
    else{
      // The country has a little thickness, like in the opening: seen from far, its edge and its shadow show below.
      const rise=Math.max(0,Math.min(1,3-view.k/100));
      if(rise>0){
        const shade=shadowOf();
        ctx.globalAlpha=rise;ctx.drawImage(shade.canvas,left+shade.west*s,top-shade.north*s,shade.width*s,shade.height*s);
        ctx.translate(0,4);ctx.fillStyle=colors.border;ctx.fill(country,'evenodd');ctx.translate(0,-4);ctx.globalAlpha=1;
        yield;
      }
      ctx.fillStyle=colors.land;ctx.fill(country,'evenodd');ctx.strokeStyle=colors.border;ctx.lineWidth=1;
    }
    ctx.stroke(country);
    yield;
    if(!satellite){
      const water=new Path2D();
      // Seen whole, the country only shows its own large lakes: the others come with the zoom.
      const least=ramp(view.k/home.k,[[1.1,26],[2.4,0]])/s,whole=view.k<home.k*1.6;
      for(const lake of network.lakes)if(near(lake)){const b=boundsOf(lake);if(Math.max(b[2]-b[0],b[3]-b[1])>=least&&(!whole||ours(lake)))shape(water,lake);}
      yield;
      ctx.fillStyle=colors.water;ctx.fill(water,'evenodd');ctx.strokeStyle=colors.shore;ctx.lineWidth=1;ctx.stroke(water);
      yield;
    }
    const batches=[];let points=Infinity;
    for(const rail of rails)if(near(rail)){
      if(points>5000){if(batches.length)yield;batches.push(new Path2D());points=0;}
      points+=trace(batches.at(-1),rail);
    }
    const thick=ramp(view.k,[[150,1],[400,1.4],[1100,2],[3000,2.8]]);
    // On a thin line nobody sees the shape of a corner, but a round one costs much more.
    if(thick<=2&&!satellite)ctx.lineJoin='bevel';
    if(satellite)for(const batch of batches){ctx.strokeStyle='#0b1216a0';ctx.lineWidth=thick+2.4;ctx.stroke(batch);yield;}
    for(const batch of batches){ctx.strokeStyle=satellite?'#f4f7f8':colors.rail;ctx.lineWidth=thick;ctx.stroke(batch);yield;}
    // Close up, the lines show their sleepers.
    const sleepers=satellite?0:ramp(view.k,[[1300,0],[2200,.55]]);
    if(sleepers){
      ctx.setLineDash([1.3,6]);ctx.lineWidth=7;ctx.globalAlpha=sleepers;
      for(const batch of batches){ctx.stroke(batch);yield;}
      ctx.setLineDash([]);ctx.globalAlpha=1;
    }
    const limit=view.k<levels.region?40:view.k<levels.local?260:places.length,radius=ramp(view.k,[[200,1.8],[700,2.6],[2000,3.6]]);
    ctx.beginPath();
    for(let i=0;i<Math.min(limit,places.length);i++){
      const p=places[i];
      if(p.x<west||p.x>east||p.y<south||p.y>north)continue;
      const px=left+p.x*s,py=top-p.y*s,r=radius+(i<14?1.1:0);ctx.moveTo(px+r,py);ctx.arc(px,py,r,0,Math.PI*2);
    }
    ctx.fillStyle=satellite?'#ffffff':colors.land;ctx.fill();ctx.strokeStyle=satellite?'#0b1216':colors.dot;ctx.lineWidth=1.3;ctx.stroke();
    if(!satellite)return;
    // The pictures stop a little outside the country: their edge fades into the background.
    const {span,x0,x1,y0,y1}=pictures(view),fade=(edge,from,...box)=>{const g=ctx.createLinearGradient(...edge);g.addColorStop(from,'#26343a');g.addColorStop(1-from,'#26343a00');ctx.fillStyle=g;ctx.fillRect(...box);};
    const l=left+(x0*span-180e6)*s,r=left+((x1+1)*span-180e6)*s,t=top-(180e6-y0*span)*s,b=top-(180e6-(y1+1)*span)*s,d=90,far=1e4;
    fade([0,t,0,t+d],0,-far,t-2,2*far,d+2);fade([0,b-d,0,b],1,-far,b-d,2*far,d+2);
    fade([l,0,l+d,0],0,l-2,-far,d+2,2*far);fade([r-d,0,r,0],1,r-d,-far,d+2,2*far);
  }

  // Satellite pictures -----------------------------------------------------------------------
  function pictures(view,level){
    const s=view.k/1e6,w=level?Infinity:width*(.5+MARGIN)/s,h=level?Infinity:height*(.5+MARGIN)/s;
    const z=level??Math.max(8,Math.min(18,Math.round(Math.log2(view.k*360/256)+(devicePixelRatio>1?.4:0)))),span=360e6/2**z;
    return {z,span,x0:Math.floor((Math.max(view.x-w,5.7e6)+180e6)/span),x1:Math.floor((Math.min(view.x+w,10.7e6)+180e6)/span),
      y0:Math.floor((180e6-Math.min(view.y+h,54.9e6))/span),y1:Math.floor((180e6-Math.max(view.y-h,51.5e6))/span)};
  }
  const styleOf=(view,tz,tx,ty)=>{
    const s=view.k/1e6,size=360e6/2**tz,side=size*s;
    return `width:${side+.6}px;height:${side+.6}px;transform:translate(${width/2+(tx*size-180e6-view.x)*s}px,${height/2-(180e6-ty*size-view.y)*s}px)`;
  };
  function picture(key,parent){
    const image=new Image();
    image.decoding='async';image.alt='';image.draggable=false;image.src=WMTS+key+'.jpeg';parent.append(image);
    return image;
  }
  function placeFloor(){
    floor.replaceChildren();
    if(!satellite||!home)return;
    const {z,x0,x1,y0,y1}=pictures(home,8);
    for(let tx=x0;tx<=x1;tx++)for(let ty=y0;ty<=y1;ty++){
      const image=picture(z+'/'+tx+'/'+ty,floor);
      image.style.cssText=styleOf(home,z,tx,ty);image.onload=()=>image.classList.add('ready');
    }
  }
  function placePictures(view){
    tileView=view;
    const {z,x0,x1,y0,y1}=pictures(view),wanted=new Set();
    for(let tx=x0;tx<=x1;tx++)for(let ty=y0;ty<=y1;ty++)wanted.add(z+'/'+tx+'/'+ty);
    for(const [key,image] of images)if(image.failed&&Date.now()-image.failed>5000)images.delete(key);
    for(const key of wanted)if(!images.has(key)){
      const image=picture(key,tiles);images.set(key,image);
      image.onload=()=>{image.classList.add('ready');prune();};
      image.onerror=()=>{image.failed=Date.now();image.remove();prune();};
    }
    images.wanted=wanted;prune();
    for(const [key,image] of images)image.style.cssText=styleOf(view,...key.split('/').map(Number));
  }
  function prune(){
    const wanted=images.wanted??new Set();
    const done=[...wanted].every(key=>images.get(key)?.failed||images.get(key)?.classList.contains('ready'));
    for(const [key,image] of images)if(!wanted.has(key)&&(done||images.size>220)){image.remove();images.delete(key);}
  }

  // Sheets -----------------------------------------------------------------------------------
  function start(view,layer=back){layer.view=null;job={layer,view:{...view},work:paint(layer,view),done:false};}
  function work(milliseconds,pieces){
    const end=performance.now()+milliseconds;
    do job.done=job.work.next().done;while(!job.done&&--pieces>0&&performance.now()<end);
  }
  // The new sheet comes over the old one: the lines change width without a jump, even on the way.
  function swap(time){
    [front,back]=[back,front];front.view=job.view;job=null;redo=false;
    front.canvas.style.zIndex=2;back.canvas.style.zIndex=1;front.canvas.style.opacity=1;
    if(satellite)placePictures(front.view);
    front.canvas.animate([{opacity:0},{opacity:1}],{duration:time,easing:'linear'});fading=performance.now()+time+10;
  }
  // Where the gesture will be in a moment: the next sheet is drawn for that place.
  function ahead(camera,goal){
    const reach=140,k=camera.k*Math.max(.7,Math.min(1.3,Math.exp(pace.k*reach)));
    if(goal&&Math.abs(Math.log(goal.k/camera.k))<=Math.abs(Math.log(k/camera.k))+.02)return goal;
    const most=MARGIN*.7e6/k,shift=(v,side)=>Math.max(-most*side,Math.min(most*side,v*reach));
    return {k,x:camera.x+shift(pace.x,width),y:camera.y+shift(pace.y,height)};
  }
  return {
    resize(w,h,ratio){
      width=w;height=h;dense=ratio;home={x:8225000,y:mercator(46815000),k:Math.min(w/4.85,h/3.15)};
      // Phones and very large screens limit how many pixels a canvas may hold.
      for(const layer of [front,back,under]){
        const x=w*(1+2*layer.margin),y=h*(1+2*layer.margin),{canvas}=layer;
        layer.scale=Math.min(ratio,Math.sqrt(PIXELS/(x*y)))*(layer===under?.5:1);canvas.width=Math.round(x*layer.scale);canvas.height=Math.round(y*layer.scale);
        canvas.style.left=-100*layer.margin+'%';canvas.style.top=-100*layer.margin+'%';canvas.style.width=100+200*layer.margin+'%';canvas.style.height=100+200*layer.margin+'%';
      }
      shadow=null;placeFloor();this.renew();
    },
    set(value){
      if('network' in value){network=value.network;border=null;rails=neighbours(network?.rails??[]);}
      if(value.places)places=value.places;
      if(value.colors)colors=value.colors;
      if('satellite' in value){
        satellite=value.satellite;
        if(!satellite){for(const image of images.values())image.remove();images.clear();images.wanted=null;tileView=null;}
        placeFloor();
      }
      // Only the dots change: the present sheet stays until the next one is ready.
      if(value.places&&Object.keys(value).length===1&&front.view){redo=true;job=null;under.view=null;return;}
      shadow=null;this.renew();
    },
    // The connection is back: pictures that never came are asked for again.
    retry(){for(const [key,image] of images)if(image.failed)images.delete(key);if([...floor.children].some(image=>image.complete&&!image.naturalWidth))placeFloor();},
    renew(){stale=true;job=null;under.view=null;},
    // One frame: the sheets follow the camera, and the next one goes on. Says whether there is more to do.
    follow(camera,rest,goal){
      // A sheet of the right scale slides with the map: it is drawn again when its edge comes near, not at each step.
      const fits=view=>view.k===camera.k&&covers(view,camera,Math.min(width,height)*.1),good=view=>!redo&&fits(view);
      if(!home)return {fresh:false,busy:false};
      const now=performance.now(),beat=Math.max(16,Math.min(100,last?now-last.time:16));let fresh=false;
      if(last&&now>last.time){
        const time=Math.max(8,now-last.time),blend=time>120?1:.5,next={x:(camera.x-last.x)/time,y:(camera.y-last.y)/time,k:Math.log(camera.k/last.k)/time};
        for(const key of ['x','y','k'])pace[key]+=(next[key]-pace[key])*blend;
      }
      last={...camera,time:now};
      if(stale||!front.view){
        stale=redo=false;fading=0;start(camera,front);work(Infinity,Infinity);front.view=job.view;job=null;fresh=true;
        front.canvas.style.opacity=1;back.canvas.style.opacity=0;
        if(satellite)placePictures(front.view);
      }
      if(fading&&now>=fading){fading=0;back.canvas.style.opacity=0;}
      if(rest&&job&&job.layer===back&&!fits(job.view)&&covers(front.view,camera))job=null;
      if(!job&&!fading){
        const f=camera.k/front.view.k,near=goal&&Math.abs(Math.log(goal.k/camera.k))<.3;
        if(rest?!good(front.view):!near&&(f>(strain.high?1.8:1.25)||f<(strain.high?.6:.85)||!covers(front.view,camera,Math.min(width,height)*.1)))start(rest?camera:ahead(camera,goal));
        // The end of the movement is known: its sheet is ready when the map gets there.
        else if(near&&!same(front.view,goal))start(goal);
        else if(rest&&!under.view&&network)start(home,under);
      }
      // The clock only sees the orders given to the graphics card, not its work: the number of pieces is what counts.
      if(job&&!job.done)work(beat*(rest?.5:.3),rest?strain.high?4:6:2);
      if(job?.done){
        if(job.layer===under){under.view=job.view;job=null;}
        else if(rest||covers(job.view,camera)||(job.view.k<front.view.k&&!covers(front.view,camera))){swap(rest||goal&&same(job.view,goal)?130:80);fresh=true;}
        else if(camera.k<job.view.k*.6)job=null;
      }
      place(front.canvas,front.view,camera);if(back.view)place(back.canvas,back.view,camera);
      if(tileView){place(tiles,tileView,camera);place(floor,home,camera);}
      const bare=Boolean(under.view)&&!covers(front.view,camera);under.canvas.style.opacity=bare?1:0;if(bare)place(under.canvas,under.view,camera);
      return {fresh,busy:Boolean(fading)||Boolean(job&&!job.done)||(rest&&!good(front.view))};
    }
  };
}
