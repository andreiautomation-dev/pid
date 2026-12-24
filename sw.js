/* Offline copy of the app. build.py fills in the build and the list: each file with its hash.
   The hash is also the key in the store, so an update downloads only what has changed,
   and an old page from a server cache is not taken for a new one.
   The files are kept in IndexedDB, not in Cache Storage: all sites of one github.io account share an origin,
   and a neighbour that clears the caches it does not know would leave this app without its offline copy. */
const BUILD = '3841fe3edaa7',
  FILES = {
  "index.html": "sha256-PukiEl2oZ665X2NknIoxJPn9Azsj7snaWXeQB97xGW4=",
  "en.html": "sha256-bMfCvpJFpAY0MS4KSs9wraWnxrj+hPX21GsohwWmwl4=",
  "manifest.webmanifest": "sha256-dmfYFg9K7KtnOw/o6mOiUaVBOJ655XrJ3Xw7BKPHBrU=",
  "icon.svg": "sha256-BSIAozfV7wWektNiHGoj4j9ZyZl5V58JZrUE/Y3vq4U=",
  "icon-192.png": "sha256-39aE6352jJyPUw0H8qUON0Dkfyy4n4Arb5ZTsCHuweE=",
  "icon-512.png": "sha256-PkxbjzrNl62Z6wGTwVU0Cyga7v8iellVs+GeK0UK4S4=",
  "maskable-512.png": "sha256-Ukdx/Q03h1udBevIWCn7HkykKvGdF2UVirUM3LO/+Bs=",
  "apple-180.png": "sha256-OIg/Mqk8TWKusKVj/O/ez84w2oq4jiILrEEhWzzD85E=",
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
