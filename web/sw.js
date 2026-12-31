// Keeps a complete copy of the site on the device, so that it opens without a connection.
// Files are only ever stored as one whole publication: a page never mixes two of them.
const NAME='railview',HOME=new URL('./',self.location).href,MANIFEST=HOME+'data/manifest.json';
const inside=url=>url.startsWith(HOME);

const wantedBy=(html,files)=>[...html.matchAll(/(?:href|src)="([^":#]+)"/g)].map(match=>new URL(match[1],HOME).href).concat(Object.values(files).map(name=>new URL('data/'+name,HOME).href),HOME+'icons/icon-192.png').filter(inside);
// Without a connection nothing can be copied, but the copy already there may be complete.
async function whole(){
  try{
    const cache=await caches.open(NAME),[page,manifest]=await Promise.all([cache.match(HOME),cache.match(MANIFEST)]),{files}=await manifest.json();
    return (await Promise.all(wantedBy(await page.text(),files).map(url=>cache.match(url)))).every(Boolean);
  }catch{return false;}
}
async function refresh(){
  const get=async url=>{const response=await fetch(url,{cache:'no-cache',redirect:'error'});if(!response.ok)throw Error('Not available: '+url);return response;};
  const [page,manifest]=await Promise.all([get(HOME),get(MANIFEST)]),html=await page.clone().text(),{files}=await manifest.clone().json();
  const wanted=wantedBy(html,files);
  const cache=await caches.open(NAME),kept=new Set([HOME,MANIFEST,...wanted]);
  // Files with a version or a fingerprint in their name never change, the others are read again.
  await Promise.all([...kept].filter(url=>url!==HOME&&url!==MANIFEST).map(async url=>{if(!fixed(url)||!await cache.match(url))await cache.put(url,await get(url));}));
  await Promise.all([cache.put(HOME,page),cache.put(MANIFEST,manifest)]);
  for(const request of await cache.keys())if(!kept.has(request.url))await cache.delete(request);
}
const fixed=url=>/\?v=\w+$|\/data\/[\w-]+\.\w{10}\.gz$/.test(url);
const stored=async url=>caches.match(url,{cacheName:NAME});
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
