/* Service Worker for Jonah's Jungle Dreams — offline-ready cache-first */
const CACHE_NAME = 'jonahs-jungle-dreams-v2';

const IMAGE_NAMES = [
  'cover',
  'opening',
  'goodnight',
  '01-masked-tree-frog',
  '02-blue-jeans-frog',
  '03-leaf-katydid',
  '04-golden-tree-frog',
  '05-wandering-spider',
  '06-cat-eyed-snake',
  '07-eyelash-viper',
  '08-glass-frog',
  '09-red-eyed-tree-frog',
  '10-smooth-skinned-toad',
];

const AUDIO_FILES = [
  '01-masked-tree-frog.mp3',
  '02-blue-jeans-frog.mp3',
  '03-leaf-katydid.mp3',
  '04-golden-tree-frog.mp3',
  '05-wandering-spider.mp3',
  '06-cat-eyed-snake.mp3',
  '07-eyelash-viper.mp3',
  '08-glass-frog.mp3',
  '09-red-eyed-tree-frog.mp3',
  '10-smooth-skinned-toad.mp3',
  'ambient-rainforest.mp3',
  'credits.json',
];

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/styles.css',
  './js/book-data.js',
  './js/audio-engine.js',
  './js/page-turn.js',
  './js/app.js',
  './assets/icons/favicon.png',
  './assets/icons/apple-touch-icon.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/images/photos-manifest.json',
];

const PRECACHE_URLS = [
  ...CORE_ASSETS,
  ...IMAGE_NAMES.flatMap((name) => [
    `./assets/images/${name}.webp`,
    `./assets/images/${name}.jpg`,
  ]),
  ...AUDIO_FILES.map((file) => `./assets/audio/${file}`),
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_URLS.map(async (url) => {
            const response = await fetch(url, { cache: 'no-cache' });
            if (response.ok) {
              await cache.put(url, response);
            }
          })
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Let browser handle byte-range media requests cleanly when not fully cached
  if (request.headers.has('range')) {
    event.respondWith(
      fetch(request).catch(() => caches.match(request))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => {
          if (request.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return Response.error();
        });
    })
  );
});
