// Side views of the trains, drawn from the vehicles and colours each company really uses on its lines.
// The timetable names the company but not the vehicle, so the page calls them usual trains.
import {companies,liveries} from './liveries.js';

const ink='#1d2429',pane='#3b4952';
const rect=(x,y,w,h,r,fill,more='')=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"${more}/>`;
const path=(d,fill,more='')=>`<path d="${d}" fill="${fill}"${more}/>`;
// Outline, start of the cab, windscreen and lamp for each kind of nose. Trains run to the right.
const noses={
  flat:{body:t=>`M0 ${t}H292Q302 ${t} 304 ${t+9}L307 47Q308 54 301 54H0Z`,cab:276,glass:t=>`M289 ${t+4}H297Q300 ${t+4} 301 ${t+9}L303 38H289Z`,mask:t=>`M284 ${t+2}H310V41H284Z`,lamp:[303.5,46]},
  short:{body:t=>`M0 ${t}H264Q286 ${t} 298 ${t+14}L307 45Q311 54 302 54H0Z`,cab:256,glass:t=>`M276 ${t+4}Q288 ${t+6} 295 ${t+15}L300 39H282Z`,mask:t=>`M268 ${t}H296L304 42H277Z`,lamp:[303.5,46]},
  long:{body:t=>`M0 ${t}H232C268 ${t} 296 30 312 45Q318 54 306 54H0Z`,cab:236,glass:t=>`M260 ${t+5}Q283 27 297 36.5L276 37.5Q265 36 260 ${t+5}Z`,mask:t=>`M250 ${t}Q290 24 306 40L268 41Q256 34 250 ${t}Z`,lamp:[306,46]},
  high:{body:t=>`M0 ${t}H196C246 ${t+1} 294 30 317 47Q320 54 308 54H0Z`,cab:206,glass:()=>'M243 19Q266 26 282 37L262 36Q250 30 243 19Z',mask:()=>'M243 19Q266 26 282 37L262 36Q250 30 243 19Z',lamp:[308,47]},
};
// Wheels in pairs hang in a bogie; the equipment of the train fills the room between two of them.
function wheels(list){
  const frames=[],boxes=[];let before=null;
  for(let i=0;i<list.length;i++)if(list[i+1]-list[i]<=16){
    const [a,b]=[list[i],list[i+1]];
    if(before!==null&&a-before>34)boxes.push(rect(before+9,53,a-before-18,4.6,1.4,'#59646c'),rect(before+9,53,(a-before-18)*.42,4.6,1.4,'#47525a'));
    frames.push(rect(a-4,53.4,b-a+8,4.4,2,'#262e34'),rect((a+b)/2-3,52.6,6,3.4,1.2,'#6f7b83'));before=b;i++;
  }
  return boxes.join('')+list.map(x=>`<circle cx="${x}" cy="57" r="5" fill="#39434a"/><circle cx="${x}" cy="57" r="3.9" fill="#87929a"/><circle cx="${x}" cy="57" r="3" fill="#4a555d"/><circle cx="${x}" cy="57" r="1.2" fill="#c3cacf"/>`).join('')+frames.join('');
}
// The light comes from above: the roof shines, the lower side falls into shade.
const light=id=>`<linearGradient id="${id}-s" x2="0" y2="1"><stop offset=".12" stop-color="#fff" stop-opacity=".42"/><stop offset=".3" stop-color="#fff" stop-opacity=".06"/><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset=".9" stop-color="#000" stop-opacity=".2"/></linearGradient>`;
const pairs=list=>list.flatMap(x=>[x-7,x+7]);
const pantograph=(x,top)=>`<path d="M${x} ${top}l-9-5 9-4M${x-9} ${Math.max(2,top-9.5)}h18" fill="none" stroke="var(--art-line)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`;
function lettering(marks=[]){
  return marks.map(([text,x,y,size,color,more=''])=>`<text x="${x}" y="${y}" font-size="${size}" font-weight="700" font-family="Helvetica Neue,Helvetica,Arial,sans-serif" fill="${color}"${more}>${text}</text>`).join('');
}
// The colours of a side from the roof down: roof, window zone, lower half, sill, and any extra lines.
function paint(t,top,end){
  const middle=t.middle??39,parts=[rect(0,0,330,60,0,t.body)];
  if(t.zone)parts.push(rect(0,top,end+16,middle-top,0,t.zone));
  if(t.low)parts.push(rect(0,middle,330,54-middle,0,t.low));
  if(t.sill)parts.push(rect(0,49.5,330,5,0,t.sill));
  if(t.roof)parts.push(rect(0,0,end+20,top+3,0,t.roof));
  for(const [y,h,color,from=0,to=330] of t.lines??[])parts.push(rect(from,y,to-from,h,0,color));
  return parts;
}
// Where the coaches end, where their doors are and where their windows go. A coach has a door at each end, and the same
// number of windows as the others: they fill the room between two doors, in the middle of it.
const GAP=4.5;
function plan(t){
  if(t.kind==='steam')return spread({...t,pane:t.pane??12},6,194,[],[100]);
  if(t.kind==='hauled')return t.glass?null:spread(t,2,196,t.duplex?[4,82,103,181]:[4,83,104,183],[99]);
  const nose=t.nose??'short',end=noses[nose].cab-2;
  const joints=t.joints??(t.power?[112,138]:nose==='high'?[108]:[120]),usual=t.power?[5,94,143,224]:nose==='high'?[6,90,114]:[6,102,126,224];
  const doors=(t.places??usual).filter(x=>x+16<end);
  // Behind the last door is the cab.
  return {...spread(t,4,t.until??(!t.places&&doors.includes(224)?224:end),doors,t.power?[...joints,joints[0]+13]:joints),joints,doors,end};
}
function spread(t,from,to,doors,joints){
  const pane=t.pane??16,edges=[...doors.map(d=>[d-2.5,d+14.5]),...joints.map(j=>[j-3.5,j+3.5]),[to,to]].sort((a,b)=>a[0]-b[0]),windows=[];let left=from;
  for(const [start,stop] of edges){
    const room=Math.min(start,to)-left,count=Math.min(t.count??99,Math.floor((room+GAP)/(pane+GAP)));
    for(let n=0;n<count;n++)windows.push(left+(room-count*(pane+GAP)+GAP)/2+n*(pane+GAP));
    left=Math.max(left,stop);
  }
  return {doors,joints,windows:windows.map(x=>Math.round(x*10)/10)};
}
// The windows of each coach, for the tests.
export function windowsOf(key){
  const t=liveries[key],place=plan(t);
  if(!place)return [];
  const {joints,windows}=place,walls=t.power?[joints[1]]:joints.filter(x=>x>0);
  return [...walls,Infinity].map((wall,n)=>windows.filter(x=>x<wall&&x>(walls[n-1]??-1)).length);
}
function glazing(t,from,to,joints,windows,rows){
  const parts=[],glare=[],w=t.pane??16;
  for(const [y,h] of rows){
    if(t.windows==='ribbon'){
      const cuts=[from,...joints.flatMap(j=>[j-3,j+3]),to];
      for(let i=0;i<cuts.length;i+=2)parts.push(rect(cuts[i],y-1.5,cuts[i+1]-cuts[i],h+3,2.5,t.ribbon??ink));
    }
    for(const x of windows){parts.push(rect(x,y,w,h,2.2,t.windows==='ribbon'?(t.ribbon?ink:pane):ink));glare.push(`M${x+w*.5} ${y}h${w*.3}l${-h*.55} ${h}h${-w*.3}Z`);}
  }
  // The sky in the windows.
  if(glare.length)parts.push(path(glare.join(''),'#cfe6f3',' opacity=".2"'));
  return parts;
}
function door(t,x,top){
  const color=Array.isArray(t.doors)?t.doors[Math.round(x/70)%t.doors.length]:t.doors??t.body,low=t.duplex?31:top+6;
  return rect(x,low,12,54-low-1,2,color,` stroke="${ink}" stroke-opacity=".32" stroke-width=".7"`)+rect(x+1.6,low+2.5,3.9,t.duplex?9:13,1,ink)+rect(x+6.5,low+2.5,3.9,t.duplex?9:13,1,ink);
}
const wrap=(id,shape,inside,edge=true)=>`<clipPath id="${id}"><path d="${shape}"/></clipPath>${light(id)}<g clip-path="url(#${id})">${inside}<path d="M0 0H330V60H0Z" fill="url(#${id}-s)"/></g>${edge?`<path d="${shape}" fill="none" stroke="var(--art-edge)"/>`:''}`;

