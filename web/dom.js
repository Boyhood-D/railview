// Small helpers to build the page without any HTML text.
import {groupOf} from './trains.js';
import {calm} from './motion.js';

export const $=id=>document.getElementById(id);
export const stored=(key,fallback)=>{try{return JSON.parse(localStorage.getItem('railview-'+key))??fallback;}catch{return fallback;}};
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
// The first rows of a page arrive as a wave: each follows the one before a little sooner; the bar of a journey draws itself from its departure.
export function enter(rows){
  if(calm.matches)return;
  [...rows].slice(0,8).forEach((row,i)=>{
    if(row.wave?.playState==='running')return;
    const delay=Math.round(190*(1-.78**i)),easing='cubic-bezier(.23,1,.32,1)';
    row.wave=row.animate([{opacity:0,transform:`translateY(${16-i}px)`},{opacity:1,transform:'none'}],{duration:400,delay,easing,fill:'backwards'});
    row.querySelector('.shape')?.animate([{clipPath:'inset(0 100% 0 0)'},{clipPath:'inset(0)'}],{duration:620,delay:delay+90,easing,fill:'backwards'});
  });
}
// Rows are reused by key, so a tap, the focus and the scroll position survive a refresh.
export function fill(list,items,keyOf,draw){
  const rows=list.rows??=new Map(),first=!rows.size,keys=new Set(items.map(keyOf));
  for(const [key,row] of rows)if(!keys.has(key)){row.remove();rows.delete(key);}
  let cursor=list.firstChild;
  for(const item of items){
    const key=keyOf(item),{signature,build}=draw(item);
    let row=rows.get(key);
    if(!row||(row.signature!==signature&&!(pressed&&row.contains(pressed)))){
      const fresh=make('li','',build());fresh.signature=signature;fresh.rowKey=key;
      const focused=row?.contains(document.activeElement)?[...row.querySelectorAll('button')].indexOf(document.activeElement):-1;
      if(row){
        // An entrance under way goes on in the new row.
        const entrance=row.wave?.playState==='running'?row.wave:null;
        if(cursor===row)cursor=fresh;row.replaceWith(fresh);
        if(entrance)(fresh.wave=fresh.animate(entrance.effect.getKeyframes(),entrance.effect.getTiming())).currentTime=entrance.currentTime;
      }
      rows.set(key,row=fresh);
      if(focused>=0){const buttons=fresh.querySelectorAll('button');const near=buttons[focused]?.disabled?buttons[focused?focused-1:1]:buttons[focused];(near??buttons[0])?.focus({preventScroll:true});}
    }
    if(row===cursor)cursor=cursor.nextSibling;else list.insertBefore(row,cursor);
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
