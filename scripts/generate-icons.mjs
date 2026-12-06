import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const brandingDir = path.join(rootDir, 'assets', 'branding');
const sourcePng = path.join(brandingDir, 'Ember Client crimson EC logo.png');
const sourceJpg = path.join(brandingDir, 'logo-source.jpg');

const inputPath = fs.existsSync(sourcePng) ? sourcePng : sourceJpg;
if (!fs.existsSync(inputPath)) {
  console.error('Missing Ember Client logo source artwork in assets/branding/.');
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

  // Ensure canonical PNG version exists without altering the design
  const canonicalPngPath = path.join(brandingDir, 'Ember Client crimson EC logo.png');
  if (inputPath !== canonicalPngPath) {
    await sharp(inputPath).png({ compressionLevel: 9 }).toFile(canonicalPngPath);
  }

  const sizes = [16, 24, 32, 48, 64, 128, 256, 512];
  const icoSizes = new Set([16, 24, 32, 48, 64, 128, 256]);
  const icoImages = [];

  for (const size of sizes) {
    const buffer = await sharp(canonicalPngPath)
      .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 1 } })
      .png({ compressionLevel: 9 })
      .toBuffer();

    const outPath = path.join(brandingDir, `icon-${size}.png`);
    fs.writeFileSync(outPath, buffer);

    if (icoSizes.has(size)) {
      icoImages.push({ size, buffer });
    }
  }

  const icoBuffer = buildIco(icoImages);
  fs.writeFileSync(path.join(brandingDir, 'icon.ico'), icoBuffer);

  console.log('Generated Ember Client PNG icons (16..512) and Windows icon.ico from source artwork.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
