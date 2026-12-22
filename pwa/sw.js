/* Offline copy of the app. build.py fills in the build and the list: each file with its hash.
   The hash is also the key in the store, so an update downloads only what has changed,
   and an old page from a server cache is not taken for a new one.
   The files are kept in IndexedDB, not in Cache Storage: all sites of one github.io account share an origin,
   and a neighbour that clears the caches it does not know would leave this app without its offline copy. */
const BUILD = '__BUILD__',
  FILES = __FILES__;
const TYPES = {
  html: 'text/html; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  woff2: 'font/woff2',
  webmanifest: 'application/manifest+json',
};

function store(mode, work) {
  return new Promise((done, fail) => {
    const open = indexedDB.open('pid-app-files', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('files');
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const db = open.result,
        tx = db.transaction('files', mode),
        req = work(tx.objectStore('files'));
      tx.oncomplete = () => {
        db.close();
        done(req?.result);
      };
      tx.onabort = tx.onerror = () => {
        db.close();
        fail(tx.error);
      };
    };
  });
}

/* Everything is downloaded first and written in one go: a broken download leaves the former version working */
async function save() {
  const have = await store('readonly', (s) => s.getAllKeys()),
    missing = Object.entries(FILES).filter(([, hash]) => !have.includes(hash));
  const all = await Promise.all(
    missing.map(async ([file, hash]) => {
      const r = await fetch(file, { cache: 'no-cache', integrity: hash });
      if (!r.ok) throw new Error(file + ': ' + r.status);
      return [hash, await r.arrayBuffer()];
    }),
  );
  await store('readwrite', (s) => {
    for (const [hash, body] of all) s.put(body, hash);
  });
}
const clean = () =>
  store('readwrite', (s) => {
    const all = s.getAllKeys(),
      used = Object.values(FILES);
    all.onsuccess = () =>
      all.result.forEach((k) => {
        if (!used.includes(k)) s.delete(k);
      });
  });

/* The page asks which build the next start will show */
self.addEventListener('message', (e) => e.ports[0]?.postMessage(BUILD));
self.addEventListener('install', (e) => e.waitUntil(save().then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(clean().then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url),
    root = new URL('./', self.location).pathname;
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(root)) return;
  const file = url.pathname.slice(root.length) || 'index.html';
  if (!Object.hasOwn(FILES, file)) return;
  e.respondWith(
    (async () => {
      const body = await store('readonly', (s) => s.get(FILES[file])).catch(() => null);
      return body ? new Response(body, { headers: { 'content-type': TYPES[file.split('.').pop()] } }) : fetch(e.request);
    })(),
  );
});
