// Permite abrir Pulso sin internet. Siempre intenta traer la versión nueva primero.
const CACHE = "pulso-v0.2.0";
const ARCHIVOS = [
  "./", "index.html", "css/temas.css", "css/fuentes-sobrio.css", "css/movimiento.css",
  "css/estilos.css", "css/pulso.css", "css/gatitos.css",
  "js/apariencia.js", "js/movimiento.js",
  "fuentes/plus-jakarta-sans-latin-wght-normal.woff2", "fuentes/plus-jakarta-sans-latin-wght-italic.woff2",
  "fuentes/plus-jakarta-sans-latin-ext-wght-normal.woff2", "fuentes/plus-jakarta-sans-latin-ext-wght-italic.woff2",
  "js/app.js", "js/nucleo.js", "js/horario.js", "js/preguntas.js", "js/registros.js",
  "js/analisis.js", "js/estadistica.js", "js/fuentes.js",
  "js/comun/sync.js", "js/comun/crypto.js", "js/comun/github.js", "js/comun/merge.js",
  "js/comun/store.js", "js/comun/errors.js", "js/comun/documento.js",
  "manifest.webmanifest", "img/icono.svg", "img/icono-192.png",
  "img/gatos/taza-sticker.webp", "img/gatos/ovni-sticker.webp",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

// Todas tus apps comparten el mismo origen (airktcher27.github.io): solo se borran las cachés viejas de ESTA app.
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k.startsWith("pulso-")).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || !url.pathname.includes("/pulso-app/")) return; // GitHub, ntfy y tus otras apps: no se tocan
  e.respondWith(
    fetch(e.request.url, { cache: "no-cache" })
      .then((r) => {
        const copia = r.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copia));
        return r;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
