/* Offline copy of the app. build.py fills in the version (a hash of the files) and the list.
   Each file goes with its hash, so an old page from a server cache is not saved as a new version.
   The files are kept in IndexedDB, not in Cache Storage: all sites of one github.io account share an origin,
   and a neighbour that clears the caches it does not know would leave this app without its offline copy. */
const VERSION = '961125ed0a78',
  FILES = {
  "index.html": "sha256-qHgaX1Y2FyUoXAUMpVEiF83fzp4bsujBs7chbUFNJ0Y=",
  "manifest.webmanifest": "sha256-LgvqzlrN/yNb3ouvFDokhxnfp6C8AT5U5iWnjN/WLAY=",
  "icon.svg": "sha256-IhzLPhUAhiKLFf8PQymDhsSY4woyI4ggp47PuComz80=",
  "icon-192.png": "sha256-vxRYC+yE7NVI08msgfMRnynx7YHR7DwiaDSWoHtwTyk=",
  "icon-512.png": "sha256-2mb3xeJfiQvebSE0t6bEk61UBV/Yj1/tu7vveWj61r8=",
  "maskable-512.png": "sha256-pBzYUjkiRH+eWf2Rp43XOnwvVGU6mlhRKnCEGWBJe5w=",
  "apple-180.png": "sha256-r27g0tzS03kaNb0TJbP8O2zsuu2cTqIIOqQ6s7myM38=",
  "fonts/Mono400-cyrillic.woff2": "sha256-FDHt9g8Io9PIjIOikZz84bUxSZOTda2yrE9Yfv7tgK8=",
  "fonts/Mono400-latin.woff2": "sha256-fO1TQgeEyTzszLfCcjdZTw5B5aeZBYFWXwrvjtqenS8=",
  "fonts/Mono500-cyrillic.woff2": "sha256-7y2MYCdwQpY42kZ0xInaM3VULsXJuFbQYjBgAlgxtZw=",
  "fonts/Mono500-latin.woff2": "sha256-bmGDRDNcxDb/0l3rpPTLWmDKbDpIMuZ/I2ykOSL3Tuo=",
  "fonts/Mono600-cyrillic.woff2": "sha256-h4mxHZr8P2hsAj7X/0EffzvIOL4LCTNoXPsngxPPfng=",
  "fonts/Mono600-latin.woff2": "sha256-zsuPC8WLmWqCi8CiPigU5KzsM/D1Ma31ZcAkjiQgYeE=",
  "fonts/Sans400-cyrillic.woff2": "sha256-lAnuIYEfD1Jyt+HYKP6IOABbBXNIHvkG5+VbY/ZhCrA=",
  "fonts/Sans400-greek.woff2": "sha256-9ZjdBwDxVeL6z6qOz6ys45fUwsFT6c43q3rTEOhQW8I=",
  "fonts/Sans400-latin.woff2": "sha256-4ikehCz1rxZxIqIogadAx/Ldp3FvHozXZoAmT0qFlHA=",
  "fonts/Sans400i-cyrillic.woff2": "sha256-6HMafisA/E9eSuR7/1Fo6lTnBsGDyyE6u/iORgGeaHk=",
  "fonts/Sans400i-greek.woff2": "sha256-G8ELAWiLqfr6XCTXA3LZ2/wLOMCKlhJjhU01dRqJggo=",
  "fonts/Sans400i-latin.woff2": "sha256-bekS5TG2yYCE8bLV5akbrXe+Tmi8TjluQ8RvxDXl89k=",
  "fonts/SansCondensed500-latin.woff2": "sha256-47T9l/0gvHD9pm2NXwdF2NaVgGigJMtHJLvB/7bLwYM=",
  "fonts/SansCondensed600-latin.woff2": "sha256-PXKgkjxYMDWLCo4lsliuytvsv1QrbumiXzh4A+N9Vrk=",
  "fonts/SansCondensed700-latin.woff2": "sha256-R2iHjBB9ksUoplu6IGqHzc8saUUU51kH+5F3LPijiKU="
};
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
