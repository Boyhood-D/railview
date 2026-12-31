// The two ends of a journey can be joined or chosen one at a time.
import {$,icon,make,store,stored,text} from './dom.js';
import {glide,onScreen} from './motion.js';
import {boundsOf} from './ground.js';
import {say} from './lang.js';

export function tileStations({commute,stations,recent,routes},place,saved){
  const ends=[...recent,...routes].flatMap(r=>[r.from,r.to]);
  const choices=Array.isArray(saved)?saved:[commute.home,commute.work,...stations,...ends,'Zürich HB','Bern','Genève','Lausanne','Basel SBB','Luzern','Winterthur','Olten'];
  const result=[];
  for(const name of new Set(choices))if(typeof name==='string'&&name&&place(name)){
    result.push(name);if(result.length===8)break;
  }
  return result;
}

export function replaceTile(names,index,name){
  if(index===names.length)return index<8&&!names.includes(name)?[...names,name]:names;
  if(!names[index]||names[index]===name)return names;
  const next=names.slice(),other=names.indexOf(name);
  if(other>=0)next[other]=names[index];
  next[index]=name;return next;
}

export function tileAt(boxes,x,y){
  return boxes.findIndex(b=>x>=b.left&&x<b.right&&y>=b.top&&y<b.bottom);
}

