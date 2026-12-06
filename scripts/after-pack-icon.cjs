const path = require('node:path');
const fs = require('node:fs');
const { rcedit } = require('rcedit');

/**
 * Runs inside electron-builder's afterPack hook BEFORE NSIS wraps the directory
 * into a single-file portable .exe, embedding our Ember Client crimson EC icon
 * into the inner Electron executable without requiring winCodeSign.
 */
exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const appOutDir = context.appOutDir;
  const productName = context.packager.appInfo.productName;
  const exePath = path.join(appOutDir, `${productName}.exe`);
  const iconPath = path.resolve(context.packager.projectDir, 'assets/branding/icon.ico');

  if (!fs.existsSync(exePath) || !fs.existsSync(iconPath)) return;

  console.log(`[afterPack] Embedding Ember Client icon into ${path.basename(exePath)}...`);
  await rcedit(exePath, {
    icon: iconPath,
    'version-string': {
      ProductName: productName,
      FileDescription:
        productName.includes('Studio')
          ? 'Ember Client Studio — Owner Console for Capes & Cosmetics'
          : 'Ember Client — Minecraft Java Launcher & Cosmetics Store',
      CompanyName: 'Ember Client',
      OriginalFilename: `${productName}.exe`,
      InternalName: productName,
    },
  });
};
