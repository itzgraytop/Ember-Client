import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const brandingDir = path.join(rootDir, 'assets', 'branding');
const canonicalPngPath = path.join(brandingDir, 'Ember Client new logo.png');

if (!fs.existsSync(canonicalPngPath)) {
  console.error(`Missing Ember Client logo source artwork at ${canonicalPngPath}.`);
  process.exit(1);
}

/**
 * Builds a standards-compliant multi-resolution Windows .ico file
 * embedding PNG payloads (supported natively on Windows Vista+ / Electron / Explorer).
 */
function buildIco(pngBuffersWithSizes) {
  const count = pngBuffersWithSizes.length;
  const headerSize = 6;
  const dirEntrySize = 16;
  let offset = headerSize + count * dirEntrySize;

  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0); // Reserved
  header.writeUInt16LE(1, 2); // Type: 1 = ICO
  header.writeUInt16LE(count, 4);

  const entries = [];
  const payloads = [];

  for (const { size, buffer } of pngBuffersWithSizes) {
    const entry = Buffer.alloc(dirEntrySize);
    entry.writeUInt8(size >= 256 ? 0 : size, 0); // Width (0 means 256)
    entry.writeUInt8(size >= 256 ? 0 : size, 1); // Height (0 means 256)
    entry.writeUInt8(0, 2); // Color palette count
    entry.writeUInt8(0, 3); // Reserved
    entry.writeUInt16LE(1, 4); // Color planes
    entry.writeUInt16LE(32, 6); // Bits per pixel
    entry.writeUInt32LE(buffer.length, 8); // Image size in bytes
    entry.writeUInt32LE(offset, 12); // Offset to image data
    entries.push(entry);
    payloads.push(buffer);
    offset += buffer.length;
  }

  return Buffer.concat([header, ...entries, ...payloads]);
}

async function main() {
  fs.mkdirSync(brandingDir, { recursive: true });

  // Trim any transparent outer margin once so the emblem fills icons cleanly
  const trimmedBuffer = await sharp(canonicalPngPath).ensureAlpha().trim().png().toBuffer();

  const sizes = [16, 24, 32, 48, 64, 128, 256, 512];
  const icoSizes = new Set([16, 24, 32, 48, 64, 128, 256]);
  const icoImages = [];

  for (const size of sizes) {
    const pad = Math.max(0, Math.round(size * 0.03));
    const inner = Math.max(1, size - pad * 2);

    const fitted = await sharp(trimmedBuffer)
      .resize(inner, inner, {
        fit: 'contain',
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .png()
      .toBuffer();

    const buffer =
      pad > 0
        ? await sharp({
            create: {
              width: size,
              height: size,
              channels: 4,
              background: { r: 0, g: 0, b: 0, alpha: 0 },
            },
          })
            .composite([{ input: fitted, gravity: 'center' }])
            .png({ compressionLevel: 9 })
            .toBuffer()
        : fitted;

    const outPath = path.join(brandingDir, `icon-${size}.png`);
    fs.writeFileSync(outPath, buffer);

    if (size === 512) {
      fs.writeFileSync(path.join(brandingDir, 'icon.png'), buffer);
    }

    if (icoSizes.has(size)) {
      icoImages.push({ size, buffer });
    }
  }

  const icoBuffer = buildIco(icoImages);
  fs.writeFileSync(path.join(brandingDir, 'icon.ico'), icoBuffer);

  console.log('Generated Ember Client PNG icons (16..512, icon.png) and Windows icon.ico from new logo.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
