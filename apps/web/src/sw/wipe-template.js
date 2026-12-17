/* Robots For All: the wipe service worker (drafts preview only, never the live site).
 * Written instead of sw.js when the build runs with WIPE_DEVICES=true (docs/deploy.md §8a).
 * A device that opens the drafts preview again, online, fetches this worker on its usual update
 * check. It takes over at once (no "Update" tap), deletes every copy the site kept on the device
 * (pages, lessons, files) and removes itself; the next page opened comes fresh from the network.
 * (It doesn't reload open pages: navigating them from the worker closed the page in testing.) It keeps nothing and answers no requests, so pages always come from the network.
 * Learners' own saved work (programs, progress) is not in these caches and is left alone.
 */
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
      await self.registration.unregister();
    })()
  );
});
