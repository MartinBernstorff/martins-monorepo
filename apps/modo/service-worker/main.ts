import { createSavedApp } from "./saved-app.ts";

declare const self: ServiceWorkerGlobalScope;

const openSavedApp = async () =>
  createSavedApp(await caches.open("modo-app"), async (path, init) => await fetch(path, init));

const update = async () => {
  await (await openSavedApp()).update();
};

self.addEventListener("install", (event) => {
  event.waitUntil(update());
  void self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("message", (event) => {
  const answer = async () => {
    const isUpdated = await update().then(
      () => true,
      () => false,
    );
    event.ports[0]?.postMessage(isUpdated);
  };
  event.waitUntil(answer());
});

self.addEventListener("fetch", (event) => {
  const { method, mode, url } = event.request;
  const { origin, pathname } = new URL(url);
  if (method !== "GET" || origin !== self.location.origin) {
    return;
  }
  if (mode === "navigate" && !pathname.startsWith("/api/")) {
    event.respondWith(openSavedApp().then(async (app) => await app.page()));
    event.waitUntil(update().catch(() => null));
  } else if (pathname.startsWith("/assets/")) {
    event.respondWith(openSavedApp().then(async (app) => await app.asset(pathname)));
  }
});
