// Install an entire public release before replacing the previous offline copy.
const scope = self.registration.scope;
const cacheKey = 'profit-quote-v4';
const entry = new URL('./',scope);
const index = new URL('index.html',scope);
const assets = [
  './','app.js?v=d39b379816','calc.js?v=993336c78e','style.css?v=8a78962640',
  'app.webmanifest','mark.svg','qr.png','icon-32.png','icon-180.png',
  'icon-192.png','icon-512.png','maskable-512.png'
].map(file=>new URL(file,scope).href);

self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(cacheKey);
    await cache.addAll(assets.map(file=>new Request(file,{
      cache:'reload',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'
    })));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    await caches.delete('profit-quote-v1');
    await caches.delete('profit-quote-v2');
    await caches.delete('profit-quote-v3');
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);
  if(url.origin!==entry.origin)return;
  // Scan apps sometimes append tracking parameters. Never persist or forward them.
  const isEntry=req.mode==='navigate'&&[entry.pathname,index.pathname].includes(url.pathname);
  const key=isEntry?entry.href:url.href;
  if(!assets.includes(key))return;
  event.respondWith((async()=>{
    const cache=await caches.open(cacheKey);
    return (await cache.match(key)) || fetch(key,{credentials:'omit',referrerPolicy:'no-referrer'});
  })());
});
