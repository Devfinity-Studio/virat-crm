import { NextResponse } from "next/server";

const SW_BODY = `// Lightweight service worker for push notifications and clearing legacy Next/Serwist caches.
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      if (typeof caches !== "undefined") {
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key)));
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("push", (event) => {
  let data = null;
  try {
    data = event.data?.json();
  } catch {
    data = null;
  }
  if (!data) return;

  const title = data.title ?? "New Notification";
  const options = {
    body: data.body ?? "You have a new update in Virat CRM.",
    icon: "/androidLogo.png",
    badge: "/androidLogo.png",
    data: {
      url: data.url ?? "/",
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.openWindow(event.notification?.data?.url ?? "/"),
  );
});
`;

export function GET() {
  return new NextResponse(SW_BODY, {
    status: 200,
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-cache, no-store, must-revalidate",
      "Service-Worker-Allowed": "/",
    },
  });
}
