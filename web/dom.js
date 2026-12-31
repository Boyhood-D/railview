// Small helpers to build the page without any HTML text.
import {groupOf} from './trains.js';
import {beforeRows,calm,arrive,onScreen,curves,motionTimes,animate,count} from './motion.js';

export const $=id=>document.getElementById(id);
// Keep private query parameters out of shares and calendar exports.
export function publicLink(base,hash){
  const url=new URL(base);
  url.username=url.password=url.search='';
  url.hash=hash.startsWith('#')?hash:'';
  return url.href;
}
export const stored=(key,fallback)=>{try{const raw=localStorage.getItem('railview-'+key);return raw?.length<=524288?JSON.parse(raw)??fallback:fallback;}catch{return fallback;}};
export const store=(key,value)=>{try{localStorage.setItem('railview-'+key,JSON.stringify(value));return true;}catch{return false;}};
export function text(element,value){if(element.textContent!==value)element.textContent=value;}
// A long name breaks after its slash, never inside a word: its longest part sets the size of the letters.
export function heading(element,value){
  if(element.textContent===value)return;
  const parts=value.split(/(?<=\/)/);
  element.replaceChildren(...parts.flatMap((part,i)=>i?[document.createElement('wbr'),part]:[part]));
  element.style.setProperty('--letters',Math.max(...value.split(/(?<=[\/\s-])/).map(part=>part.trim().length)));
}
export function make(tag,className,content){
  const element=document.createElement(tag);
  if(className)element.className=className;
  if(content!==undefined)element.append(...[content].flat());
  return element;
}
// The row under the finger stays as it is until the tap is over, so a refresh never swallows it.
let pressed=null;
// A row that was carried is let go before its new place is drawn: its buttons must know that place.
export const letGo=()=>{pressed=null;};
if(globalThis.document){
  addEventListener('pointerdown',({target,button})=>{if(!button)pressed=target;},true);
  for(const type of ['click','pointercancel','contextmenu'])addEventListener(type,()=>{pressed=null;},true);
  addEventListener('pointerup',()=>setTimeout(()=>{pressed=null;}),true);
}
// Rows after the third arrive together.
export function enter(rows){
  if(calm.matches||document.hidden)return;
  let order=0;
  for(const row of rows){
    if(row.getBoundingClientRect().top>=innerHeight)break;
    if(!onScreen(row)){if(order)break;continue;}
    if(row.wave?.playState!=='running')row.wave=arrive(row,order++);
  }
}
function changes(row,fresh){
  // Optional tracks and delays must not shift the pairing of the clocks.
  for(const fields of ['.due b','.delay','.track','time:not(.old)','.at>span.late','.journey>small,.due>small:not(:has(time))']){
    const old=row.querySelectorAll(fields);
    fresh.querySelectorAll(fields).forEach((field,i)=>{
      const was=old[i];
      if(was?.textContent===field.textContent||!field.textContent||!onScreen(field))return;
      if(was&&!field.childElementCount&&/\d/.test(was.textContent)&&/\d/.test(field.textContent)){
        count(field,field.textContent,false,was.textContent);return;
      }
      const start=was?.fade?.playState==='running'?was.fade.effect.getComputedTiming().progress??0:.2;
      field.fade=animate(field,[{opacity:start},{opacity:1}],{duration:motionTimes.value,easing:curves.out});
    });
  }
}
// Rows are reused by key, so a tap, the focus and the scroll position survive a refresh.
export function fill(list,items,keyOf,draw){
  const rows=list.rows??=new Map(),first=!rows.size,keys=new Set(items.map(keyOf));
  for(const [key,row] of rows)if(!keys.has(key)){beforeRows(list);row.remove();rows.delete(key);}
  const updates=[];
  let cursor=list.firstChild;
  for(const item of items){
    const key=keyOf(item),{signature,build}=draw(item);
    let row=rows.get(key);
    if(!row||(row.signature!==signature&&!(pressed&&row.contains(pressed)))){
      beforeRows(list);
      const fresh=make('li','',build());fresh.signature=signature;fresh.rowKey=key;
      const focused=row?.contains(document.activeElement)?[...row.querySelectorAll('button')].indexOf(document.activeElement):-1;
      if(row){
        // An entrance under way goes on in the new row.
        const entrance=row.wave?.playState==='running'?row.wave:null;
        if(cursor===row)cursor=fresh;row.replaceWith(fresh);
        if(!calm.matches&&!document.hidden)updates.push([row,fresh,entrance]);
      }
      rows.set(key,row=fresh);
      if(focused>=0){const buttons=fresh.querySelectorAll('button');const near=buttons[focused]?.disabled?buttons[focused?focused-1:1]:buttons[focused];(near??buttons[0])?.focus({preventScroll:true});}
    }
    if(row===cursor)cursor=cursor.nextSibling;else{
      beforeRows(list);
      const focus=row.contains(document.activeElement)?document.activeElement:null;
      list.insertBefore(row,cursor);
      focus?.focus({preventScroll:true});
    }
  }
  // Read geometry only after the list has its final order.
  for(const [row,fresh,entrance] of updates)if(onScreen(fresh)){
    changes(row,fresh);
    if(entrance)(fresh.wave=animate(fresh,entrance.effect.getKeyframes(),entrance.effect.getTiming())).currentTime=entrance.currentTime;
  }
  // Journeys are found after the page is open.
  if(first&&items.length&&list.classList.contains('journeys'))enter(list.children);
}
export function pill(line){return make('span','pill '+groupOf(line),line);}
export function button(className,children,action){
  const element=make('button',className,children);element.type='button';element.addEventListener('click',action);return element;
}
export function icon(path){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),line=document.createElementNS(svg.namespaceURI,'path');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');line.setAttribute('d',path);svg.append(line);return svg;
}
