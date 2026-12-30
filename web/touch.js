// The two ends of a journey can be joined or chosen one at a time.
import {$,make,store,stored,text} from './dom.js';
import {boundsOf} from './ground.js';
import {say} from './lang.js';

export function tileStations({commute,stations,recent,routes},place){
  const ends=[...recent,...routes].flatMap(r=>[r.from,r.to]);
  const choices=[commute.home,commute.work,...stations,...ends,'Zürich HB','Bern','Genève','Lausanne','Basel SBB','Luzern','Winterthur','Olten'];
  const result=[];
  for(const name of new Set(choices))if(name&&place(name)){
    result.push(name);if(result.length===8)break;
  }
  return result;
}

export function tileAt(boxes,x,y){
  return boxes.findIndex(b=>x>=b.left&&x<b.right&&y>=b.top&&y<b.bottom);
}

function tileRails(canvas,rails,{x,y},colour,width,height,ratio){
  canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);
  const pen=canvas.getContext('2d'),scale=width/145000,dx=width/2/scale,dy=height/2/scale;
  pen.scale(ratio,ratio);pen.translate(width/2,height/2);
  pen.strokeStyle=colour;pen.lineWidth=1.6;pen.beginPath();
  for(const line of rails){
    const [west,south,east,north]=boundsOf(line);
    if(east<x-dx||west>x+dx||north<y-dy||south>y+dy)continue;
    pen.moveTo((line[0]-x)*scale,(y-line[1])*scale);
    for(let i=2;i<line.length;i+=2)pen.lineTo((line[i]-x)*scale,(y-line[i+1])*scale);
  }
  pen.stroke();
}

