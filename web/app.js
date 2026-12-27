const $ = id => document.getElementById(id);
const canvas = $('map'), ctx = canvas.getContext('2d');
const backdrop = document.createElement('canvas'), base = backdrop.getContext('2d');
const cache = new Map();
const formatter = new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Zurich',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
let network, editions, sessions=[], vehicles=[], selectedId=null, following=false, zoom=1, x=0, y=0, width=1, height=1, ratio=1;
let listSignature='', dirty=true, drag, pinch, loadingKey='', requestedKey='', loaded=false;
let stations=[], border=new Map(), stationContext='', found;
const pointers=new Map(), rows=new Map(), labels=new WeakMap(), bounds=new WeakMap();
const collator=new Intl.Collator('fr',{numeric:true}), alphabet=new Intl.Collator('fr');
const media=matchMedia('(max-width:720px)');
function showList(on){$('sidebar').hidden=!on;document.querySelector('.app').classList.toggle('list-hidden',!on);$('show-list').setAttribute('aria-expanded',on);}
showList(!media.matches);
function fetchData(name){
  if(!cache.has(name)){
    const promise=fetch('data/'+name+(name==='editions'?'.json':'.gz')).then(async response=>{
      if(!response.ok) throw Error('Data request failed');
      if(name==='editions') return response.json();
      const stream=response.body.pipeThrough(new DecompressionStream('gzip'));
      return new Response(stream).json();
    }).catch(error=>{cache.delete(name);throw error;});
    cache.set(name,promise);
  }
  return cache.get(name);
}
function forget(used){
  for(const name of cache.keys())if(/^(index|trips)-/.test(name)&&!used.has(name))cache.delete(name);
}
function setText(element,text){if(element.textContent!==text)element.textContent=text;}
function timeNow(){
  const t=Object.fromEntries(formatter.formatToParts(new Date()).map(v=>[v.type,v.value]));
  const day=[t.year,t.month,t.day].join('-');
  const yesterday=new Date(Date.parse(day+'T00:00:00Z')-86400000).toISOString().slice(0,10);
  return {day,yesterday,seconds:+t.hour*3600 + +t.minute*60 + +t.second};
}
function clock(value){
  const minutes=Math.floor(value/60)%1440;
  return String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
}
function runs(services,id,day){
  const [first,last,mask,exceptions]=services[id];
  const override=exceptions[day.replaceAll('-','')];
  if(override!==undefined)return override===1;
  const weekday=(new Date(day+'T00:00:00Z').getUTCDay()+6)%7;
  return day>=first&&day<=last&&Boolean(mask&(1<<weekday));
}
function createBorder(){
  for(const ring of network.b)for(let i=0;i<ring.length;i+=2){
    const j=(i+2)%ring.length;
    const a=ring[i],b=ring[i+1],c=ring[j],d=ring[j+1];
    if(b===d)continue;
    for(let k=Math.floor(Math.min(b,d)/5000);k<=Math.floor(Math.max(b,d)/5000);k++){
      if(!border.has(k))border.set(k,[]);
      border.get(k).push([a,b,c,d]);
    }
  }
}
function inSwitzerland(lon,lat){
  let inside=false;
  for(const [a,b,c,d] of border.get(Math.floor(lat/5000))??[]){
    if((b>lat)!==(d>lat)&&lon<a+(c-a)*(lat-b)/(d-b))inside=!inside;
  }
  return inside;
}
const scale=()=>Math.min(width/4.9,height/3.3)*zoom/1e6;
function project(lon,lat){const s=scale();return [width/2+x+(lon-8225000)*s,height/2+y-(lat-46815000)*s*1.46];}
function reset(){following=false;zoom=1;x=y=0;dirty=true;render();}
function changeZoom(f,cx=width/2,cy=height/2){
  // A followed train stays where the camera holds it.
  if(following){cx=width/2;cy=height*.45;}
  const previous=zoom;
  zoom=Math.max(.75,Math.min(150,zoom*f));
  x=cx-width/2+(width/2+x-cx)*zoom/previous;
  y=cy-height/2+(height/2+y-cy)*zoom/previous;
  dirty=true;render();
}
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
function trace(line){
  const s=scale(),left=width/2+x-8225000*s,top=height/2+y+46815000*s*1.46;
  let lastX,lastY;
  for(let i=0;i<line.length;i+=2){
    const px=left+line[i]*s,py=top-line[i+1]*s*1.46;
    // Points closer than a third of a pixel to the previous one cannot be seen.
    if(i&&i<line.length-2&&Math.abs(px-lastX)<.33&&Math.abs(py-lastY)<.33)continue;
    if(i)base.lineTo(px,py);else base.moveTo(px,py);
    lastX=px;lastY=py;
  }
}
function onScreen(line){
  const [west,south,east,north]=boundsOf(line),[left,top]=project(west,north),[right,bottom]=project(east,south);
  return right>=-2&&left<=width+2&&bottom>=-2&&top<=height+2;
}
function centre(train){
  const p=project(train.lon,train.lat);
  x+=width/2-p[0];y+=height*.45-p[1];dirty=true;
}
function routeContext(train){
  return train ? train.key : '';
}
function drawBase(train){
  base.setTransform(ratio,0,0,ratio,0,0);
  base.fillStyle='#152632';base.fillRect(0,0,width,height);
  base.beginPath();
  for(const ring of network.b){
    trace(ring);base.closePath();
  }
  base.fillStyle='#223a40';base.fill('evenodd');base.strokeStyle='#54736e';base.lineWidth=1;base.stroke();
  base.beginPath();
  for(const rail of network.r)if(onScreen(rail))trace(rail);
  base.strokeStyle=zoom>3?'#81a9a6':'#648789';base.lineWidth=zoom>3?1.55:1;base.stroke();
  const source=train ? train.stops.filter((_,i)=>i%3===0).map(id=>train.index.stations[id]) : stations;
  const occupied=[], names=new Set();
  const cellSize=train?25:zoom<2?53:zoom<5?29:12;
  const cells=new Set();
  base.font=(train?'600 ':'')+'13px system-ui';
  for(const [name,lon,lat] of source){
    const [px,py]=project(lon,lat);
    if(px<8||py<8||px>width-8||py>height-45)continue;
    if(train&&!inSwitzerland(lon,lat))continue;
    const cell=Math.floor(px/cellSize)+':'+Math.floor(py/cellSize);
    if(cells.has(cell)&&!train)continue;
    cells.add(cell);
    base.beginPath();base.arc(px,py,train?3.4:2.2,0,Math.PI*2);
    base.fillStyle=train?'#88ebd5':'#d1e1e7';base.fill();
    const w=base.measureText(name).width;
    if(names.has(name)||px+w+12>width)continue;
    if(occupied.some(r=>px+7<r[2]&&px+w+12>r[0]&&py-7<r[3]&&py+9>r[1]))continue;
    occupied.push([px+7,py-7,px+w+12,py+9]);names.add(name);
    base.lineWidth=4;base.lineJoin='round';base.strokeStyle='#182b34';base.strokeText(name,px+8,py+4);
    base.fillStyle=train?'#dcfff5':'#e2eff0';base.fillText(name,px+8,py+4);
  }
  dirty=false;
}
function render(){
  if(!network)return;
  const train=vehicles.find(t=>t.key===selectedId);
  const context=routeContext(train);
  if(stationContext!==context){stationContext=context;dirty=true;}
  if(dirty)drawBase(train);
  ctx.setTransform(ratio,0,0,ratio,0,0);
  ctx.drawImage(backdrop,0,0,width,height);
  const visible=matches();
  for(const item of visible){
    if(item===train)continue;
    drawTrain(item,false);
  }
  if(train)drawTrain(train,true);
  updateDetail(train);
}
function drawTrain(train,active){
  const [px,py]=project(train.lon,train.lat);
  if(px<0||py<0||px>width||py>height)return;
  ctx.save();ctx.translate(px,py);
  if(active){ctx.beginPath();ctx.arc(0,0,15,0,Math.PI*2);ctx.fillStyle='#75e3cf54';ctx.fill();}
  ctx.rotate(train.angle);ctx.beginPath();ctx.moveTo(active?10:6,0);ctx.lineTo(-5,-4);ctx.lineTo(-3,0);ctx.lineTo(-5,4);ctx.closePath();ctx.fillStyle=active?'#a5ffe9':'#75e3cf';ctx.fill();ctx.restore();
}
function calculateVehicles(now){
  const result=[];
  for(const session of sessions){
    const seconds=now.seconds+(session.day===now.day?0:86400);
    for(const [id,line,number,service,calls] of session.trips){
      if(seconds<calls[1]||seconds>=calls.at(-1))continue;
      let pos=0;
      while(pos+3<calls.length&&calls[pos+2]<=seconds)pos+=3;
      const prev=Math.max(0,pos-3),a=session.index.stations[calls[prev]],b=session.index.stations[calls[pos]];
      const fraction=pos===0||seconds>=calls[pos+1]?1:Math.max(0,Math.min(1,(seconds-calls[prev+2])/Math.max(1,calls[pos+1]-calls[prev+2])));
      const lon=a[1]+(b[1]-a[1])*fraction,lat=a[2]+(b[2]-a[2])*fraction;
      if(!inSwitzerland(lon,lat))continue;
      const ahead=session.index.stations[calls[Math.min(calls.length-3,pos+3)]];
      const from=fraction===1?b:a,to=fraction===1?ahead:b;
      const destination=session.index.stations[calls.at(-3)][0];
      result.push({key:session.day+':'+id,line:line||String(number||'Train'),destination,lon,lat,angle:Math.atan2(-(to[2]-from[2])*1.46,to[1]-from[1]),
        next:b[0],atPlatform:seconds>=calls[pos+1],stops:calls,pos,index:session.index,number});
    }
  }
  return result.sort((a,b)=>collator.compare(a.line,b.line)||alphabet.compare(a.destination,b.destination));
}
async function tick(){
  const now=timeNow();
  const targets=[{day:now.day,bucket:Math.floor(now.seconds/21600)}];
  if(now.seconds<86400)targets.push({day:now.yesterday,bucket:Math.floor((now.seconds+86400)/21600)});
  const key=targets.map(t=>t.day+':'+t.bucket).join('/');
  if(key!==loadingKey&&key!==requestedKey){
    requestedKey=key;
    const used=new Set();
    const load=name=>{used.add(name);return fetchData(name);};
    try{
      const ready=await Promise.all(targets.map(async target=>{
        const edition=editions.find(e=>target.day>=e.first&&target.day<=e.last&&e.buckets[target.bucket]);
        if(!edition)return null;
        const [index,trips]=await Promise.all([load('index-'+edition.year),load('trips-'+edition.year+'-'+target.bucket)]);
        return {day:target.day,index,trips:trips.filter(row=>runs(index.services,row[3],target.day))};
      }));
      if(requestedKey!==key)return;
      sessions=ready.filter(Boolean);loaded=true;loadingKey=key;forget(used);
      const placeIndex=ready[0]?.index??ready[1]?.index;
      const unique=new Map();
      for(const stop of placeIndex?.stations??[])if(!unique.has(stop[0])&&inSwitzerland(stop[1],stop[2]))unique.set(stop[0],stop);
      stations=[...unique.values()];dirty=true;
    } catch(error){
      if(requestedKey===key){setText($('source'),'Chargement des horaires indisponible');$('empty').textContent='Impossible de charger les horaires. Nouvel essai automatique dans quelques secondes.';}
    } finally {if(requestedKey===key)requestedKey='';}
  }
  if(loadingKey!==key)return;
  const current=timeNow();
  vehicles=calculateVehicles(current);
  const train=vehicles.find(t=>t.key===selectedId);
  if(!train){selectedId=null;following=false;}
  if(train&&following)centre(train);
  const hasHours=editions.some(e=>current.day>=e.first&&current.day<=e.last);
  setText($('source'),hasHours?'Positions estimées d’après les horaires':'Aucun horaire pour cette date');
  updateList();render();
}
// Accents are ignored so that "Zurich" and "geneve" find Zürich and Genève.
function searchable(text){return text.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('fr');}
function labelOf(train){
  let label=labels.get(train.stops);
  if(label===undefined){
    label=searchable([train.line,String(train.number),train.destination,...train.stops.filter((_,i)=>i%3===0).map(id=>train.index.stations[id][0])].join('\n'));
    labels.set(train.stops,label);
  }
  return label;
}
function matches(){
  const query=searchable($('search').value.trim());
  if(!query)return vehicles;
  if(found?.vehicles!==vehicles||found.query!==query)found={vehicles,query,items:vehicles.filter(train=>labelOf(train).includes(query))};
  return found.items;
}
function select(id){
  selectedId=id;following=false;dirty=true;
  if(media.matches)showList(false);
  updateList();render();
}
function updateList(){
  const list=$('list'), items=matches();
  $('count').textContent=loaded?String(items.length):'';
  $('empty').hidden=items.length>0;
  if(loaded)$('empty').textContent=$('search').value?'Aucun train ne correspond.':'Aucun train à afficher à cette heure.';
  const signature=items.map(t=>t.key+':'+t.next+':'+t.atPlatform).join('|')+'/'+selectedId;
  if(signature===listSignature)return;
  listSignature=signature;
  // Existing rows stay in place: a tap, the focus and the scroll position survive the refresh.
  const keys=new Set(items.map(train=>train.key));
  for(const [key,row] of rows)if(!keys.has(key)){row.item.remove();rows.delete(key);}
  let cursor=list.firstChild;
  for(const train of items){
    let row=rows.get(train.key);
    if(!row){row=createRow(train);rows.set(train.key,row);}
    row.button.setAttribute('aria-current',train.key===selectedId?'true':'false');
    setText(row.next,(train.atPlatform?'À quai · ':'Prochain arrêt · ')+train.next);
    if(row.item===cursor)cursor=cursor.nextSibling;else list.insertBefore(row.item,cursor);
  }
}
function createRow(train){
  const item=document.createElement('li'), button=document.createElement('button'), line=document.createElement('span'),
    block=document.createElement('span'), destination=document.createElement('strong'), next=document.createElement('small');
  button.dataset.key=train.key;line.className='line';line.textContent=train.line;
  block.className='row-text';destination.textContent=train.destination;
  block.append(destination,next);button.append(line,block);item.append(button);
  return {item,button,next};
}
function updateDetail(train){
  $('detail').hidden=!train;if(!train)return;
  $('detail-line').textContent=train.line;$('destination').textContent=train.destination;
  $('next-label').textContent=train.atPlatform?'À quai':'Prochain arrêt';$('next-stop').textContent=train.next;$('next-time').textContent=clock(train.stops[train.pos+1]);
  $('follow').textContent=following?'Arrêter le suivi':'Suivre le train';
  $('follow').setAttribute('aria-pressed',String(following));
  const next=[];
  for(let i=train.pos+3;i<Math.min(train.stops.length,train.pos+12);i+=3){
    const li=document.createElement('li'), name=document.createElement('span'), time=document.createElement('time');
    name.textContent=train.index.stations[train.stops[i]][0];time.textContent=clock(train.stops[i+1]);li.append(name,time);next.push(li);
  }
  $('stops').replaceChildren(...next);
}
$('list').addEventListener('click',event=>{const button=event.target.closest('button');if(!button)return;select(button.dataset.key);if($('sidebar').hidden)$('close-detail').focus({preventScroll:true});});
$('search').addEventListener('input',()=>{updateList();render();});
$('show-list').addEventListener('click',()=>{showList($('sidebar').hidden);if(!$('sidebar').hidden)$('search').focus();});
$('close-detail').addEventListener('click',()=>{selectedId=null;following=false;updateList();render();canvas.focus({preventScroll:true});});
$('follow').addEventListener('click',()=>{const train=vehicles.find(t=>t.key===selectedId);if(!train)return;following=!following;if(following){zoom=Math.max(zoom,16);centre(train);}render();});
$('zoom-in').addEventListener('click',()=>changeZoom(1.35));$('zoom-out').addEventListener('click',()=>changeZoom(1/1.35));$('reset').addEventListener('click',reset);
canvas.addEventListener('wheel',e=>{e.preventDefault();if(e.deltaY)changeZoom(e.deltaY<0?1.21:1/1.21,e.offsetX,e.offsetY);},{passive:false});
function pinchState(){
  const [a,b]=pointers.values(),box=canvas.getBoundingClientRect();
  return {x:(a.x+b.x)/2-box.left,y:(a.y+b.y)/2-box.top,distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
}
function movePinch(){
  const next=pinchState(),factor=next.distance/pinch.distance;
  if(!following){x+=next.x-pinch.x;y+=next.y-pinch.y;}
  changeZoom(factor,next.x,next.y);
  pinch=next;
}
function pick(e){
  const box=canvas.getBoundingClientRect();
  let nearest=e.pointerType==='touch'?22:14,chosen;
  for(const train of matches()){
    const p=project(train.lon,train.lat),distance=Math.hypot(p[0]-(e.clientX-box.left),p[1]-(e.clientY-box.top));
    if(distance<nearest){nearest=distance;chosen=train;}
  }
  if(chosen)select(chosen.key);
}
function release(e){
  if(!pointers.delete(e.pointerId))return;
  if(pointers.size>1){pinch=pinchState();return;}
  if(pinch){
    // The finger that stays down goes on dragging and never counts as a tap.
    const [rest]=pointers.values();
    pinch=null;drag={...rest,travel:Infinity};return;
  }
  if(e.type==='pointerup'&&drag&&drag.travel<=drag.slop)pick(e);
  drag=null;canvas.classList.remove('drag');
}
canvas.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pointers.size>1){drag=null;pinch=pinchState();}
  else drag={x:e.clientX,y:e.clientY,travel:0,slop:e.pointerType==='touch'?8:3};
});
canvas.addEventListener('pointermove',e=>{
  const pointer=pointers.get(e.pointerId);
  if(!pointer)return;
  pointer.x=e.clientX;pointer.y=e.clientY;
  if(pinch){movePinch();return;}
  if(!drag)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  drag.travel+=Math.abs(dx)+Math.abs(dy);drag.x=e.clientX;drag.y=e.clientY;
  if(drag.travel>(drag.slop??0)){following=false;x+=dx;y+=dy;dirty=true;canvas.classList.add('drag');render();}
});
canvas.addEventListener('pointerup',release);
canvas.addEventListener('pointercancel',release);
canvas.addEventListener('keydown',e=>{const direction={ArrowLeft:[30,0],ArrowRight:[-30,0],ArrowUp:[0,30],ArrowDown:[0,-30]}[e.key];if(direction){e.preventDefault();following=false;x+=direction[0];y+=direction[1];dirty=true;render();}else if(e.key==='+'||e.key==='='){e.preventDefault();changeZoom(1.35);}else if(e.key==='-'){e.preventDefault();changeZoom(1/1.35);}else if(e.key==='Home'){e.preventDefault();reset();}});
new ResizeObserver(()=>{
  width=canvas.clientWidth;height=canvas.clientHeight;if(!width||!height)return;
  ratio=Math.min(devicePixelRatio||1,2);
  canvas.width=backdrop.width=Math.round(width*ratio);canvas.height=backdrop.height=Math.round(height*ratio);
  dirty=true;render();
}).observe(canvas);
async function start(){
  try{
    [network,editions]=await Promise.all([fetchData('network'),fetchData('editions')]);
  }catch(error){
    setText($('source'),'Carte indisponible');
    $('empty').textContent='Le fond ferroviaire n’a pas pu être chargé. Nouvel essai automatique dans quelques secondes.';
    setTimeout(start,5000);return;
  }
  createBorder();render();
  await tick();setInterval(tick,3000);
}
start();
