// Keeps a complete copy of the site on the device, so that it opens without a connection.
// Files are only ever stored as one whole publication: a page never mixes two of them.
const NAME='railview',HOME=new URL('./',self.location).href,MANIFEST=HOME+'data/manifest.json';
const inside=url=>url.startsWith(HOME);

const PREFIX='railview:'+HOME+':',DONE=HOME+'.complete';
function wantedBy(html,{files}){
  if(!files?.network||!Object.values(files).every(name=>typeof name==='string'&&/^[\w-]+\.[a-f0-9]{10}\.gz$/.test(name)))throw Error('Invalid manifest');
  const urls=[...html.matchAll(/(?:href|src)="([^":#]+)"/g)].map(match=>new URL(match[1],HOME).href);
  return new Set([...urls.filter(url=>inside(url)&&url!==HOME&&url!==MANIFEST&&url!==DONE),...Object.values(files).map(name=>HOME+'data/'+name),HOME+'icons/icon-192.png']);
}
const fixed=url=>/\?v=\w+$|\/data\/[\w-]+\.[a-f0-9]{10}\.gz$/.test(url);
let current;
async function discover(names){
  names??=await caches.keys();
  for(const name of names.reverse())if(name.startsWith(PREFIX)&&await caches.match(DONE,{cacheName:name}))return name;
  if(names.includes(NAME))return NAME;
}
const active=()=>current??=discover();
async function stored(url){
  const name=await active();
  if(!name)return;
  const copy=await caches.match(url,{cacheName:name});
  if(copy||await caches.has(name))return copy;
  // Another worker may have retired this copy while the request was in flight.
  current=discover();
  const next=await current;
  if(next)return caches.match(url,{cacheName:next});
}
async function whole(){
  try{
    const [page,manifest]=await Promise.all([stored(HOME),stored(MANIFEST)]);
    const wanted=wantedBy(await page.text(),await manifest.json());
    return (await Promise.all([...wanted].map(stored))).every(Boolean);
  }catch{return false;}
}
async function refresh(){
  const get=async url=>{const response=await fetch(url,{cache:'no-cache',redirect:'error'});if(!response.ok)throw Error('Not available: '+url);return response;};
  const [page,manifest]=await Promise.all([get(HOME),get(MANIFEST)]),html=await page.clone().text(),data=await manifest.clone().text();
  // Refresh also reconciles the hint after an erasure or a worker update.
  const previous=(await caches.keys()).filter(name=>name===NAME||name.startsWith(PREFIX));
  current=discover(previous);
  const wanted=wantedBy(html,JSON.parse(data)),old=await current;
  const same=old&&await (await stored(HOME))?.text()===html&&await (await stored(MANIFEST))?.text()===data;
  let keep=old;
  if(!same||old===NAME||!await whole()){
    const name=PREFIX+crypto.randomUUID();
    try{
      const cache=await caches.open(name);
      await Promise.all([...wanted].map(async url=>{
        const copy=old&&(same||fixed(url))?await stored(url):null;
        await cache.put(url,copy??await get(url));
      }));
      await cache.put(HOME,page);
      await cache.put(MANIFEST,manifest);
      await cache.put(DONE,new Response('ready'));
    }catch(error){await caches.delete(name);throw error;}
    current=keep=name;
  }
  for(const name of previous)if(name!==keep)await caches.delete(name);
}
// In a tunnel a request can hang: the copy answers after a few seconds.
async function fresh(request,url){
  const network=fetch(request).then(response=>response.ok?response:Promise.reject(response));
  let timer;
  const late=new Promise(done=>{timer=setTimeout(done,3500);}).then(()=>stored(url)).then(copy=>copy??network);
  try{return await Promise.race([network,late]);}
  catch(error){return await stored(url)??(error instanceof Response?error:Response.error());}
  finally{clearTimeout(timer);}
}
let running=null;
const once=()=>running??=refresh().finally(()=>{running=null;});

self.addEventListener('install',event=>{self.skipWaiting();event.waitUntil(once());});
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('message',event=>{
  if(event.data!=='refresh')return;
  event.waitUntil(once().then(()=>true,whole).then(ready=>event.source?.postMessage({ready})));
});
self.addEventListener('fetch',event=>{
  const {request}=event,url=request.url.split('#')[0];
  if(request.method!=='GET'||!inside(url))return;
  if(request.mode==='navigate'){
    const page=url.split('?')[0];
    if(page===HOME||page===HOME+'index.html')event.respondWith(fresh(request,HOME));
  }
  // A running page already has a manifest, possibly newer than our copy.
  else if(url===MANIFEST&&request.cache==='no-store')return;
  else if(fixed(url)){
    event.respondWith(request.cache==='reload'?fresh(request,url):stored(url).then(copy=>copy??fetch(request)));
  }
  else event.respondWith(fresh(request,url));
});
