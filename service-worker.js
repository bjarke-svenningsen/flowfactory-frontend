// SG Seest Gulvteknik Service Worker
// Provides offline caching and PWA functionality

const CACHE_NAME = 'breeze-portal-v197';
const urlsToCache = [
  '/',
  '/dashboard.html',
  '/mobile.html',
  '/pages/calendar.html',
  '/js/calendar.js',
  '/index.html',
  '/css/dashboard.css',
    '/css/tokens.css',
  '/css/login.css',
  '/css/windows-dialog.css',
  '/css/mobile.css',
  '/css/mobile-app.css',
  '/js/dashboard.js',
  '/js/login.js',
  '/js/api.js',
  '/js/pwa-init.js',
  '/js/offline-queue.js',
  '/js/mobile-sync.js',
  '/js/mobile-app.js',
  '/manifest.json',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-192.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
  '/seestlogo.png',
  '/favicon.svg'
];

// Mobil-endpoints som MAA caches til offline brug (indeholder ALDRIG oekonomi).
// Alt andet under /api/ passeres urt - oeconomi og andre data caches aldrig.
const MOBILE_CACHEABLE = ['/api/mobile/'];

// Install event - cache resources
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => {
        console.log('Opened cache');
        return cache.addAll(urlsToCache);
      })
      .catch(err => {
        console.log('Cache failed:', err);
      })
  );
  self.skipWaiting();
});

// Fetch event - NETWORK FIRST for HTML/JS/CSS, then cache
self.addEventListener('fetch', event => {
  // Always fetch fresh HTML, JS, CSS files
  // Lad POST/PUT/DELETE og API/socket-trafik passere urÃ¸rt (POST mÃ¥ ikke caches, API mÃ¥ aldrig caches)
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.pathname.startsWith('/socket.io/') || url.pathname.startsWith('/uploads/')) return;
  // Mobil-endpoints (GET): net foerst, fallback til cache - saa appen viser
  // senest hentede sager uden net. Kun /api/mobile/ caches; aldrig oeconomi-endpoints.
  if (url.pathname.startsWith('/api/')) {
    if (!MOBILE_CACHEABLE.some(p => url.pathname.startsWith(p))) return;
    event.respondWith(
      fetch(event.request)
        .then(response => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => caches.match(event.request))
    );
    return;
  }
  const shouldAlwaysFetch =
    event.request.url.includes('.html') ||
    event.request.url.includes('.js') ||
    event.request.url.includes('.css') ||
    event.request.url.includes('dashboard') ||
    event.request.url.includes('pages/');
  
  if (shouldAlwaysFetch) {
    // Network first - always get fresh version
    event.respondWith(
      fetch(event.request)
        .then(response => {
          if (!response || !response.ok) return response;
          // Cache the fresh response
          const responseToCache = response.clone();
          caches.open(CACHE_NAME).then(cache => {
            cache.put(event.request, responseToCache);
          });
          return response;
        })
        .catch(() => {
          // Fallback to cache if offline
          return caches.match(event.request);
        })
    );
  } else {
    // Cache first for images, fonts, etc.
    event.respondWith(
      caches.match(event.request)
        .then(response => {
          if (response) {
            return response;
          }
          
          const fetchRequest = event.request.clone();
          
          return fetch(fetchRequest).then(response => {
            if (!response || response.status !== 200 || response.type !== 'basic') {
              return response;
            }
            
            const responseToCache = response.clone();
            caches.open(CACHE_NAME).then(cache => {
              cache.put(event.request, responseToCache);
            });
            
            return response;
          });
        })
    );
  }
});

// Activate event - clean up old caches
self.addEventListener('activate', event => {
  const cacheWhitelist = [CACHE_NAME];
  
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames.map(cacheName => {
          if (cacheWhitelist.indexOf(cacheName) === -1) {
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
  
  return self.clients.claim();
});