export function tileGesture(state,event,over,x,y){
  // A pause on the arrival looks like a new via: the one before counts until the finger leaves.
  const {tile,via,before=null,hold}=state;
  const end=over&&over!==tile?over:null;
  if(event==='release')return {end,via:end?end===via?before:via:null};
  if(event==='stay'){
    if(!hold||hold.done)return state;
    return {...state,via:via===hold.tile?null:hold.tile,before:via===hold.tile?null:via,hold:{...hold,done:true}};
  }
  if(!end?.station)return hold?{...state,before:null,hold:null}:state;
  // Measure drift from the first sample. A slow crossing is still movement.
  if(hold?.tile===end&&(hold.done||Math.hypot(x-hold.x,y-hold.y)<=8))return state;
  return {...state,before:null,hold:{tile:end,x,y}};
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
  const edit=$('tile-edit'),reset=$('tile-reset');
  const read=()=>stored('tiles',null);
  let editing=false,saved=read();
  function save(value){
    saved=value;
    if(Array.isArray(saved))store('tiles',saved);
    else try{localStorage.removeItem('railview-tiles');}catch{}
  }
  function replace(index,name){
    const names=tileStations(lists(),app.place,saved),next=replaceTile(names,index,name);
    if(next!==names)save(next);
    else if(index===names.length&&names.includes(name))app.toast(say('Cette gare a déjà sa case.'));
  }
  function remove(tile){
    if(drag)return;
    // Undo must restore automatic selection even if favourites change later.
    const previous=saved,index=buttons.indexOf(tile);
    save(buttons.filter(b=>b!==tile).map(b=>b.station));
    draw();
    (buttons[index]?.nextElementSibling??stations.lastElementChild).focus();
    app.toast(say('{0} : case retirée.',tile.station),()=>{save(previous);app.refresh();});
  }
  edit.addEventListener('click',()=>{mode(true,!editing);draw();});
  reset.addEventListener('click',()=>{
    const previous=saved;
    save(null);draw();edit.focus();
    app.toast(say('Sélection automatique rétablie.'),()=>{save(previous);app.refresh();});
  });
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
    // Measure all tiles before inserting any canvas.
    const sizes=buttons.filter(tile=>tile.station).map(tile=>[tile,tile.clientWidth,tile.clientHeight]);
    for(const [tile,width,height] of sizes){
      const place=app.place(tile.station);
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
  addEventListener('resize',()=>{if(drag){stroke=true;cancel();}queue();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel();else queue();});

  function mark(start=selection?.tile,end=null){
    for(const tile of buttons){
      tile.setAttribute('aria-pressed',tile===start);
      tile.classList.toggle('arrival',tile===end);
    }
  }
  // Match stations across the rebuild, including a tile still under the finger.
  function positions(){
    const boxes=new Map();
    if(editing&&!app.calm()&&!document.hidden)for(const tile of buttons)if(tile.station&&onScreen(tile))boxes.set(tile.station,tile.getBoundingClientRect());
    return boxes;
  }
  function draw(previous){
    grid.hidden=!active;$('schedule').hidden=active;
    for(const b of ways)b.setAttribute('aria-pressed',(b.dataset.way==='tiles')===active);
    if(!active)return false;
    $('plan-keep').hidden=true;
    if(drag)return true;
    const data=lists(),rows=tileStations(data,app.place,saved).map(name=>[name,data.stations.includes(name)&&data.names.get(name)]);
    near.hidden=other.hidden=editing;
    edit.setAttribute('aria-pressed',editing);text(edit,editing?say('Terminé'):say('Modifier'));
    reset.hidden=!editing||!Array.isArray(saved);
    const key=JSON.stringify([rows,editing&&say('Remplacer {0}')]);
    if(key!==signature){
      const boxes=previous??positions();
      signature=key;resize.disconnect();
      buttons=rows.map(([name,label])=>{
        const tile=make('button','tile',label?[make('small','',name),make('strong','',label)]:make('strong','',name));
        if(editing){
          tile.setAttribute('aria-label',say('Remplacer {0}',label?label+' ('+name+')':name));
          tile.append(icon('M4 16L16 4a2.83 2.83 0 0 1 4 4L8 20l-5 1zM14 6l4 4'));
        }
        tile.station=name;resize.observe(tile);return tile;
      });
      if(editing){
        stations.replaceChildren(...buttons.map(tile=>{
          // The sheet ignores touches on .tile, including the separate cross.
          const cross=make('button','tile tile-remove',icon('M6 6l12 12M18 6L6 18'));
          cross.setAttribute('aria-label',say('Retirer {0}',tile.station));
          cross.addEventListener('click',()=>remove(tile));
          return make('div','tile-slot',[tile,cross]);
        }));
        if(buttons.length<8){
          const add=make('button','tile tile-add',say('Ajouter une gare'));
          add.addEventListener('click',()=>{if(!drag)app.open({name:'search',pick:'tile',at:buttons.length});});
          stations.append(add);
        }
      }else{
        stations.replaceChildren(...buttons);
        buttons.push(near,other);
      }
      if(selection&&!buttons.includes(selection.tile)){
        const tile=buttons.find(b=>b.station===selection.name);
        selection=tile?{tile,name:tile.station}:null;
      }
      const moves=[];
      for(const tile of buttons){
        const from=boxes.get(tile.station);
        if(!from||!onScreen(tile))continue;
        const {left,top}=tile.getBoundingClientRect(),x=from.left-left,y=from.top-top;
        if(Math.abs(x)+Math.abs(y)>.5)moves.push([tile.parentElement,x,y]);
      }
      for(const [slot,x,y] of moves)glide(slot,{transform:`translate(${x}px,${y}px)`});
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
  function mode(value,modify=false){
    cancel();request++;selection=null;active=value;editing=modify;mark();
  }
  for(const b of ways)b.addEventListener('click',()=>{
    store('plan-way',b.dataset.way);mode(b.dataset.way==='tiles',editing&&b.dataset.way==='tiles');app.refresh();queue();
  });

  // Resolve special ends only after a tap or a completed stroke.
  function resolve(from,to,via){
    const id=++request;
    // Search needs the original user action to bring up the phone keyboard.
    const ends=[from,to].filter(end=>end&&!end.name);
    const missing=ends.find(end=>end.tile===other)??ends[0];
    if(missing){
      if(missing.tile===other){
        search={from,to,via,end:missing};app.open({name:'search',pick:missing===from?'from':'to'});
      }else app.locate(place=>{
        if(request!==id||!visible||!active)return;
        missing.name=place.name;resolve(from,to,via);
      });
      return;
    }
    if(to&&from.name!==to.name){
      go(from.name,to.name,via);$('scroller').scrollTop=0;$('plan-edit').focus({preventScroll:true});
    }else{
      selection=from;mark();draw();
      if(to)app.toast(say('Cette gare est déjà dans le trajet.'));
    }
  }
  function tap(tile){
    if(editing){app.open({name:'search',pick:'tile',at:buttons.indexOf(tile)});return;}
    if(selection?.tile===tile){request++;selection=null;mark();draw();return;}
    const end={tile,name:tile.station};
    if(selection)resolve(selection,end);else resolve(end);
  }

  let frame=0,stroke=false;
  const status=$('tile-status'),delay=500,settle=140;
  let timer,fill,ring;
  function stopHold(){
    clearTimeout(timer);if(fill){fill.cancel();fill=null;ring.remove();}
  }
  function showVia(...stops){
    for(const tile of buttons)if(stops.includes(tile))tile.setAttribute('data-via',say('Via'));else tile.removeAttribute('data-via');
  }
  function stay(){
    stopHold();
    drag.gesture=tileGesture(drag.gesture,'stay');
    const {via}=drag.gesture;
    showVia(via,drag.gesture.before);
    text(status,via?say('via {0}',via.station):say('Étape retirée'));
    if(!frame)frame=requestAnimationFrame(trace);
    if(app.settings.get('chime')==='on')navigator.vibrate?.(15);
  }
  function track(over){
    const next=tileGesture(drag.gesture,'move',over,drag.x,drag.y);
    if(next===drag.gesture)return;
    if(drag.gesture.before)showVia(next.via);
    drag.gesture=next;stopHold();
    if(!next.hold)return;
    // A finger that only passes by costs one timer: the ring waits for a real pause.
    timer=setTimeout(()=>{
      timer=setTimeout(stay,delay-settle);
      if(app.calm())return;
      ring??=make('span','tile-wait',make('i'));
      over.prepend(ring);
      fill=ring.firstChild.animate([{transform:'scale(0)'},{transform:'scale(1)'}],{duration:delay-settle,fill:'forwards'});
    },settle);
  }
  function cancel(){
    if(!drag)return;
    stopHold();if(drag.gesture.via)showVia();text(status,'');
    const {tile,id}=drag;drag=null;
    tile.style.transform='';tile.classList.remove('carried');
    if(tile.hasPointerCapture(id))tile.releasePointerCapture(id);
    cancelAnimationFrame(frame);frame=0;overlay.setAttribute('hidden','');tip.hidden=true;mark();queue();
  }
  function hit(x,y){
    return buttons[tileAt(drag.boxes,x,y)];
  }
  const title=tile=>tile.lastElementChild.textContent;
  function trace(){
    frame=0;
    const {tile,x,y,over}=drag,end=over!==tile?over:null;
    mark(tile,end);
    if(editing){
      if(drag.moved&&!app.calm()){
        tile.classList.add('carried');
        tile.style.transform='translate('+(x-drag.left)+'px,'+(y-drag.top)+'px)';
      }
      return;
    }
    const {box,start,gesture:{via,before}}=drag;
    const middle=[before,via].map(stop=>stop?drag.centres.get(stop)+' ':'').join('');
    line.setAttribute('points',start+' '+middle+(x-box.left)+','+(y-box.top));overlay.removeAttribute('hidden');
    tip.hidden=!end;
    if(end){
      text(tip,[tile,...[before,via].filter(stop=>stop&&stop!==end),end].map(title).join(' → '));
      const half=tip.offsetWidth/2;
      tip.style.left=Math.max(half,Math.min(box.width-half,x-box.left))+'px';tip.style.top=y-box.top+'px';
    }
  }
  grid.addEventListener('pointerdown',event=>{
    const tile=event.target.closest('.tile');
    if(!buttons.includes(tile)||drag||event.button||!event.isPrimary)return;
    const {pointerId:id,clientX:left,clientY:top}=event;
    // Keep hit targets fixed even when an edit lifts a button.
    const box=grid.getBoundingClientRect(),boxes=buttons.map(b=>b.getBoundingClientRect());
    const centres=new Map(buttons.map((b,i)=>{
      const r=boxes[i];return [b,(r.left+r.width/2-box.left)+','+(r.top+r.height/2-box.top)];
    }));
    request++;tile.setPointerCapture(id);
    drag={tile,id,left,top,box,boxes,centres,start:centres.get(tile),gesture:{tile,via:null}};
    mark(tile);
  });
  grid.addEventListener('pointermove',event=>{
    if(event.pointerId!==drag?.id)return;
    drag.x=event.clientX;drag.y=event.clientY;
    if(Math.hypot(drag.x-drag.left,drag.y-drag.top)>8)drag.moved=true;
    drag.over=hit(drag.x,drag.y);
    if(drag.moved&&!editing)track(drag.over);
    if(!frame)frame=requestAnimationFrame(trace);
  });
  grid.addEventListener('pointerup',event=>{
    if(event.pointerId!==drag?.id)return;
    const {tile,moved,gesture}=drag;
    const hitTile=hit(event.clientX,event.clientY),{end,via}=tileGesture(gesture,'release',hitTile);
    const previous=editing&&end&&end!==tile?positions():null;
    cancel();stroke=Boolean(moved)||hitTile!==tile;
    if(editing){
      if(end&&end!==tile){replace(buttons.indexOf(tile),end.station);draw(previous);}
      return;
    }
    if(end&&end!==tile)resolve(selection?.tile===tile?selection:{tile,name:tile.station},{tile:end,name:end.station},via?.station);
  });
  // A tap counts at its click and not before: a page opened earlier would receive that click under the finger.
  // The click after a stroke is passed over; those of the keyboard and of a screen reader have no count.
  grid.addEventListener('click',event=>{
    const tile=event.target.closest('.tile');
    if(buttons.includes(tile)&&!(event.detail&&stroke)&&!drag&&active&&visible)tap(tile);
  });
  for(const type of ['lostpointercapture','pointercancel'])grid.addEventListener(type,event=>{if(event.pointerId===drag?.id)cancel();});
  addEventListener('blur',cancel);
  return {
    replace,reload(){cancel();saved=read();},
    active:()=>active,schedule:()=>mode(false),restore:()=>mode(preferred()),draw,
    escape(){
      if(editing&&visible){mode(true);draw();edit.focus();return true;}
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
      if(!visible){cancel();request++;if(page.pick!=='tile')editing=false;}
      if(search&&page.name!=='search'){
        const {from,to,via,end}=search;search=null;
        if(visible&&before.name==='search'&&end.name)resolve(from,to,via);
      }
      if(visible)queue();
    }
  };
}
