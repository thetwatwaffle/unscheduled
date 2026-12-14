// Notification worker only: shows pushes and opens the site. It caches nothing and loads no outside code.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

function safePath(value) {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//") ? value : "/vault";
}

self.addEventListener("push", (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch { payload = {}; }
  const notification = payload.notification || {};
  const data = payload.data || {};
  const title = notification.title || data.title || "The Reference Standard";
  event.waitUntil(self.registration.showNotification(title, {
    body: notification.body || data.body || "",
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    data: { path: safePath(data.path) },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = safePath(event.notification.data && event.notification.data.path);
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if ("focus" in client) { await client.focus(); if ("navigate" in client) await client.navigate(path).catch(() => undefined); return; }
    }
    await self.clients.openWindow(path);
  })());
});
