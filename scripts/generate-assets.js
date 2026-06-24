// Generates minimal solid-color PNG assets for Expo development
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

function crc32(buf) {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c;
  }
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) crc = table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeB = Buffer.from(type, 'ascii');
  const lenB = Buffer.alloc(4);
  lenB.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeB, data]);
  const crcB = Buffer.alloc(4);
  crcB.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenB, typeB, data, crcB]);
}

function makePNG(w, h, r, g, b, bgR, bgG, bgB) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(w, 0);
  ihdrData.writeUInt32BE(h, 4);
  ihdrData[8] = 8; // bit depth
  ihdrData[9] = 2; // RGB color type

  const rows = [];
  for (let y = 0; y < h; y++) {
    const row = Buffer.alloc(1 + w * 3);
    row[0] = 0; // filter: none
    for (let x = 0; x < w; x++) {
      // Draw a centered circle for the icon shape
      const cx = w / 2, cy = h / 2, radius = Math.min(w, h) * 0.38;
      const dx = x - cx, dy = y - cy;
      const inCircle = dx * dx + dy * dy <= radius * radius;
      row[1 + x * 3 + 0] = inCircle ? r : bgR;
      row[1 + x * 3 + 1] = inCircle ? g : bgG;
      row[1 + x * 3 + 2] = inCircle ? b : bgB;
    }
    rows.push(row);
  }

  const rawData = Buffer.concat(rows);
  const compressed = zlib.deflateSync(rawData, { level: 9 });

  return Buffer.concat([
    sig,
    chunk('IHDR', ihdrData),
    chunk('IDAT', compressed),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const assetsDir = path.join(__dirname, '..', 'assets');
fs.mkdirSync(assetsDir, { recursive: true });

// Primary purple: #6C63FF on white background #F8F9FF
const [pr, pg, pb] = [108, 99, 255];
const [bgr, bgg, bgb] = [248, 249, 255];

fs.writeFileSync(path.join(assetsDir, 'icon.png'), makePNG(1024, 1024, pr, pg, pb, bgr, bgg, bgb));
fs.writeFileSync(path.join(assetsDir, 'adaptive-icon.png'), makePNG(1024, 1024, pr, pg, pb, bgr, bgg, bgb));
fs.writeFileSync(path.join(assetsDir, 'splash-icon.png'), makePNG(200, 200, pr, pg, pb, bgr, bgg, bgb));
fs.writeFileSync(path.join(assetsDir, 'favicon.png'), makePNG(48, 48, pr, pg, pb, bgr, bgg, bgb));

console.log('Assets generated successfully in ./assets/');
