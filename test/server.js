/* A small server for the tests of the installed app: the files come from a function, so a test can change or drop them */
const http = require('http');
const TYPE = {
  html: 'text/html',
  js: 'text/javascript',
  png: 'image/png',
  svg: 'image/svg+xml',
  woff2: 'font/woff2',
  webmanifest: 'application/manifest+json',
};
/* read(name) gives a buffer or null; down() true: the server does not answer at all */
module.exports = (read, down = () => false) =>
  new Promise((done) => {
    const srv = http
      .createServer((q, r) => {
        if (down()) return q.socket.destroy();
        const name = new URL(q.url, 'http://x').pathname.replace(/^\/pid\//, '') || 'index.html',
          body = read(name);
        if (!body) {
          r.statusCode = 404;
          return r.end();
        }
        r.setHeader('content-type', TYPE[name.split('.').pop()] || 'text/plain');
        r.end(body);
      })
      .listen(0, () => done({ at: `http://localhost:${srv.address().port}/pid/`, close: () => srv.close() }));
  });
