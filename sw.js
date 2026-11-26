/* Gestor de Entrega · guarda os arquivos do app para abrir sem internet.
   Página (index): tenta a internet primeiro; sem internet, usa a cópia guardada.
   Arquivos (js, css, imagens): usa a cópia guardada (o ?v= muda a cada versão) e busca na internet o que faltar.
   Supabase e outros sites: passam direto (os dados ficam no app, na fila e na cópia do IndexedDB). */
const CACHE = "ge-app-v1";
const EXTRAS = ["js/vendor/supabase.js", "js/vendor/xlsx.full.min.js", "js/vendor/jspdf.umd.min.js", "js/vendor/html2canvas.min.js", "js/vendor/jszip.min.js",
  "img/logo-preta.png", "img/logo-branca.png", "img/icone.png", "img/icon-192.png", "manifest.webmanifest"];

self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => Promise.all(EXTRAS.map(u => c.add(u).catch(() => null))))); });
self.addEventListener("activate", e => { e.waitUntil(Promise.all([self.clients.claim(), caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))])); });

// a página manda a lista do que está usando: guarda tudo e apaga versões antigas dos mesmos arquivos
self.addEventListener("message", e => {
  if(!e.data || e.data.tipo !== "guardar") return;
  const urls = [...new Set(e.data.urls || [])];
  e.waitUntil(caches.open(CACHE).then(async c => {
    await Promise.all(urls.map(u => c.match(u).then(r => r || c.add(u).catch(() => null))));
    const atuais = new Set(urls.map(u => new URL(u, self.registration.scope).href));
    const base = u => { const x = new URL(u); return x.origin + x.pathname; }, bases = new Set([...atuais].map(base));
    for(const req of await c.keys()){ const u = req.url; if(new URL(u).search && bases.has(base(u)) && !atuais.has(u)) await c.delete(req); }
  }));
});

self.addEventListener("fetch", e => {
  const req = e.request; if(req.method !== "GET") return;
  const url = new URL(req.url); if(url.origin !== self.location.origin) return;
  if(req.mode === "navigate"){
    e.respondWith(fetch(req).then(r => { const cp = r.clone(); caches.open(CACHE).then(c => c.put(new URL("./", self.registration.scope).href, cp)); return r; })
      .catch(() => caches.match(new URL("./", self.registration.scope).href).then(r => r || caches.match(req))));
    return;
  }
  e.respondWith(caches.match(req).then(r => r || fetch(req).then(res => { if(res.ok){ const cp = res.clone(); caches.open(CACHE).then(c => c.put(req, cp)); } return res; })));
});
