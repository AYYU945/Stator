import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const copies = [
  {
    srcDir: path.join(rootDir, 'node_modules/@ffmpeg/core/dist/esm'),
    destDir: path.join(rootDir, 'public/wasm/core-st'),
    files: ['ffmpeg-core.js', 'ffmpeg-core.wasm'],
  },
  {
    srcDir: path.join(rootDir, 'node_modules/@ffmpeg/core-mt/dist/esm'),
    destDir: path.join(rootDir, 'public/wasm/core-mt'),
    files: ['ffmpeg-core.js', 'ffmpeg-core.wasm', 'ffmpeg-core.worker.js'],
  },
  {
    srcDir: path.join(rootDir, 'node_modules/@jsquash/avif/codec/enc'),
    destDir: path.join(rootDir, 'public/wasm/codecs'),
    files: ['avif_enc.wasm'],
  },
  {
    srcDir: path.join(rootDir, 'node_modules/@jsquash/oxipng/codec/pkg'),
    destDir: path.join(rootDir, 'public/wasm/codecs'),
    files: ['squoosh_oxipng_bg.wasm'],
  },
  {
    srcDir: path.join(rootDir, 'node_modules/libheif-js/libheif-wasm'),
    destDir: path.join(rootDir, 'public/wasm/codecs'),
    files: ['libheif.wasm'],
  },
];

// Single-file license & attribution notices shipped alongside dist/ static artifacts
// to satisfy GPL-2.0+, LGPL-3.0, MPL-2.0, and Apache-2.0 binary distribution notice requirements.
const noticeCopies = [
  {
    src: path.join(rootDir, 'THIRD_PARTY_NOTICES.md'),
    dest: path.join(rootDir, 'public/THIRD_PARTY_NOTICES.md'),
  },
  {
    src: path.join(rootDir, 'LICENSE'),
    dest: path.join(rootDir, 'public/LICENSE.txt'),
  },
  {
    src: path.join(rootDir, 'node_modules/libheif-js/libheif-wasm/LICENSE'),
    dest: path.join(rootDir, 'public/wasm/codecs/LIBHEIF_LICENSE.txt'),
  },
  {
    src: path.join(rootDir, 'node_modules/mediabunny/LICENSE'),
    dest: path.join(rootDir, 'public/wasm/codecs/MEDIABUNNY_LICENSE.txt'),
  },
  {
    src: path.join(rootDir, 'node_modules/@jsquash/avif/LICENSE'),
    dest: path.join(rootDir, 'public/wasm/codecs/JSQUASH_APACHE_2_LICENSE.txt'),
  },
];

const missingAssets = [];

for (const { srcDir, destDir, files } of copies) {
  if (!fs.existsSync(srcDir)) {
    missingAssets.push(`Source directory not found: ${srcDir}`);
    continue;
  }
  fs.mkdirSync(destDir, { recursive: true });
  for (const file of files) {
    const src = path.join(srcDir, file);
    const dest = path.join(destDir, file);
    if (!fs.existsSync(src)) {
      missingAssets.push(`Missing WASM asset: ${src}`);
      continue;
    }
    fs.copyFileSync(src, dest);
  }
}

for (const { src, dest } of noticeCopies) {
  if (!fs.existsSync(src)) {
    missingAssets.push(`Missing license notice: ${src}`);
    continue;
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

if (missingAssets.length > 0) {
  console.error('[copy-wasm] Fatal error — required WASM binaries or license notices are missing:');
  for (const entry of missingAssets) {
    console.error(`  - ${entry}`);
  }
  process.exit(1);
}

console.log(
  '[copy-wasm] FFmpeg ST/MT, lazy WASM image codecs, and third-party license notices synced to public/'
);
