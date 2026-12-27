// Draws the opening animation from the real map data: the border and the main lines, simplified.
// The frame is exactly the border, so the drawing can land on the live map. Run after a change of the network:
// node scripts/intro-art.mjs
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {trainArt} from '../web/art.js';
import {decodeNetwork,decodeTrips} from '../web/data.js';
import {pathIndex} from '../web/paths.js';
import {createStations} from '../web/trains.js';

const root=new URL('../web/',import.meta.url),{files,editions}=JSON.parse(readFileSync(new URL('data/manifest.json',root)));
const data=name=>JSON.parse(gunzipSync(readFileSync(new URL('data/'+files[name],root))));
const {year,buckets}=editions.at(-1),network=decodeNetwork(data('network')),index=data('index-'+year);
createStations(index);const {stations}=index;
const wayOf=pathIndex(data('paths-'+year),network.rails),trips=buckets.flatMap((count,bucket)=>count?decodeTrips(data('trips-'+year+'-'+bucket)):[]);
// From, to, a stop on the way, and the kind of train. They leave the large stations, as light spreads.
const routes=[['Zürich HB','Genève','Bern','long'],['Zürich HB','St. Gallen','Winterthur','long'],['Basel SBB','Lugano','Arth-Goldau','long'],['Basel SBB','Brig','Bern','long'],['Lausanne','Brig','Sion','long'],
  ['Zürich HB','Lausanne','Neuchâtel','long'],['Zürich HB','Chur','Sargans','long'],['Chur','St. Moritz','Thusis','long'],['Zürich HB','Schaffhausen','Bülach','suburban'],['Luzern','Bern','Langnau i.E.','regional'],['Landquart','Davos Platz','Klosters Platz','regional']];
const hubs=['Zürich HB','Bern','Basel SBB','Lausanne','Genève','Luzern','St. Gallen','Chur','Lugano','Brig'];

const outline=network.border.reduce((best,ring)=>ring.length>best.length?ring:best);
const xs=[],ys=[];
for(const ring of network.border)for(let i=0;i<ring.length;i+=2){xs.push(ring[i]);ys.push(ring[i+1]);}
const range=list=>list.reduce(([a,b],v)=>[Math.min(a,v),Math.max(b,v)],[Infinity,-Infinity]);
const [west,east]=range(xs),[south,north]=range(ys),scale=1000/(east-west),height=Math.round((north-south)*scale);
const point=(x,y)=>[(x-west)*scale,(north-y)*scale];

