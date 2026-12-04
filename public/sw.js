self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = {
    title: "Lembrete Ciro",
    body: "Você tem um lembrete pendente no Ciro.",
    url: "/",
    tag: "ciro-reminder",
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = {
        title: typeof parsed.title === "string" && parsed.title ? parsed.title : payload.title,
        body: typeof parsed.body === "string" && parsed.body ? parsed.body : payload.body,
        url: typeof parsed.url === "string" && parsed.url ? parsed.url : payload.url,
        tag: typeof parsed.tag === "string" && parsed.tag ? parsed.tag : payload.tag,
      };
    } catch {
      const fallbackText = event.data.text();
      if (fallbackText) {
        payload.body = fallbackText;
      }
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/ciro-favicon.png",
      badge: "/ciro-favicon.png",
      tag: payload.tag,
      renotify: true,
      data: { url: payload.url },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification.data && event.notification.data.url) || "/";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ("focus" in client) {
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});
