const CACHE_NAME = "portfolio-assets-v1";
const TTL_MS = 30 * 24 * 60 * 60 * 1000;
const CACHED_AT_HEADER = "x-sw-cached-at";
const STATIC_EXT_RE =
  /\.(?:glb|gltf|wasm|woff2?|ttf|otf|png|jpe?g|webp|avif|gif|svg|ico|css|js|mjs)$/i;

function isCacheableAssetRequest(request, url) {
  if (request.method !== "GET") return false;
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  if (request.headers.has("range")) return false;
  if (request.mode === "navigate") return false;
  if (request.headers.get("RSC") === "1") return false;
  if (url.searchParams.has("_rsc")) return false;

  const accept = request.headers.get("accept") || "";
  if (accept.includes("text/html")) return false;
  if (url.pathname === "/sw.js" || url.pathname.endsWith(".rsc")) return false;
  if (url.pathname.startsWith("/api/")) return false;

  if (url.origin === self.location.origin) {
    if (
      url.pathname.startsWith("/_next/static/") ||
      url.pathname.startsWith("/assets/") ||
      url.pathname.startsWith("/draco/")
    ) {
      return true;
    }
    return STATIC_EXT_RE.test(url.pathname);
  }

  return STATIC_EXT_RE.test(url.pathname);
}

function isEntryFresh(response) {
  const stamped = Number(response.headers.get(CACHED_AT_HEADER) || "0");
  if (!Number.isFinite(stamped) || stamped <= 0) return false;
  return Date.now() - stamped <= TTL_MS;
}

async function stampResponse(response) {
  const headers = new Headers(response.headers);
  headers.set(CACHED_AT_HEADER, String(Date.now()));
  const body = await response.clone().arrayBuffer();
  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function evictStaleEntries() {
  const names = await caches.keys();
  await Promise.all(
    names
      .filter((name) => name !== CACHE_NAME)
      .map((name) => caches.delete(name)),
  );

  const cache = await caches.open(CACHE_NAME);
  const requests = await cache.keys();
  await Promise.all(
    requests.map(async (req) => {
      const res = await cache.match(req);
      if (!res || !isEntryFresh(res)) {
        await cache.delete(req);
      }
    }),
  );
}

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    evictStaleEntries()
      .catch(() => {})
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (!isCacheableAssetRequest(request, url)) return;

  event.respondWith(
    (async () => {
      let cache = null;
      try {
        cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(request);
        if (cached && isEntryFresh(cached)) {
          return cached;
        }
        if (cached) {
          cache.delete(request).catch(() => {});
        }
      } catch {
        cache = null;
      }

      const networkResponse = await fetch(request);
      if (
        cache &&
        networkResponse.ok &&
        (networkResponse.type === "basic" || networkResponse.type === "cors")
      ) {
        stampResponse(networkResponse)
          .then((stamped) => cache.put(request, stamped))
          .catch(() => {});
      }
      return networkResponse;
    })(),
  );
});
