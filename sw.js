// Service worker: guarda la app para que abra sin conexión.
// Cambia VERSION al publicar una actualización para que el celular descargue los archivos nuevos.
const VERSION = 'armario-v2';
const ARCHIVOS = [
  './',
  "./estilos.css",
  "./fuentes/cormorant-garamond-600.woff2",
  "./iconos/icono-180.png",
  "./iconos/icono-192.png",
  "./iconos/icono-512.png",
  "./iconos/icono-maskable-512.png",
  "./iconos/icono.svg",
  "./index.html",
  "./manifest.webmanifest",
  "./src/datos/db.js",
  "./src/datos/repositorio.js",
  "./src/logica/controles.js",
  "./src/logica/fechas.js",
  "./src/logica/generador.js",
  "./src/logica/reglas.js",
  "./src/ui/app.js",
  "./src/ui/componentes.js",
  "./src/ui/contexto.js",
  "./src/ui/vistas/armario.js",
  "./src/ui/vistas/combinar.js",
  "./src/ui/vistas/hoy.js",
  "./src/ui/vistas/mas.js",
  "./src/ui/vistas/plan.js",
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((claves) => Promise.all(claves.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((guardado) => guardado || fetch(e.request))
  );
});
