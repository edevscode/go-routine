/**
 * Converts assets/Screenshot 2026-03-11 223721.png into all required Expo icon sizes.
 *
 * Outputs:
 *   assets/icon.png          – 1024×1024  (full icon with background)
 *   assets/adaptive-icon.png – 1024×1024  (foreground, padded for Android safe zone)
 *   assets/splash-icon.png   – 1024×1024  (same as icon)
 *   assets/favicon.png       – 48×48
 */

const Jimp = require('jimp-compact');
const path = require('path');

const SRC   = path.join(__dirname, '..', 'assets', 'Screenshot 2026-03-11 223721.png');
const ASSETS = path.join(__dirname, '..', 'assets');

async function main() {
  console.log('Reading source image…');
  const src = await Jimp.read(SRC);

  // ── icon.png (1024×1024 center crop) ─────────────────────────────────────
  process.stdout.write('icon.png…  ');
  const icon = src.clone().cover(1024, 1024, Jimp.HORIZONTAL_ALIGN_CENTER | Jimp.VERTICAL_ALIGN_TOP);
  await icon.writeAsync(path.join(ASSETS, 'icon.png'));
  console.log('done');

  // ── adaptive-icon.png (photo centered at 80%, rest transparent) ──────────
  // Android crops adaptive icons — keeping the face in the safe zone (66% of 1024 = ~683px)
  process.stdout.write('adaptive-icon.png…  ');
  const FULL = 1024;
  const INNER = Math.round(FULL * 0.80);

  const fg = src.clone().cover(INNER, INNER, Jimp.HORIZONTAL_ALIGN_CENTER | Jimp.VERTICAL_ALIGN_TOP);

  const adaptive = new Jimp(FULL, FULL, 0x00000000); // transparent canvas
  const offset = Math.round((FULL - INNER) / 2);
  adaptive.composite(fg, offset, offset);
  await adaptive.writeAsync(path.join(ASSETS, 'adaptive-icon.png'));
  console.log('done');

  // ── splash-icon.png (same as icon) ───────────────────────────────────────
  process.stdout.write('splash-icon.png…  ');
  await icon.clone().writeAsync(path.join(ASSETS, 'splash-icon.png'));
  console.log('done');

  // ── favicon.png (48×48) ──────────────────────────────────────────────────
  process.stdout.write('favicon.png…  ');
  const favicon = src.clone().cover(48, 48, Jimp.HORIZONTAL_ALIGN_CENTER | Jimp.VERTICAL_ALIGN_TOP);
  await favicon.writeAsync(path.join(ASSETS, 'favicon.png'));
  console.log('done');

  console.log('\nAll icons written to assets/');
}

main().catch((err) => { console.error(err); process.exit(1); });
