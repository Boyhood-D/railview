// Small helpers to build the page without any HTML text.
import {groupOf} from './trains.js';

export const $=id=>document.getElementById(id);
export const stored=(key,fallback)=>{try{return JSON.parse(localStorage.getItem('railview-'+key))??fallback;}catch{return fallback;}};
export const store=(key,value)=>{try{localStorage.setItem('railview-'+key,JSON.stringify(value));}catch{}};
export function text(element,value){if(element.textContent!==value)element.textContent=value;}
export function make(tag,className,content){
  const element=document.createElement(tag);
  if(className)element.className=className;
  if(content!==undefined)element.append(...[content].flat());
  return element;
}
// Rows are reused by key, so a tap, the focus and the scroll position survive a refresh.
export function fill(list,items,keyOf,draw){
  const rows=list.rows??=new Map(),keys=new Set(items.map(keyOf));
  for(const [key,row] of rows)if(!keys.has(key)){row.remove();rows.delete(key);}
  let cursor=list.firstChild;
  for(const item of items){
    const key=keyOf(item),{signature,build}=draw(item);
    let row=rows.get(key);
    if(!row||row.signature!==signature){
      const fresh=make('li','',build());fresh.signature=signature;fresh.rowKey=key;
      const focused=row?.contains(document.activeElement)?[...row.querySelectorAll('button')].indexOf(document.activeElement):-1;
      if(row){if(cursor===row)cursor=fresh;row.replaceWith(fresh);}
      rows.set(key,row=fresh);
      if(focused>=0){const buttons=fresh.querySelectorAll('button');(buttons[focused]??buttons[0])?.focus({preventScroll:true});}
    }
    if(row===cursor)cursor=cursor.nextSibling;else list.insertBefore(row,cursor);
  }
}
export function pill(line){return make('span','pill '+groupOf(line),line);}
export function button(className,children,action){
  const element=make('button',className,children);element.type='button';element.addEventListener('click',action);return element;
}
export function icon(path){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),line=document.createElementNS(svg.namespaceURI,'path');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');line.setAttribute('d',path);svg.append(line);return svg;
}
// "de Berne", "d’Olten".
export const fromPlace=name=>(/^[aeiouyàâäéèêîïôöûü]/i.test(name)?'d’':'de ')+name;