function simplify(points,tolerance){
  if(points.length<3)return points;
  const [ax,ay]=points[0],[bx,by]=points.at(-1),length=Math.hypot(bx-ax,by-ay);
  let far=0,at=0;
  points.forEach(([x,y],i)=>{const d=length?Math.abs((bx-ax)*(ay-y)-(ax-x)*(by-ay))/length:Math.hypot(x-ax,y-ay);if(d>far){far=d;at=i;}});
  return far>tolerance?[...simplify(points.slice(0,at+1),tolerance).slice(0,-1),...simplify(points.slice(at),tolerance)]:[points[0],points.at(-1)];
}
const write=points=>'M'+points.map(p=>p.map(v=>Math.round(v)).join(' ')).join('L');
const pairs=line=>Array.from({length:line.length/2},(_,i)=>point(line[2*i],line[2*i+1]));
const lines=routes.map(([from,to,through,kind])=>{
  let best=null;
  for(const [,,,,calls] of trips){
    const names=[];for(let i=0;i<calls.length;i+=3)names.push(stations[calls[i]][0]);
    const a=names.indexOf(from),b=names.indexOf(to),c=names.indexOf(through);
    if(a>=0&&c>a&&b>c&&(!best||b-a<best.stops.length-1))best={stops:calls.filter((_,i)=>i%3===0).slice(a,b+1)};
  }
  if(!best)throw Error('No train from '+from+' to '+to);
  const points=[];
  best.stops.forEach((stop,i)=>{
    const way=i&&wayOf(best.stops[i-1],stop);
    if(way)way.x.forEach((x,k)=>points.push(point(x,way.y[k])));else points.push(point(stations[stop][1],stations[stop][2]));
  });
  const short=simplify(points,1.6),length=short.reduce((sum,[x,y],i)=>i?sum+Math.hypot(x-short[i-1][0],y-short[i-1][1]):0,0);
  // Every light has the same size and about the same speed, whatever the length of its line.
  const dash=size=>Math.min(39,size/length*100).toFixed(1)+' 300';
  // Written backwards: a light then leads with the start of its dash, where its layers of different lengths meet.
  return {path:write(short.toReversed()),kind,pace:length<260?'short':length<520?'medium':'far',dash};
});
const dots=hubs.map(name=>{const s=stations.find(s=>s[0]===name);return point(s[1],s[2]).map(Math.round);});
// Each sheet of the relief is a block with its own place in space: no browser needs to nest three dimensions.
const box=`viewBox="0 0 1000 ${height}"`,each=(list,draw)=>list.map(draw).join('');
const svg=`<div id="intro-map" class="camera"><div class="shade"><svg ${box}><use href="#land"/></svg></div>${
  each([8,7,6,5,4,3,2,1],n=>`<div class="slab s${n}"><svg ${box}><use href="#land"/></svg></div>`)}<div class="top"><svg ${box}><defs><path id="land" pathLength="100" d="${write(simplify(pairs(outline),1.3))}Z"/>${
  each(lines,(l,i)=>`<path id="way${i}" pathLength="100" d="${l.path}"/>`)}</defs><use class="country" href="#land"/><g class="ways">${
  each(lines,(l,i)=>`<use href="#way${i}"/>`)}</g><g class="runs">${
  each(lines,(l,i)=>`<g class="${l.kind} ${l.pace}"><use class="glow" href="#way${i}" stroke-dasharray="${l.dash(34)}"/><use class="glow near" href="#way${i}" stroke-dasharray="${l.dash(60)}"/><use class="tail" href="#way${i}" stroke-dasharray="${l.dash(70)}"/><use class="head" href="#way${i}" stroke-dasharray="${l.dash(24)}"/></g>`)}</g><g class="hubs">${
  each(dots,([x,y])=>`<g><circle class="ring" cx="${x}" cy="${y}" r="9"/><circle cx="${x}" cy="${y}" r="6"/></g>`)}</g></svg></div></div>`;
// The train that passes under the name: a whole Giruno, from the drawing used in the panel. Both ends, and coaches between them.
const art=trainArt('giruno').replace(/^<svg[^>]*>|<\/svg>$/g,'').replace(/<path d="M0 6[^>]*>$|<rect x="0" y="6[^>]*>$/,'').replace(/(id="|url\(#)/g,'$1express-');
const text=art.match(/<text[\s\S]*?<\/text>/)[0],coach=108,coaches=1,length=330+coaches*coach+330;
const express=`<svg id="intro-train" viewBox="0 0 ${length} 68"><defs><g id="express">${art.replace(text,'')}</g></defs><use href="#express" transform="translate(330) scale(-1 1)"/>${
  each(Array(coaches).fill(0),(_,i)=>`<svg x="${330+i*coach}" width="${coach}" height="68" viewBox="0 0 ${coach} 68"><use href="#express"/></svg>`)}<g transform="translate(${330+coaches*coach})"><use href="#express"/>${text}</g></svg>`;
const page=new URL('index.html',root),html=readFileSync(page,'utf8'),train=/<svg id="intro-train"[\s\S]*?<\/svg>(?=<\/div>)/,place=/<div id="intro-map"[\s\S]*?<\/div>(?=<div class="nameplate">)/;
if(!place.test(html)||!train.test(html))throw Error('The page has no place for the drawing');
writeFileSync(page,html.replace(place,()=>svg).replace(train,()=>express));
console.log('Opening drawing: '+(svg.length+express.length)+' characters');
