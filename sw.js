/* Service worker: офлайн-режим.
   Оболочка кэшируется при установке; HTML — network-first (чтобы обновления
   приезжали сразу), ассеты — stale-while-revalidate. */

const CACHE = "java-quiz-v0.284";

const BASE_ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icons/icon-32.png",
  "./icons/sprite.svg",
  "./icons/icon-64.png",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-192.png",
  "./icons/icon-maskable-512.png",
];

const collectAssets = async () => {
  const base = self.location.href;
  const urls = new Set(BASE_ASSETS.map((entry) => new URL(entry, base).href));

  const add = (value) => urls.add(new URL(value, base).href);

  try {
    const html = await (await fetch("./index.html", { cache: "no-store" })).text();
    const entries = [...html.matchAll(/(?:src|href)="((?:js|css)\/[^"]+)"/g)].map((match) => match[1]);
    entries.forEach(add);

    const queue = entries.filter((entry) => entry.startsWith("js/")).map((entry) => new URL(entry, base).href);
    const visited = new Set();

    while (queue.length) {
      const moduleUrl = queue.shift();
      if (visited.has(moduleUrl)) continue;
      visited.add(moduleUrl);

      let source = "";
      try {
        const response = await fetch(moduleUrl, { cache: "no-store" });
        if (!response.ok) continue;
        source = await response.text();
      } catch (error) {
        continue;
      }

      const specs = [
        ...source.matchAll(/from\s*["']([^"']+)["']/g),
        ...source.matchAll(/import\s*["']([^"']+)["']/g),
      ].map((match) => match[1]);

      for (const spec of specs) {
        if (!spec.startsWith("./") && !spec.startsWith("../")) continue;
        const resolved = new URL(spec, moduleUrl);
        if (resolved.origin !== self.location.origin) continue;
        if (!resolved.pathname.endsWith(".js")) continue;
        add(resolved.href);
        if (!visited.has(resolved.href)) queue.push(resolved.href);
      }
    }
  } catch (error) {
    /* не удалось собрать список — кэшируем хотя бы оболочку */
  }

  return [...urls];
};

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const assets = await collectAssets();
      await cache.addAll(assets);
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
    /* Навигацию берём мимо HTTP-кэша: иначе HTML живёт до 10 минут и
       фикс не доезжает до устройства. */
    const response = await fetch(request, isNavigation(request) ? { cache: "no-store" } : undefined);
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
