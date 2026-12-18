/* App shell installs quickly. Large model assets are cached on first use.
   Only this app's own cache versions are removed. */
const CACHE='ghostframe-studio-v4.2-beauty';
const MODEL_CACHE='ghostframe-face-models-v2';
const SHELL=['./','./index.html','./styles.css','./core.js','./library.js','./app.js','./manifest.json','./icon.jpg'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  const names=await caches.keys();
  await Promise.all(names.filter(n=>(n.startsWith('ghostframe-studio-')||n==='ghostframe-v1'||n==='ghostframe-v2')&&n!==CACHE).map(n=>caches.delete(n)));
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==self.location.origin||!url.href.startsWith(self.registration.scope))return;
  if((url.pathname.includes('/vendor/face_mesh/')||url.pathname.includes('/vendor/face_landmarker/'))){
    event.respondWith((async()=>{const cache=await caches.open(MODEL_CACHE),cached=await cache.match(request);
      if(cached)return cached;
      const response=await fetch(request);if(response.ok)try{await cache.put(request,response.clone())}catch{}
      return response;
    })());return;
  }
  if(request.mode==='navigate'){
    event.respondWith((async()=>{try{return await fetch(request)}catch{return (await caches.match('./index.html'))||Response.error()}})());return;
  }
  event.respondWith((async()=>{const cache=await caches.open(CACHE);return (await cache.match(request))||fetch(request)})());
});
