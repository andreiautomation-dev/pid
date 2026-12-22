/* Offline copy of the app. build.py fills in the version (a hash of the files) and the list.
   Each file goes with its hash, so an old page from a server cache is not saved as a new version.
   The files are kept in IndexedDB, not in Cache Storage: all sites of one github.io account share an origin,
   and a neighbour that clears the caches it does not know would leave this app without its offline copy. */
const VERSION = '__VERSION__',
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
const key = (file) => VERSION + '/' + file;

/* Everything is downloaded first and written in one go: a broken download leaves the former version working */
async function save() {
  const all = await Promise.all(
    Object.entries(FILES).map(async ([file, integrity]) => {
      const r = await fetch(file, { cache: 'no-cache', integrity });
      if (!r.ok) throw new Error(file + ': ' + r.status);
      return [file, await r.arrayBuffer()];
    }),
  );
  await store('readwrite', (s) => {
    for (const [file, body] of all) s.put(body, key(file));
  });
}
const clean = () =>
  store('readwrite', (s) => {
    const all = s.getAllKeys();
    all.onsuccess = () =>
      all.result.forEach((k) => {
        if (!k.startsWith(VERSION + '/')) s.delete(k);
      });
  });

self.addEventListener('install', (e) => e.waitUntil(save().then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(clean().then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url),
    root = new URL('./', self.location).pathname;
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(root)) return;
  const file = url.pathname.slice(root.length) || 'index.html';
  if (!(file in FILES)) return;
  e.respondWith(
    (async () => {
      const body = await store('readonly', (s) => s.get(key(file))).catch(() => null);
      return body ? new Response(body, { headers: { 'content-type': TYPES[file.split('.').pop()] } }) : fetch(e.request);
    })(),
  );
});
