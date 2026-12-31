const CACHE = "storvex-shell-1.8.0";
const ASSETS = ["/", "/styles.css", "/bundle.js", "/storage.js", "/security-transport.js", "/commercial-core.js", "/analytics-core.js", "/navigation-v15.js", "/icon.svg", "/icon-192.png", "/icon-512.png", "/manifest.webmanifest"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS))));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("storvex-shell-") && k !== CACHE).map((k) => caches.delete(k))))));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || !ASSETS.includes(u.pathname)) return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) {
      const copy = r.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
    }
    return r;
  }).catch(() => caches.match(e.request).then((r) => r || Response.error())));
});

self.addEventListener('push',event=>{
 let m;try{m=event.data?.json()||{};}catch{m={};}
 // Push intentionally contains no stock, prices, contacts or report contents.
 event.waitUntil(self.registration.showNotification('Storvex',{body:'Bạn có thông báo mới. Mở ứng dụng để xem.',icon:'/icon-192.png',badge:'/icon-192.png',tag:String(m.tag||'storvex').slice(0,100),data:{url:'/?notification='+encodeURIComponent(String(m.tag||''))}}));
});
self.addEventListener('notificationclick',event=>{event.notification.close();event.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(async windows=>{const w=windows.find(x=>new URL(x.url).origin===self.location.origin);if(w){await w.focus();w.postMessage({type:'storvex-notification'});return;}await clients.openWindow('/?notification=1');}));});
