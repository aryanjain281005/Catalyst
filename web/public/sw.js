// Shows the morning reminder and opens Today when it is tapped. Nothing else runs here.
self.addEventListener("push", (event) => {
  let data = { title: "Catalyst", body: "", url: "/today" };
  try { data = { ...data, ...event.data.json() }; } catch {}
  event.waitUntil(self.registration.showNotification(data.title, { body: data.body, icon: "/icon.svg", data: { url: data.url } }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/today", self.location.origin);
  if (url.origin !== self.location.origin) return;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((open) => {
    const tab = open.find((c) => new URL(c.url).origin === url.origin);
    return tab ? tab.navigate(url.href).then((c) => c?.focus()) : self.clients.openWindow(url.href);
  }));
});
