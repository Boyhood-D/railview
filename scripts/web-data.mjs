// Encodes the map and the timetable into the compact files read by web/data.js.
import {createHash} from 'node:crypto';
import {mkdirSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {join} from 'node:path';

export const pack=data=>gzipSync(JSON.stringify(data),{level:9});

// Douglas-Peucker in metres. Line ends stay in place, so junctions remain joined.
export function simplify(line,tolerance){
  const count=line.length/2,keep=new Uint8Array(count),stack=[[0,count-1]];
  keep[0]=keep[count-1]=1;
  while(stack.length){
    const [a,b]=stack.pop();
    const mx=.111320*Math.cos(line[2*a+1]/1e6*Math.PI/180),my=.111132;
    const dx=(line[2*b]-line[2*a])*mx,dy=(line[2*b+1]-line[2*a+1])*my,length=dx*dx+dy*dy;
    let worst=tolerance*tolerance,at=-1;
    for(let i=a+1;i<b;i++){
      const px=(line[2*i]-line[2*a])*mx,py=(line[2*i+1]-line[2*a+1])*my;
      const t=length?Math.max(0,Math.min(1,(px*dx+py*dy)/length)):0;
      const distance=(px-t*dx)**2+(py-t*dy)**2;
      if(distance>worst){worst=distance;at=i;}
    }
    if(at>=0){keep[at]=1;stack.push([a,at],[at,b]);}
  }
  return line.filter((_,i)=>keep[i>>1]);
}
export const delta=line=>line.map((value,i)=>i<2?value:value-line[i-2]);
export function encodeNetwork({b,l=[],r},tolerance=1){
  const encode=lines=>lines.map(line=>delta(simplify(line,tolerance)));
  return {b:encode(b),l:encode(l),r:encode(r)};
}

// Trips that share a stop list or a rhythm share one entry: see decodeTrips in web/data.js.
export function encodeTrips(rows){
  const table=()=>{const ids=new Map();return {list:[],id(value){
    const key=JSON.stringify(value);
    if(!ids.has(key)){ids.set(key,this.list.length);this.list.push(value);}
    return ids.get(key);
  }};};
  const lines=table(),routes=table(),rhythms=table(),columns=[[],[],[],[],[],[],[]];
  let previous=0;
  for(const [id,line,number,service,calls,owner=''] of rows){
    const stops=[],times=[];
    let last=calls[1];
    for(let i=0;i<calls.length;i+=3){
      stops.push(calls[i]);times.push(calls[i+1]-last,calls[i+2]-calls[i+1]);last=calls[i+2];
    }
    [id-previous,lines.id([line,owner]),number,service,routes.id(stops),calls[1],rhythms.id(times)].forEach((value,i)=>columns[i].push(value));
    previous=id;
  }
  return {lines:lines.list,routes:routes.list,rhythms:rhythms.list,columns};
}

// File names carry a content hash: a page can never mix files from two publications.
export function writeSite(directory,files,editions){
  mkdirSync(directory,{recursive:true});
  for(const file of readdirSync(directory))rmSync(join(directory,file));
  const names={};
  for(const [name,data] of Object.entries(files)){
    const bytes=pack(data);
    names[name]=name+'.'+createHash('sha256').update(bytes).digest('hex').slice(0,10)+'.gz';
    writeFileSync(join(directory,names[name]),bytes);
  }
  writeFileSync(join(directory,'manifest.json'),JSON.stringify({files:names,editions})+'\n');
}
