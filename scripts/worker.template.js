// Only public, version-matched files belong here. Never intercept diary requests.
const scope=self.registration.scope;
const prefix='revision-shell:'+scope+':';
const absolute=path=>new URL(path,scope).href;
const urls=new Map(Object.keys(files).map(path=>[absolute(path),path]));
const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),
  n=>n.toString(16).padStart(2,'0')).join('');
const encode=text=>new TextEncoder().encode(text);
const name=digest(encode(JSON.stringify(files))).then(id=>prefix+id);
const openCache=async()=>caches.open(await name);
async function checked(path){
  const response=await fetch(absolute(path),{cache:'reload',credentials:'omit',redirect:'error'});
  if(!response.ok)throw Error('Download failed');
  const copy=response.clone();
  const bytes=path.endsWith('.png')?await copy.arrayBuffer():encode((await copy.text()).replaceAll('\r\n','\n'));
  if(await digest(bytes)!==files[path])throw Error('Incomplete release');
  return response;
}
async function prepare(repair){
  const cache=await openCache();
  await Promise.all([...urls].map(async ([url,path])=>{
    if(await cache.match(url))return;
    if(!repair)throw Error('Missing file');
    await cache.put(url,await checked(path));
  }));
}
self.addEventListener('install',event=>event.waitUntil(prepare(true).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  const current=await name;
  for(const key of await caches.keys())if(key.startsWith(prefix)&&key!==current)await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('message',event=>{
  if(event.data?.action!=='check' || !event.ports[0])return;
  event.waitUntil(prepare(event.data.repair===true).then(
    ()=>event.ports[0].postMessage(true),()=>event.ports[0].postMessage(false)));
});
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET')return;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin)return;
  if(request.mode==='navigate' && [scope,absolute('index.html')].includes(url.origin+url.pathname)){
    url.href=absolute('index.html');
  }
  const path=urls.get(url.href);
  if(!path)return;
  event.respondWith((async()=>{
    try{
      const cache=await openCache();
      const hit=await cache.match(url.href);
      if(hit)return hit;
      const response=await checked(path);
      await cache.put(url.href,response.clone());
      return response;
    }catch{return fetch(request)}
  })());
});
