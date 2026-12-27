// Adds the lakes of swisstopo's swissTLMRegio (GeoPackage) to source/network.gz. Needs Node.js 24 or later.
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync,gzipSync} from 'node:zlib';
import {simplify} from './web-data.mjs';

const [lakes,output]=process.argv.slice(2),SMALLEST=1e6; // Square metres.
if(!output)throw Error('Usage: node scripts/import-lakes.mjs swissTLMRegio.gpkg source/network.gz');
function convert(east,north){
  const e=(east-2600000)/1e6,n=(north-1200000)/1e6;
  return [Math.round((2.6779094+4.728982*e+.791484*e*n+.1306*e*n*n-.0436*e**3)*1e6/.36),
    Math.round((16.9023892+3.238272*n-.270978*e*e-.002528*n*n-.0447*e*e*n-.014*n**3)*1e6/.36)];
}
function rings(bytes){
  const buffer=Buffer.from(bytes),result=[];
  let p=8+[0,32,48,48,64][(buffer[3]>>1)&7];
  const int=()=>{const value=buffer.readUInt32LE(p);p+=4;return value;};
  (function read(){
    if(buffer[p++]!==1)throw Error('Expected little-endian geometry');
    const kind=int(),size=kind>=3000?32:kind>=1000?24:16;
    if(kind%1000===6){for(let n=int();n--;)read();return;}
    if(kind%1000!==3)throw Error('Unsupported geometry '+kind);
    for(let n=int();n--;){
      const ring=[];
      for(let count=int();count--;p+=size)ring.push([buffer.readDoubleLE(p),buffer.readDoubleLE(p+8)]);
      result.push(ring);
    }
  })();
  return result;
}
const area=ring=>Math.abs(ring.reduce((sum,[x,y],i)=>{const [u,v]=ring[(i+1)%ring.length];return sum+x*v-u*y;},0))/2;
const database=new DatabaseSync(lakes,{readOnly:true}),rows=[];
for(const {geom} of database.prepare('SELECT geom FROM tlmregio_hydrography_lake').iterate()){
  const shape=rings(geom);
  if(area(shape[0])<SMALLEST)continue;
  for(const ring of shape){
    if(area(ring)<2e4)continue;
    // A closed ring is simplified in two halves, since its ends are the same point.
    const middle=ring.length>>1,line=part=>simplify(part.flatMap(([x,y])=>convert(x,y)),6);
    rows.push('L\t'+[...line(ring.slice(0,middle+1)),...line(ring.slice(middle)).slice(2)].join(' '));
  }
}
database.close();
const others=gunzipSync(readFileSync(output)).toString().split('\n').filter(row=>!row.startsWith('L\t'));
writeFileSync(output,gzipSync([...others,...rows].join('\n'),{level:9}));
console.log(rows.length+' lake outlines');
