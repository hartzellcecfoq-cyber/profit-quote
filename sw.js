// This worker is scoped to this calculator and caches only its public assets.
const cacheKey='profit-quote-v1';
const url=file=>new URL(file,self.registration.scope).href;
const files=['./','index.html','app.js','calc.js','style.css','app.webmanifest','mark.svg','qr.png','icon-32.png','icon-180.png','icon-192.png','icon-512.png','maskable-512.png'].map(url);
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(cacheKey).then(cache=>cache.addAll(files)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET'||!files.includes(req.url))return;
  const cached=caches.open(cacheKey).then(cache=>cache.match(req));
  const refresh=fetch(req).then(response=>{
    if(!response.ok)throw new Error('暂时无法更新');
    const clone=response.clone();
    return caches.open(cacheKey).then(cache=>cache.put(req,clone)).catch(()=>{}).then(()=>response);
  });
  event.waitUntil(refresh.catch(()=>{}));
  event.respondWith(cached.then(hit=>{
    if(!hit)return refresh;
    return Promise.race([refresh.catch(()=>hit),new Promise(resolve=>setTimeout(()=>resolve(hit),1600))]);
  }));
});
