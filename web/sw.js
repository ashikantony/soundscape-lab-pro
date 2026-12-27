const CACHE = "soundscape-studio-v3";
const SHELL = ["./", "./index.html", "./style.css", "./theme.css", "./app.js",
  "./voice.js", "./audio-tools.js", "./shell.js", "./icon.svg", "./hero-art.svg",
  "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./studio-dsp.js", "./commerce.js", "./login.html", "./privacy.html", "./terms.html"];
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith("soundscape-studio-") && key !== CACHE)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  const scope = new URL(self.registration.scope);
  if (event.request.method !== "GET" || url.origin !== scope.origin ||
      !url.pathname.startsWith(scope.pathname) || url.pathname.includes("/api/")) return;
  event.respondWith(fetch(event.request).catch(() => caches.match(event.request)
    .then(cached => cached || Response.error())));
});
