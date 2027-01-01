/* Service worker: офлайн-кеш 3D-оболочки, моделей и текстур игры. */
const CACHE = 'narde-bmw-v3';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './src/engine.js',
  './src/ai.js',
  './src/audio.js',
  './src/game3d/layout.js',
  './src/game3d/assets.js',
  './src/game3d/stage.js',
  './src/game3d/pieces.js',
  './src/game3d/main.js',
  './vendor/three.bundle.js',

  // 2D-версия (legacy.html) на случай недоступности WebGL.
  './legacy.html',
  './legacy.css',
  './src/main.js',
  './src/art.js',

  // Модели Blender.
  './assets/models/board_half.glb',
  './assets/models/board_spine.glb',
  './assets/models/checker.glb',
  './assets/models/die.glb',
  './assets/models/cup.glb',
  './assets/models/tray.glb',
  './assets/models/table.glb',

  // Окружение и иконки.
  './public/env/studio.hdr',
  './public/icon.svg',
  './public/icon-maskable.svg',

  // PBR-текстуры.
  './public/textures/leather_albedo.png',
  './public/textures/leather_normal.png',
  './public/textures/leather_rough.png',
  './public/textures/wood_albedo.png',
  './public/textures/wood_normal.png',
  './public/textures/wood_rough.png',
  './public/textures/fabric_albedo.png',
  './public/textures/fabric_normal.png',
  './public/textures/plaster_normal.png',
  './public/textures/mm/floor_tiles_albedo.png',
  './public/textures/mm/floor_tiles_normal.png',
  './public/textures/mm/floor_tiles_orm.png',
  './public/textures/checker_orange_top.png',
  './public/textures/checker_steel_top.png',
  './public/textures/emblem_roundel.png',
  './public/textures/cup_medallion.png',
  './public/textures/lid_decal.png',
  './public/textures/window_view.jpg',
  './public/textures/art_poster.jpg',
  './public/textures/ring.png',
  './public/textures/glow.png',

  // Шрифты интерфейса.
  './public/fonts/cormorant-500-italic-cyrillic.woff2',
  './public/fonts/cormorant-500-italic-latin.woff2',
  './public/fonts/cormorant-600-normal-cyrillic.woff2',
  './public/fonts/cormorant-600-normal-latin.woff2',
  './public/fonts/cormorant-700-normal-cyrillic.woff2',
  './public/fonts/cormorant-700-normal-latin.woff2',
  './public/fonts/manrope-400-cyrillic.woff2',
  './public/fonts/manrope-400-latin.woff2',
  './public/fonts/manrope-500-cyrillic.woff2',
  './public/fonts/manrope-500-latin.woff2',
  './public/fonts/manrope-600-cyrillic.woff2',
  './public/fonts/manrope-600-latin.woff2',
  './public/fonts/manrope-700-cyrillic.woff2',
  './public/fonts/manrope-700-latin.woff2',
  './public/fonts/manrope-800-cyrillic.woff2',
  './public/fonts/manrope-800-latin.woff2',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const sameOrigin = new URL(req.url).origin === self.location.origin;
  // Навигацию отдаём сначала из сети: после обновления игры не залипает старая оболочка.
  // Офлайн — из кеша, в крайнем случае — сохранённый index.html.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && sameOrigin) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req).then((c) => c ?? caches.match('./index.html'))),
    );
    return;
  }
  event.respondWith(
    caches.match(req).then(
      (cached) =>
        cached ??
        fetch(req)
          .then((res) => {
            const copy = res.clone();
            if (res.ok && sameOrigin) {
              caches.open(CACHE).then((cache) => cache.put(req, copy));
            }
            return res;
          })
          .catch(() => Response.error()),
    ),
  );
});