export function createTiles(app,lists,go){
  const grid=$('plan-tiles'),stations=$('tile-stations'),near=$('tile-near'),other=$('tile-other');
  const overlay=$('tile-line'),line=overlay.firstElementChild,tip=$('tile-tip'),ways=document.querySelectorAll('[data-way]');
  const preferred=()=>stored('plan-way','schedule')==='tiles';
  let active=preferred(),visible=false,buttons=[],selection=null,drag=null,search=null,request=0,signature='';
  const cache=new Map();
  let painting=0,network;
  // Keep the canvases across visits. Resize and theme changes alone invalidate their pixels.
  function queue(){
    if(!painting&&active&&visible&&!document.hidden&&network)painting=requestAnimationFrame(paint);
  }
  function paint(){
    painting=0;
    if(!visible||!active||document.hidden||drag)return;
    const colour=getComputedStyle(grid).getPropertyValue('--rail').trim(),ratio=Math.min(devicePixelRatio,2);
    for(const tile of stations.children){
      const width=tile.clientWidth,height=tile.clientHeight,place=app.place(tile.station);
      if(!width||!height||!place)continue;
      const key=[tile.station,colour,width,height,ratio].join('|');
      let canvas=cache.get(key);
      if(!canvas){
        canvas=make('canvas');canvas.setAttribute('aria-hidden','true');
        tileRails(canvas,network,place,colour,width,height,ratio);
        cache.set(key,canvas);if(cache.size>32)cache.delete(cache.keys().next().value);
      }
      if(canvas.parentElement!==tile){tile.querySelector('canvas')?.remove();tile.prepend(canvas);}
    }
  }
  const resize=new ResizeObserver(queue);
  addEventListener('themechange',queue);
  addEventListener('resize',queue);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel();else queue();});

  function mark(start=selection?.tile,end=null){
    for(const tile of buttons){
      tile.setAttribute('aria-pressed',tile===start);
      tile.classList.toggle('arrival',tile===end);
    }
  }
  function draw(){
    grid.hidden=!active;$('schedule').hidden=active;
    for(const b of ways)b.setAttribute('aria-pressed',(b.dataset.way==='tiles')===active);
    if(!active)return false;
    $('plan-keep').hidden=true;
    if(drag)return true;
    const data=lists(),rows=tileStations(data,app.place).map(name=>[name,data.stations.includes(name)&&data.names.get(name)]);
    const key=JSON.stringify(rows);
    if(key!==signature){
      signature=key;resize.disconnect();
      stations.replaceChildren(...rows.map(([name,label])=>{
        const tile=make('button','tile',label?[make('small','',name),make('strong','',label)]:make('strong','',name));
        tile.station=name;resize.observe(tile);return tile;
      }));
      buttons=[...stations.children,near,other];
      if(selection&&!buttons.includes(selection.tile)){
        const tile=buttons.find(b=>b.station===selection.name);
        selection=tile?{tile,name:tile.station}:null;
      }
      mark();queue();
    }
    for(const tile of [near,other]){
      const title=tile===near?say('Ma position'):say('Autre gare'),name=selection?.tile===tile?selection.name:'';
      if(tile.titleText!==title+name){
        tile.titleText=title+name;tile.replaceChildren(...(name?[make('small','',title),make('strong','',name)]:[make('strong','',title)]));
      }
    }
    if(network!==app.rails()){network=app.rails();queue();}
    app.placeThumbs();return true;
  }
  function mode(value){
    cancel();request++;selection=null;active=value;mark();
  }
  for(const b of ways)b.addEventListener('click',()=>{
    store('plan-way',b.dataset.way);mode(b.dataset.way==='tiles');app.refresh();queue();
  });

  // Resolve special ends only after a tap or a completed stroke.
  function resolve(from,to){
    const id=++request;
    // Search needs the original user action to bring up the phone keyboard.
    const ends=[from,to].filter(end=>end&&!end.name);
    const missing=ends.find(end=>end.tile===other)??ends[0];
    if(missing){
      if(missing.tile===other){
        search={from,to,end:missing};app.open({name:'search',pick:missing===from?'from':'to'});
      }else app.locate(place=>{
        if(request!==id||!visible||!active)return;
        missing.name=place.name;resolve(from,to);
      });
      return;
    }
    if(to&&from.name!==to.name){
      go(from.name,to.name);$('scroller').scrollTop=0;$('plan-from-button').focus({preventScroll:true});
    }else{
      selection=from;mark();draw();
      if(to)app.toast(say('Cette gare est déjà dans le trajet.'));
    }
  }
  function tap(tile){
    if(selection?.tile===tile){request++;selection=null;mark();draw();return;}
    const end={tile,name:tile.station};
    if(selection)resolve(selection,end);else resolve(end);
  }

  let frame=0,stroke=false;
  function cancel(){
    if(!drag)return;
    const {tile,id}=drag;drag=null;
    if(tile.hasPointerCapture(id))tile.releasePointerCapture(id);
    cancelAnimationFrame(frame);frame=0;overlay.setAttribute('hidden','');tip.hidden=true;mark();queue();
  }
  function hit(x,y){
    return buttons[tileAt(buttons.map(b=>b.getBoundingClientRect()),x,y)];
  }
  const title=tile=>tile.lastElementChild.textContent;
  function trace(){
    frame=0;
    const {tile,x,y}=drag,over=hit(x,y),end=over!==tile?over:null;
    const box=grid.getBoundingClientRect(),start=tile.getBoundingClientRect();
    mark(tile,end);
    line.setAttribute('x1',start.left+start.width/2-box.left);line.setAttribute('y1',start.top+start.height/2-box.top);
    line.setAttribute('x2',x-box.left);line.setAttribute('y2',y-box.top);overlay.removeAttribute('hidden');
    tip.hidden=!end;
    if(end){
      text(tip,title(tile)+' → '+title(end));
      const half=tip.offsetWidth/2;
      tip.style.left=Math.max(half,Math.min(box.width-half,x-box.left))+'px';tip.style.top=y-box.top+'px';
    }
  }
  grid.addEventListener('pointerdown',event=>{
    const tile=event.target.closest('.tile');
    if(!tile||drag||event.button||!event.isPrimary)return;
    const {pointerId:id,clientX:left,clientY:top}=event;
    request++;tile.setPointerCapture(id);drag={tile,id,left,top};mark(tile);
  });
  grid.addEventListener('pointermove',event=>{
    if(event.pointerId!==drag?.id)return;
    drag.x=event.clientX;drag.y=event.clientY;
    if(Math.hypot(drag.x-drag.left,drag.y-drag.top)>8)drag.moved=true;
    if(!frame)frame=requestAnimationFrame(trace);
  });
  grid.addEventListener('pointerup',event=>{
    if(event.pointerId!==drag?.id)return;
    const {tile,moved}=drag,end=hit(event.clientX,event.clientY);
    cancel();stroke=Boolean(moved)||end!==tile;
    if(end&&end!==tile)resolve(selection?.tile===tile?selection:{tile,name:tile.station},{tile:end,name:end.station});
  });
  // A tap counts at its click and not before: a page opened earlier would receive that click under the finger.
  // The click after a stroke is passed over; those of the keyboard and of a screen reader have no count.
  grid.addEventListener('click',event=>{
    const tile=event.target.closest('.tile');
    if(tile&&!(event.detail&&stroke)&&!drag&&active&&visible)tap(tile);
  });
  for(const type of ['lostpointercapture','pointercancel'])grid.addEventListener(type,event=>{if(event.pointerId===drag?.id)cancel();});
  addEventListener('blur',cancel);
  return {
    active:()=>active,schedule:()=>mode(false),restore:()=>mode(preferred()),draw,
    escape(){
      if(drag){cancel();return true;}
      if(visible&&active&&selection){mode(true);draw();return true;}
      return false;
    },
    picked(name){
      if(!search)return false;
      search.end.name=name;return true;
    },
    visit(page,before){
      visible=page.name==='plan';
      if(!visible){cancel();request++;}
      if(search&&page.name!=='search'){
        const {from,to,end}=search;search=null;
        if(visible&&before.name==='search'&&end.name)resolve(from,to);
      }
      if(visible)queue();
    }
  };
}
