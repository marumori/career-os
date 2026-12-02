/*
 * Career OS share target. When the user shares a message from another app
 * (e.g. WhatsApp) to Career OS on Android, this turns it into a #fragment on the
 * Job Updates page. Fragments are never sent to a server, so the message stays
 * on the device. This worker caches nothing and handles no other request.
 */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'POST' || url.pathname !== '/share-target') return;
  event.respondWith(
    (async () => {
      let text = '';
      try {
        const form = await event.request.formData();
        text = [form.get('title'), form.get('text'), form.get('url')]
          .filter((v) => typeof v === 'string' && v.trim())
          .join('\n')
          .slice(0, 20000);
      } catch (e) {
        text = '';
      }
      const target = text ? '/#share_text=' + encodeURIComponent(text) : '/#/evidence';
      return Response.redirect(target, 303);
    })()
  );
});
