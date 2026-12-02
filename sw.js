/* Service worker: офлайн-режим.
   Оболочка кэшируется при установке; HTML — network-first (чтобы обновления
   приезжали сразу), ассеты — stale-while-revalidate. */

const CACHE = "java-quiz-v18";

const ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./css/styles.css",
  "./js/app.js",
  "./js/data.js",
  "./js/storage.js",
  "./js/share.js",
  "./js/ui.js",
  "./js/util.js",
  "./js/practice.js",
  "./js/runner.js",
  "./js/cloud.js",
  "./js/vendor/telegram-web-app.js",
  "./icons/icon-32.png",
  "./icons/icon-64.png",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-192.png",
  "./icons/icon-maskable-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(ASSETS);
      /* активируемся сразу: страница перезагрузится сама на свежей версии */
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

const isNavigation = (request) =>
  request.mode === "navigate" || (request.headers.get("accept") || "").includes("text/html");

const isCode = (url) => /\.(js|css|webmanifest)$/.test(url.pathname);

const putInCache = async (request, response) => {
  if (!response || response.status !== 200 || response.type === "opaque") return;
  const cache = await caches.open(CACHE);
  await cache.put(request, response.clone());
};

/* Свежий код важнее скорости: сначала сеть, при офлайне — кэш. */
const networkFirst = async (request) => {
  try {
    /* no-store: обходим HTTP-кэш, иначе модули приезжают старыми */
    const response = await fetch(request, { cache: "no-store" });
    await putInCache(request, response);
    return response;
  } catch (error) {
    const cached = await caches.match(request);
    if (cached) return cached;
    if (isNavigation(request)) return caches.match("./index.html");
    throw error;
  }
};

/* Картинки и иконки не меняются — отдаём из кэша сразу. */
const cacheFirst = async (request) => {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  await putInCache(request, response);
  return response;
};

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (isNavigation(request) || isCode(url)) {
    event.respondWith(networkFirst(request));
    return;
  }

  event.respondWith(cacheFirst(request));
});
