// アプリ版のオフライン対応。VERSION は roster.js の APP_VERSION と同じにする。
// HPH自己評価ツールと同じドメインに置くため、キャッシュの名前は重ならないものにする（hph-app- は使わない）。
const VERSION='0.3.1';
const PREFIX='hpheq-app-',CACHE=PREFIX+VERSION;
// members.json はここに入れない（常に最新を取得し、取得できないときは画面側が前回の名簿を使う）
const FILES=['./','index.html','instrument.js','roster.js','share-core.js','relay-config.js','score.js','app.js','share.js','pwa.js','manifest.webmanifest','icons/icon-192.png','icons/icon-512.png','icons/maskable-512.png','icons/apple-touch-icon.png'];
const URLS=new Set(FILES.map(f=>new URL(f,self.location).href));
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'}))))));
// このアプリの古いキャッシュだけを消す（同じドメインの他のページのものは消さない）
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith(PREFIX)&&n!==CACHE).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
self.addEventListener('message',e=>{if(e.data==='update')self.skipWaiting()});
self.addEventListener('fetch',e=>{
  const r=e.request;if(r.method!=='GET')return;
  const u=new URL(r.url);u.search='';u.hash='';
  if(!URLS.has(u.href))return;
  e.respondWith(caches.open(CACHE).then(c=>c.match(u.href)).then(hit=>hit||fetch(r)));
});
