// Draws the opening animation from the real map data: the border and the main lines, simplified.
// The frame is exactly the border, so the drawing can land on the live map. Run after a change of the network:
// node scripts/intro-art.mjs
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {decodeNetwork,decodeTrips} from '../web/data.js';
import {pathIndex} from '../web/paths.js';
import {createStations} from '../web/trains.js';

const root=new URL('../web/',import.meta.url),{files,editions}=JSON.parse(readFileSync(new URL('data/manifest.json',root)));
const data=name=>JSON.parse(gunzipSync(readFileSync(new URL('data/'+files[name],root))));
const {year,buckets}=editions.at(-1),network=decodeNetwork(data('network')),index=data('index-'+year);
createStations(index);const {stations}=index;
const wayOf=pathIndex(data('paths-'+year),network.rails),trips=buckets.flatMap((count,bucket)=>count?decodeTrips(data('trips-'+year+'-'+bucket)):[]);
// From, to, and a stop on the way that names the line.
const routes=[['Genève','St. Gallen','Bern'],['Basel SBB','Lugano','Arth-Goldau'],['Basel SBB','Brig','Bern'],['Lausanne','Brig','Sion'],['Lausanne','Zürich HB','Neuchâtel'],['Zürich HB','Chur','Sargans']];
const hubs=['Genève','Lausanne','Bern','Basel SBB','Zürich HB','St. Gallen','Chur','Lugano','Brig'];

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
const lines=routes.map(([from,to,through])=>{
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
  return {path:write(short),share:(2600/length).toFixed(1)};
});
const dots=hubs.map(name=>{const s=stations.find(s=>s[0]===name);return point(s[1],s[2]).map(Math.round);});
const svg=`<svg id="intro-map" viewBox="0 0 1000 ${height}"><path class="country" pathLength="100" d="${write(simplify(pairs(outline),1.3))}Z"/><g class="ways">${
  lines.map(l=>`<path pathLength="100" d="${l.path}"/>`).join('')}</g><g class="runs">${
  lines.map(l=>`<path pathLength="100" stroke-dasharray="${l.share} 300" d="${l.path}"/>`).join('')}</g><g class="hubs">${
  dots.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="7"/>`).join('')}</g></svg>`;
const page=new URL('index.html',root),html=readFileSync(page,'utf8'),place=/<svg id="intro-map"[\s\S]*?<\/svg>/;
if(!place.test(html))throw Error('The page has no place for the drawing');
writeFileSync(page,html.replace(place,()=>svg));
console.log('Opening drawing: '+svg.length+' characters');
