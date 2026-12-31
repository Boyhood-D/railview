// Loads and decodes the files described by data/manifest.json.
import {mercator} from './geo.js';

const cache=new Map();
let manifest,asking=null;
const failed=new Map();
async function request(path,cacheMode){
  const response=await fetch('data/'+path,{cache:cacheMode,signal:AbortSignal.timeout(120000)});
  if(!response.ok)throw Object.assign(Error('Data request failed'),{status:response.status});
  return response;
}
async function readManifest(){
  const value=await (await request('manifest.json',manifest?'no-store':'no-cache')).json();
  const {files,editions}=value??{};
  if(!files?.network||!Object.values(files).every(name=>typeof name==='string'&&/^[\w-]+\.[a-f0-9]{10}\.gz$/.test(name))||!Array.isArray(editions)||
    !editions.every(e=>e?.year&&typeof e.first==='string'&&typeof e.last==='string'&&Array.isArray(e.buckets)))throw Error('Invalid manifest');
  return value;
}
function requestManifest(){
  return asking??=readManifest().finally(()=>{asking=null;});
}
export async function loadManifest(fresh=false){
  // Asked for by several parts of the page at once, the list is read once.
  if(!manifest||fresh)manifest=await requestManifest();
  return manifest;
}
// Whether the site was published again. The same list keeps the same object: whoever holds it knows that nothing changed.
export async function renewManifest(){
  try{
    const latest=await requestManifest();
    if(JSON.stringify(latest)===JSON.stringify(manifest))return false;
    manifest=latest;return true;
  }catch{return false;}
}
export async function loadFile(name){
  const {files}=await loadManifest(),path=files[name];
  if(!Object.hasOwn(files,name))throw Error('Unknown data file '+name);
  if(!cache.has(path)){
    const promise=request(path,failed.get(name)===path?'reload':'default').then(response=>
      new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json()).then(value=>{
        if(name.startsWith('trips-'))checkColumns(value);
        const result=name==='network'?decodeNetwork(value):value;
        failed.delete(name);
        return result;
      });
    cache.set(path,promise);
    promise.catch(()=>{
      if(cache.get(path)!==promise)return;
      cache.delete(path);
      // A damaged offline copy would otherwise fail on every retry.
      failed.set(name,path);
    });
  }
  try{return await cache.get(path);}
  catch(error){
    // The site was republished while this page was open: start again from its new file list.
    if(error.status===404&&files===manifest.files)await renewManifest();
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
    if(!Array.isArray(line)||line.length<4||line.length%2||!line.every(Number.isSafeInteger))throw Error('Invalid line');
    undelta(line);
    for(let i=1;i<line.length;i+=2){
      if(Math.abs(line[i-1])>180e6||Math.abs(line[i])>=90e6)throw Error('Invalid coordinates');
      line[i]=mercator(line[i]);
      if(!Number.isFinite(line[i])||Math.abs(line[i])>180e6)throw Error('Outside Web Mercator');
    }
    return Float64Array.from(line);
  };
  if(!Array.isArray(b)||!b.length||!Array.isArray(l)||!Array.isArray(r))throw Error('Invalid network');
  return {border:b.map(decode),lakes:l.map(decode),rails:r.map(decode)};
}
function checkColumns({columns}){
  if(!Array.isArray(columns)||columns.length<7||!columns.slice(0,7).every(c=>Array.isArray(c)&&c.length===columns[0].length))throw Error('Invalid trip columns');
}
// Rebuilds [id, line, number, service, calls, company] for the accepted services and numbers; calls repeats station, arrival, departure.
export function decodeTrips({lines,routes,rhythms,columns},accept=()=>true){
  checkColumns({columns});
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
