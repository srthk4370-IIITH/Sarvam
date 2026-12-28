/* Service worker (PRD 9.1 PWA): offline commute pack (G8), cliffhanger push (G4), offline shell.
 * Register from the layout: navigator.serviceWorker.register("/sw.js")  (see components/blocks/you/hooks.ts).
 */
const SHELL = "shell-v4";
const ASSETS = "assets-v1"; // hashed build files: a name never changes its contents
const ASSETS_MAX = 250;
const PACK_PREFIX = "commute-";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(["/"]).catch(() => {})));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => (k.startsWith("shell-") && k !== SHELL) || (k.startsWith("assets-") && k !== ASSETS)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/* Cache the next session's pages + audio, reporting progress on the MessagePort. */
self.addEventListener("message", (event) => {
  const msg = event.data || {};
  const port = event.ports && event.ports[0];
  if (msg.type === "cache-pack" && Array.isArray(msg.urls)) {
    event.waitUntil(
      (async () => {
        try {
          const cache = await caches.open(msg.cache || `${PACK_PREFIX}default`);
          let done = 0;
          for (const url of msg.urls) {
            const res = await fetch(url, { mode: "cors", headers: msg.headers });
            if (!res.ok) throw new Error(`Couldn't download ${url} (${res.status})`);
            await cache.put(url, res);
            done += 1;
            if (port) port.postMessage({ done });
          }
          if (port) port.postMessage({ finished: true, done });
        } catch (e) {
          if (port) port.postMessage({ error: String((e && e.message) || e) });
        }
      })(),
    );
  }
  if (msg.type === "drop-pack" && msg.cache) event.waitUntil(caches.delete(msg.cache));
});

async function asset(req) {
  const cache = await caches.open(ASSETS);
  const hit = await cache.match(req.url);
  if (hit) return hit;
  const res = await fetch(req);
  // a missing file comes back as the app's page: never keep that under a script's name
  if (res.ok && !(res.headers.get("content-type") || "").includes("text/html")) {
    await cache.put(req.url, res.clone());
    const keys = await cache.keys();
    for (const old of keys.slice(0, Math.max(0, keys.length - ASSETS_MAX))) await cache.delete(old);
  }
  return res;
}

async function keepShell(res) {
  if (res.ok && (res.headers.get("content-type") || "").includes("text/html")) await (await caches.open(SHELL)).put("/", res);
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin && url.pathname.startsWith("/assets/")) return event.respondWith(asset(req));
  if (url.origin === self.location.origin && req.mode === "navigate") {
    // the kept shell at once, and the newest one fetched for next time
    const newer = fetch("/", { cache: "no-cache" }).then(async (res) => {
      await keepShell(res.clone());
      return res;
    });
    event.waitUntil(newer.catch(() => {}));
    return event.respondWith(caches.open(SHELL).then(async (c) => (await c.match("/")) || newer));
  }
  // Commute pack: cache first (works on the metro). Nothing else here is ever kept.
  event.respondWith(
    (async () => {
      const keys = await caches.keys();
      for (const k of keys) {
        if (!k.startsWith(PACK_PREFIX)) continue;
        const hit = await (await caches.open(k)).match(req.url, { ignoreVary: true });
        if (hit) return hit;
      }
      return fetch(req);
    })(),
  );
});

/* G4: at most one a day is enforced on the server; here we just show it. */
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { title: "Your book", body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Your book is waiting", {
      body: data.body || "",
      tag: data.tag || "cliffhanger",
      renotify: false,
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      data: { url: data.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      for (const w of wins) {
        if ("focus" in w) {
          w.navigate(url);
          return w.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
