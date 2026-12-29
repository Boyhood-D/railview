// Loads and decodes the files described by data/manifest.json.
import {mercator} from './geo.js';

const cache=new Map();
let manifest,asking=null;
async function request(path,cacheMode){
  const response=await fetch('data/'+path,{cache:cacheMode,signal:AbortSignal.timeout(120000)});
  if(!response.ok)throw Object.assign(Error('Data request failed'),{status:response.status});
  return response;
}
export async function loadManifest(fresh=false){
  // Asked for by several parts of the page at once, the list is read once.
  if(!manifest||fresh)manifest=await (asking??=request('manifest.json','no-cache').then(response=>response.json()).finally(()=>{asking=null;}));
  return manifest;
}
// Whether the site was published again. The same list keeps the same object: whoever holds it knows that nothing changed.
export async function renewManifest(){
  try{
    const latest=await (await request('manifest.json','no-cache')).json();
    if(!latest.files||JSON.stringify(latest)===JSON.stringify(manifest))return false;
    manifest=latest;return true;
  }catch{return false;}
}
export async function loadFile(name){
  const {files}=await loadManifest(),path=files[name];
  if(!path)throw Error('Unknown data file '+name);
  if(!cache.has(path)){
    const promise=request(path,'default').then(response=>
      new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json());
    cache.set(path,promise);
    promise.catch(()=>cache.delete(path));
  }
  try{return await cache.get(path);}
  catch(error){
    // The site was republished while this page was open: start again from its new file list.
    if(error.status===404){cache.clear();await loadManifest(true);}
    throw error;
  }
}
export function keepOnly(names){
  const kept=new Set([...names].map(name=>manifest.files[name]));
  for(const path of cache.keys())if(!kept.has(path))cache.delete(path);
}
export function undelta(line){
  for(let i=2;i<line.length;i++)line[i]+=line[i-2];
  return line;
}
export function decodeNetwork({b,l,r}){
  const decode=line=>{
    undelta(line);
    for(let i=1;i<line.length;i+=2)line[i]=mercator(line[i]);
    return Float64Array.from(line);
  };
  return {border:b.map(decode),lakes:l.map(decode),rails:r.map(decode)};
}
// Rebuilds [id, line, number, service, calls, company] for the accepted services and numbers; calls repeats station, arrival, departure.
export function decodeTrips({lines,routes,rhythms,columns},accept=()=>true){
  const [ids,lineIds,numbers,services,routeIds,starts,rhythmIds]=columns,rows=[];
  let id=0;
  for(let n=0;n<ids.length;n++){
    id+=ids[n];
    if(!accept(services[n],numbers[n]))continue;
    const stops=routes[routeIds[n]],times=rhythms[rhythmIds[n]],calls=new Array(stops.length*3);
    let time=starts[n];
    for(let i=0;i<stops.length;i++){
      calls[3*i]=stops[i];
      calls[3*i+1]=time+=times[2*i];
      calls[3*i+2]=time+=times[2*i+1];
    }
    const [line,owner]=lines[lineIds[n]];
    rows.push([id,line,numbers[n],services[n],calls,owner]);
  }
  return rows;
}
