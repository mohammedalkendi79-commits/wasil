const C='wasil-v6';
const ASSETS=['./','./index.html','./styles.css','./app.js','./data.js','./manifest.webmanifest','./assets/logo-ink.png','./assets/logo-cream.png','./assets/icon-192.png','./assets/icon-512.png','./assets/icon-180.png','./store.js','./assets/fonts/IBMPlexSansArabic-Light.ttf','./assets/fonts/IBMPlexSansArabic-Regular.ttf','./assets/fonts/IBMPlexSansArabic-SemiBold.ttf','./assets/fonts/Tajawal-Bold.ttf','./widget.html','./privacy.html','./download.html','./config.js','./supabase.js','./analytics.js','./vendor/zxing.min.js','./admin.html','./admin.js','./assets/icon-180.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET') return;
  e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request).then(res=>{
    const copy=res.clone(); caches.open(C).then(c=>c.put(e.request,copy)); return res;
  }).catch(()=>caches.match('./index.html'))));
});
