// Rewrites operating calendars without changing the format or the meaning: services that run on the
// same days become one entry, stored as the date range and weekdays that need the fewest exceptions.
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync,gzipSync} from 'node:zlib';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

export const pack=data=>gzipSync(JSON.stringify(data),{level:9});
export function editionDays(first,last){
  const days=[];
  for(let time=Date.parse(first+'T00:00:00Z');time<=Date.parse(last+'T00:00:00Z');time+=86400000){
    const iso=new Date(time).toISOString().slice(0,10);
    days.push({iso,key:iso.replaceAll('-',''),weekday:(new Date(time).getUTCDay()+6)%7});
  }
  return days;
}
export function operatingDays([first,last,mask,exceptions],days){
  return days.map(({iso,key,weekday})=>{
    const override=exceptions[key];
    return (override===undefined?iso>=first&&iso<=last&&Boolean(mask&(1<<weekday)):override===1)?1:0;
  });
}
function encode(running,days){
  const total=running.reduce((sum,on)=>sum+on,0);
  if(!total)return ['','',0,{}];
  let best=total,start=0,end=-1,mask=0;
  // Only the days next to a change can bound the best range.
  const starts=[],ends=[];
  for(let i=0;i<days.length;i++)if(running[i]){
    if(!running[i-7])starts.push(i);
    if(!running[i+7])ends.push(i);
  }
  for(const a of starts){
    const on=Array(7).fill(0),off=Array(7).fill(0);
    let i=a,inside=0;
    for(const b of ends){
      if(b<a)continue;
      for(;i<=b;i++){if(running[i]){on[days[i].weekday]++;inside++;}else off[days[i].weekday]++;}
      let cost=total-inside,bits=0;
      for(let day=0;day<7;day++){cost+=Math.min(on[day],off[day]);if(on[day]>off[day])bits|=1<<day;}
      if(cost<best){best=cost;start=a;end=b;mask=bits;}
    }
  }
  const service=end<start?['','',0,{}]:[days[start].iso,days[end].iso,mask,{}];
  const plain=operatingDays(service,days);
  running.forEach((on,i)=>{if(on!==plain[i])service[3][days[i].key]=on;});
  return service;
}
// Updates the service id of every trip row in place and returns the shorter service table.
export function compactServices(services,buckets,first,last){
  const days=editionDays(first,last),known=new Map(),remap=new Map(),compact=[];
  for(const row of new Set(buckets.flat())){
    if(!remap.has(row[3])){
      const running=operatingDays(services[row[3]],days),key=running.join('');
      if(!known.has(key)){known.set(key,compact.length);compact.push(encode(running,days));}
      remap.set(row[3],known.get(key));
    }
    row[3]=remap.get(row[3]);
  }
  return compact;
}

// Command line: compact the files of an existing data directory.
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const directory=process.argv[2];
  const load=name=>JSON.parse(gunzipSync(readFileSync(join(directory,name+'.gz'))));
  const save=(name,data)=>writeFileSync(join(directory,name+'.gz'),pack(data));
  for(const {year,first,last,buckets} of JSON.parse(readFileSync(join(directory,'editions.json'),'utf8'))){
    const index=load('index-'+year),names=buckets.flatMap((count,i)=>count?['trips-'+year+'-'+i]:[]),trips=names.map(load);
    const before=index.services.length;
    index.services=compactServices(index.services,trips,first,last);
    save('index-'+year,index);
    names.forEach((name,i)=>save(name,trips[i]));
    console.log(year,before+' services → '+index.services.length);
  }
}
