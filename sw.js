// Keeps a copy of the app so it also works offline. The network is tried first, so updates arrive at once.
const STORE='magicstomp';
const FILES=['./','index.html','params.js','extras.js','manifest.webmanifest','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(STORE).then(c=>c.addAll(FILES)));self.skipWaiting()});
self.addEventListener('activate',e=>e.waitUntil(clients.claim()));
self.addEventListener('fetch',e=>{
  const url=new URL(e.request.url);
  if(e.request.method!=='GET'||url.origin!==location.origin)return;
  e.respondWith(fetch(e.request,{cache:'no-cache'}).then(r=>{
    if(r.ok){const c=r.clone();caches.open(STORE).then(s=>s.put(url.pathname,c))}
    return r;
  }).catch(()=>caches.match(url.pathname).then(r=>r||Response.error())));
});