// Multiple units: one or two decks, with or without a power module in the middle.
function unit(key,t){
  const top=t.duplex?10:t.top??18,nose=noses[t.nose??'short'],shape=nose.body(top),end=nose.cab;
  const {joints,doors,windows}=plan(t);
  const parts=paint(t,top,end);
  parts.push(...glazing(t,4,end-2,joints,windows,t.duplex?[[15,9],[34,9]]:[[t.high??top+7.5,t.tall??12]]));
  if(t.power)parts.push(rect(joints[0]+2,top,joints[1]-joints[0]-4,40,0,t.power===true?t.body:t.power),...[0,1,2,3].map(i=>rect(joints[0]+7,top+8+i*4,12,1.6,.8,ink,' opacity=".45"')));
  for(const x of doors)parts.push(door(t,x,top));
  for(const x of joints)parts.push(rect(x-1.6,top,3.2,40,0,ink,' opacity=".75"'));
  if(t.front)parts.push(path(t.cut??`M${end+6} 0H330V60H${end+(t.nose==='flat'?6:22)}Z`,t.front));
  if(t.extra)parts.push(t.extra);
  if(t.mask!==false&&t.mask)parts.push(path(nose.mask(top),t.mask===true?ink:t.mask));
  parts.push(path(nose.glass(top),t.mask?'#33414a':ink),path(nose.glass(top),'none',' stroke="#dcecf5" stroke-opacity=".45" stroke-width=".9"'),rect(0,51.5,330,3,0,'#000',' opacity=".2"'),lettering(t.text));
  const under=t.under??(t.power?pairs([24,125,232,276]):pairs([24,joints[0],end-24,end+22].filter(x=>x<290)));
  return {under:wheels(under),top:t.pantograph===false?'':pantograph(t.power?130:166,top),body:wrap('art-'+key,shape,parts.join('')),lamp:nose.lamp};
}
// A locomotive in front of a coach; tall panes make it a panoramic train.
function hauled(key,t){
  const l={body:t.body,...t.loco},coach=t.glass?'M0 26Q0 15 10 15H188Q198 15 198 26V54H0Z':t.duplex?'M0 14Q0 10 5 10H193Q198 10 198 14V54H0Z':'M0 17H198V54H0Z',top=t.glass?15:t.duplex?10:17,parts=paint(t,top,198);
  if(t.glass){
    for(let i=0;i<9;i++)parts.push(`<path d="M${6+i*20.8} 40V${i?17:26}${i?'':'Q6 17 14 17'}h${i?18.4:10.4}V40Z" fill="#7fa9ba"/>`,rect((i?6:14)+i*20.8,17,i?18.4:10.4,3.4,0,'#c5dbe3'));
  }else{
    parts.push(...glazing(t,2,196,[99],plan(t).windows,t.duplex?[[15,9],[34,9]]:[[25,t.tall??11]]),rect(97.5,top,3,44,0,ink,' opacity=".75"'));
    if(t.duplex)for(const x of plan(t).doors)parts.push(door(t,x,top));
    else for(const x of plan(t).doors)parts.push(rect(x,23,9,30,1.5,t.doors??t.body,` stroke="${ink}" stroke-opacity=".35" stroke-width=".7"`),rect(x+2.2,26,4.6,11,1,ink));
  }
  parts.push(rect(0,51.5,330,3,0,'#000',' opacity=".2"'),t.extra??'',lettering(t.text));
  const shape='M203 54V22Q204 17 211 17H284Q296 17 302 30L307 46Q309 54 302 54Z';
  const engine=[rect(200,10,120,50,0,l.body),l.low?rect(200,l.middle??42,120,14,0,l.low):'',l.roof?rect(200,10,120,11,0,l.roof):'',l.front?path('M280 0H330V60H292Z',l.front):'',
    ...[218,234,250].map(x=>rect(x,26,12,8,1.5,ink,' opacity=".4"')),path('M284 21Q292 22 298 32L299 34H285Z',ink),rect(268,24,9,28,1,ink,' opacity=".18"'),rect(200,51,120,4,0,ink,' opacity=".45"'),l.extra??'',lettering(l.text)];
  return {under:wheels([...pairs(t.glass?[24,174]:[18,80,118,180]),222,238,274,290])+rect(196,46,9,3,1,ink),top:pantograph(248,17),body:wrap('art-'+key,coach,parts.join(''))+wrap('art-'+key+'-l',shape,engine.join('')),lamp:[302.5,45]};
}
function steam(key,t){
  const l=t.loco,parts=paint(t,18,198);
  parts.push(...glazing({...t,pane:t.pane??12},6,194,[100],plan(t).windows,[[24,t.tall??11]]),rect(98.5,17,3,40,0,ink,' opacity=".75"'),lettering(t.text));
  const engine=`<path d="M206 53V22H242V30H290Q297 30 297 38V48H302V53Z" fill="${l.body}"/>${rect(203,19,42,4,1.5,l.roof??ink)}${rect(212,26,10,10,1,'#cfd9dd')}${rect(226,26,10,10,1,'#cfd9dd')}
${rect(281,14,8,17,1,ink)}${rect(279,12.5,12,3,1,ink)}${rect(258,24,9,7,3,'#c79a3c')}${rect(270,30,2,18,0,'#c79a3c')}${rect(248,30,2,18,0,'#c79a3c')}${rect(204,49,99,4,0,l.sill??'#a3242a')}
<path d="M284 9q-7-6-15-3t-16-2q-9-3-16 2" fill="none" stroke="var(--art-line)" stroke-width="3" stroke-linecap="round" opacity=".5"/>`;
  return {under:wheels(pairs([18,80,120,180]))+[222,240,258].map(x=>`<circle cx="${x}" cy="55" r="7" fill="#4a545c"/><circle cx="${x}" cy="55" r="2.2" fill="#aeb6bb"/>`).join('')+rect(222,54,36,2,1,'#aeb6bb')+wheels([284]),
    top:'',body:wrap('art-'+key,'M0 20Q0 18 3 18H195Q198 18 198 20V54H0Z',parts.join(''))+rect(196,47,9,3,1,ink)+engine,lamp:[301,44]};
}
// stops: names of the stops, because some line names exist in several parts of the country.
export function liveryOf(owner,line='',stops=''){
  const company=companies[owner],name=line.toUpperCase().replace(/\s/g,'');
  const rule=company?.lines.find(([lines,,where])=>(!where||where.test(stops))&&(!lines||lines.some(l=>l.endsWith('*')?name.startsWith(l.slice(0,-1)):l===name)));
  return rule&&liveries[rule[1]]?rule[1]:'plain';
}
export const companyOf=owner=>companies[owner]?.name??'';
export function trainArt(key){
  if(!Object.hasOwn(liveries,key))key='plain';
  const t=liveries[key],{under,top,body,lamp}=(t.kind==='hauled'?hauled:t.kind==='steam'?steam:unit)(key,t);
  return `<svg class="train-art" viewBox="0 0 330 62.4" aria-hidden="true" focusable="false">${top}<g>${under}</g>${body}<circle cx="${lamp[0]}" cy="${lamp[1]}" r="4.4" fill="#ffe9a6" opacity=".38"/><circle cx="${lamp[0]}" cy="${lamp[1]}" r="1.9" fill="#fffbe8"/></svg>`;
}
