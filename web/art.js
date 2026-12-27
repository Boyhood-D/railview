// Side views of the trains usually seen on Swiss lines. The timetable does not say which
// vehicle runs, so the page presents them as typical trains.
export const families={
  duplex:{name:'InterCity à deux étages',nose:'M0 10H262C282 10 296 17 304 31L310 45Q312 54 304 54H0Z',body:'#f4f3ef',cab:'M268 10C284 11 296 17 304 31L306 36H280Q272 36 270 27Z',front:'#d8262c',glass:'M284 17Q295 20 301 32H288Q284 32 284 28Z',decks:[[15,9],[34,9]],band:null,doors:[60,212],split:138,wheels:[24,112,164,250,284]},
  regioduplex:{name:'Train régional à deux étages',nose:'M0 10H270Q290 10 299 25L307 43Q311 54 302 54H0Z',body:'#f4f3ef',cab:'M272 10Q290 10 299 25L307 43Q311 54 302 54H278Z',front:'#d8262c',glass:'M284 15Q291 17 296 26L300 34H286Z',decks:[[15,9],[34,9]],band:null,doors:[44,94,186,236],doorColor:'#d8262c',split:138,wheels:[24,112,164,250,284]},
  tilting:{name:'Train pendulaire',nose:'M0 18H232C268 18 296 30 312 45Q318 54 306 54H0Z',body:'#f4f3ef',cab:'M250 19C278 22 299 32 312 45Q318 54 306 54H262Z',front:'#d8262c',glass:'M262 23Q283 27 296 36L276 37Q266 36 262 30Z',decks:[[26,11]],band:[42,3,'#d8262c'],doors:[50,204],split:130,wheels:[24,104,156,238,276]},
  giruno:{name:'Giruno, train du Gothard',nose:'M0 17H240C276 18 302 32 314 46Q318 54 308 54H0Z',body:'#f4f3ef',cab:'M246 17C278 19 302 32 314 46Q318 54 308 54H270Q256 38 246 17Z',front:'#d8262c',glass:'M266 22Q286 27 300 38L283 39Q271 34 266 22Z',decks:[[25,12]],band:[17,3,'#3a4147'],doors:[34,86,174,224],doorColor:'#d8262c',split:130,wheels:[130,20,262]},
  ice:{name:'ICE, grande vitesse allemande',nose:'M0 18H226C266 18 300 32 316 47Q320 54 308 54H0Z',body:'#f5f5f3',cab:null,glass:'M258 23Q282 29 296 39L276 39Q264 34 258 23Z',decks:[[25,11]],ribbon:true,band:[42,3,'#e2001a'],doors:[54,206],split:130,wheels:[24,104,156,238,278]},
  tgv:{name:'TGV à deux étages',nose:'M0 9H196C246 10 294 30 317 47Q320 54 308 54H0Z',body:'#e9ebed',cab:'M206 9C250 12 294 30 317 47Q320 54 308 54H252Q236 26 206 9Z',front:'#7a1f3d',glass:'M243 19Q266 26 282 37L262 36Q250 30 243 19Z',decks:[[14,9],[33,9]],band:null,doors:[60,184],split:122,wheels:[122,20,232,278]},
  railjet:{name:'Railjet autrichien',nose:'M0 17H198V54H0Z',body:'#a92a3b',cab:null,decks:[[25,11]],ribbon:true,band:[45,4,'#3b3f45'],doors:[46,182],split:112,wheels:[22,90,134,178],loco:{path:'M203 54V21Q204 16 212 16H284Q296 16 303 30L308 46Q310 54 302 54Z',color:'#b3202e',glass:'M284 20Q293 22 299 33H286Z',band:'#3b3f45',wheels:[224,240,276,292]}},
  night:{name:'Train de nuit',nose:'M0 17H198V54H0Z',body:'#3a4b8c',cab:null,decks:[[27,9]],small:true,stars:true,band:null,doors:[46,182],split:112,wheels:[22,90,134,178],loco:{path:'M203 54V21Q204 16 212 16H284Q296 16 303 30L308 46Q310 54 302 54Z',color:'#b3202e',glass:'M284 20Q293 22 299 33H286Z',band:'#3b3f45',wheels:[224,240,276,292]}},
  regional:{name:'Train régional',nose:'M0 18H266Q288 18 299 33L307 46Q311 54 302 54H0Z',body:'#f4f3ef',cab:'M268 18Q288 18 299 33L307 46Q311 54 302 54H280Z',front:'#d8262c',glass:'M281 22Q290 24 296 33L300 39H286Z',decks:[[26,12]],band:null,doors:[36,86,184,234],doorColor:'#d8262c',split:136,wheels:[136,22,262]},
  copper:{name:'Traverso cuivré',nose:'M0 18H258Q284 18 298 33L308 46Q312 54 303 54H0Z',body:'#a8643a',cab:'M262 18Q284 18 298 33L308 46Q312 54 303 54H276Z',front:'#2d2a28',glass:'M276 22Q288 25 296 34L300 39H284Z',decks:[[26,12]],band:null,doors:[36,86,184,234],doorColor:'#d9b08c',split:136,wheels:[136,22,262]},
  ter:{name:'Train régional français',nose:'M0 18H262Q288 18 300 33L308 46Q312 54 303 54H0Z',body:'#eef1f3',cab:'M264 18Q288 18 300 33L308 46Q312 54 303 54H278Z',front:'#1f5fa8',glass:'M279 22Q290 25 297 33L301 39H286Z',decks:[[26,12]],band:[44,4,'#1f5fa8'],doors:[36,86,184,234],doorColor:'#1f5fa8',split:136,wheels:[136,22,262]},
  panoramic:{name:'Train panoramique',nose:'M0 25Q0 15 10 15H188Q198 15 198 25V54H0Z',body:'#c9252b',cab:null,decks:[],panorama:true,band:null,doors:[],split:98,wheels:[18,80,116,180],loco:{path:'M203 54V25Q204 20 211 20H282Q294 20 298 30L302 46Q304 54 297 54Z',color:'#c9252b',glass:'M283 24Q291 25 294 35H284Z',band:'#f4f3ef',wheels:[224,240,268,284]}},
};
export function trainFamily(line){
  const name=line.toUpperCase().replace(/\s/g,''),type=name.match(/^[A-Z]*/)[0];
  if(['GEX','BEX','GPX','PE'].includes(type))return 'panoramic';
  if(type==='TGV')return 'tgv';
  if(type==='ICE')return 'ice';
  if(type==='RJX'||type==='RJ')return 'railjet';
  if(type==='NJ'||type==='EN')return 'night';
  if(type==='EC'||name==='IC2'||name==='IC21')return 'giruno';
  if(name==='IC5'||name==='IC51')return 'tilting';
  if(['IR26','IR35','IR46'].includes(name))return 'copper';
  if(type==='IC'||type==='IR')return 'duplex';
  if(type==='RE')return 'regioduplex';
  if(['TER','C','P','K','RL','L'].includes(type))return 'ter';
  return 'regional';
}
export function trainArt(family){
  const t=families[family],ink='#20262b',id='art-'+family,parts=[];
  const rect=(x,y,w,h,r,fill,more='')=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"${more}/>`;
  const limit=t.loco?192:t.cab?+t.cab.match(/^M(\d+)/)[1]-6:246;
  parts.push(`<path d="${t.nose}" fill="${t.body}"/>`);
  if(t.band&&!t.ribbon)parts.push(rect(0,t.band[0],330,t.band[1],0,t.band[2]));
  for(const [y,h] of t.decks){
    if(t.ribbon)parts.push(rect(6,y-1,limit-6,h+2,4,ink));
    const width=t.small?9:16,step=t.small?16:21;
    for(let x=10;x+width<limit;x+=step){
      if(t.split&&Math.abs(x+width/2-t.split)<width/2+4)continue;
      if(t.doors.some(d=>x+width>d-3&&x<d+15))continue;
      parts.push(rect(x,y,width,h,2.5,t.ribbon?'#5b6b76':'#34434e'));
    }
  }
  if(t.band&&t.ribbon)parts.push(rect(0,t.band[0],330,t.band[1],0,t.band[2]));
  if(t.panorama){
    for(const start of [6,104])for(let i=0;i<4;i++)parts.push(`<path d="M${start+i*22} 40V${i?18:26}${i?'':'Q'+start+' 18 '+(start+8)+' 18'}H${start+i*22+19}V40Z" fill="#8fb9c9"/>`,rect(start+i*22,18,19,3,1,'#cfe3ea'));
    parts.push(rect(0,45,198,2.5,0,'#f4f3ef'));
  }
  if(t.stars)for(const [x,y] of [[30,22],[72,46],[92,21],[128,47],[156,22],[172,46]])parts.push(`<circle cx="${x}" cy="${y}" r="1.2" fill="#dfe6ff"/>`);
  for(const x of t.doors)parts.push(rect(x,t.decks.length>1?30:24,12,t.decks.length>1?22:28,2,t.doorColor||'#c9cdd0'),rect(x+2.5,t.decks.length>1?33:27,7,t.decks.length>1?9:12,1.5,'#34434e'));
  if(t.split)parts.push(rect(t.split-1.5,t.decks.length>1?10:t.panorama?15:17.5,3,37,0,'#20262b',' opacity=".55"'));
  if(t.cab)parts.push(`<path d="${t.cab}" fill="${t.front}"/>`);
  if(t.glass)parts.push(`<path d="${t.glass}" fill="${ink}"/>`);
  parts.push(rect(0,50,330,4,0,ink,' opacity=".28"'));
  let loco='';
  if(t.loco)loco=`<clipPath id="${id}-l"><path d="${t.loco.path}"/></clipPath><rect x="196" y="44" width="10" height="4" fill="${ink}"/><g clip-path="url(#${id}-l)">${rect(200,10,120,50,0,t.loco.color)}${rect(200,43,120,4,0,t.loco.band)}${[222,240,258].map(x=>rect(x,27,12,9,1.5,ink,' opacity=".35"')).join('')}<path d="${t.loco.glass}" fill="${ink}"/>${rect(200,50,120,4,0,ink,' opacity=".28"')}</g>`;
  const top=t.loco?(t.panorama?20:16):t.decks.length>1?(family==='tgv'?9:10):family==='giruno'?17:18,px=t.loco?250:166;
  const wheels=[...t.wheels,...(t.loco?.wheels||[])],pairs=t.wheels.length?wheels.flatMap(x=>t.loco?.wheels.includes(x)?[x]:[x-7,x+7]):[];
  const lampX=t.loco?(t.panorama?296:302):family==='tgv'||family==='ice'?307:303;
  return `<svg class="train-art" viewBox="0 0 330 68" aria-hidden="true" focusable="false"><clipPath id="${id}"><path d="${t.nose}"/></clipPath>
<g fill="none" stroke="var(--art-line,#6d7780)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M${px} ${top}l-9-5 9-4M${px-9} ${Math.max(2,top-9.5)}h18"/></g>
<g>${pairs.map(x=>`<circle cx="${x}" cy="57" r="5" fill="#4a545c"/><circle cx="${x}" cy="57" r="1.8" fill="#aeb6bb"/>`).join('')}</g>
<g clip-path="url(#${id})">${parts.join('')}</g>${loco}<path d="${t.nose}" fill="none" stroke="var(--art-edge)" stroke-width="1"/>${t.loco?`<path d="${t.loco.path}" fill="none" stroke="var(--art-edge)" stroke-width="1"/>`:''}<circle cx="${lampX}" cy="47" r="1.8" fill="#fff3c4"/>
<path d="M0 63.5H330" stroke="var(--art-line,#6d7780)" stroke-width="2"/></svg>`;
}
