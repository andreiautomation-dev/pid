/* Draws the PNG icons from icon.svg: npm i @resvg/resvg-js, node pwa/icons.js, then python3 build.py.
   Not with a browser: it adds noise to a gradient and the files get several times bigger.
   The phone cuts maskable-512 to a shape of its own, so there the picture is smaller and the colour goes to the edges */
const { Resvg } = require('@resvg/resvg-js'),
  fs = require('fs'),
  path = require('path');
const svg = fs.readFileSync(path.join(__dirname, 'icon.svg'), 'utf8');
const full = (k) =>
  svg.replace(' rx="112"', '').replace('id="art"', `id="art" transform="translate(256 256) scale(${k}) translate(-261 -259)"`);
for (const [file, size, image] of [
  ['icon-192.png', 192, svg],
  ['icon-512.png', 512, svg],
  ['maskable-512.png', 512, full(0.8)],
  ['apple-180.png', 180, full(0.92)],
]) {
  const png = new Resvg(image, { fitTo: { mode: 'width', value: size } }).render().asPng();
  fs.writeFileSync(path.join(__dirname, file), png);
}
