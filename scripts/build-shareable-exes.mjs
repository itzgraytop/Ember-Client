import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const buildConfigFile = path.join(rootDir, 'dist-main', 'build-config.json');
const shareableDir = path.join(rootDir, 'release', 'shareable');

function resolvePublicBackendUrlToBake() {
  const fromEnv = (process.env.EMBER_BACKEND_URL || '').trim();
  if (fromEnv) return fromEnv;
  try {
    const appData = process.env.APPDATA || '';
    const settingsPath = path.join(appData, 'Ember Client', 'ember-data', 'settings.json');
    if (fs.existsSync(settingsPath)) {
      const parsed = JSON.parse(fs.readFileSync(settingsPath, 'utf-8'));
      const url = (parsed.capeBackendUrl || '').trim();
      if (url.startsWith('https://') || (url.startsWith('http://') && !/^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(url))) {
        return url;
      }
    }
  } catch {
    // ignore
  }
  return '';
}

function run(cmd, args) {
  execFileSync(cmd, args, {
    cwd: rootDir,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
}

function getWindowsDesktopDir() {
  return execFileSync(
    'powershell.exe',
    ['-NoProfile', '-Command', "[Environment]::GetFolderPath('Desktop')"],
    { encoding: 'utf-8' }
  ).trim();
}

async function main() {
  console.log('=== Step 1: Compiling Ember Client main & renderer ===');
  run('npm.cmd', ['run', 'build']);

  const bakedBackendUrl = resolvePublicBackendUrlToBake();
  if (bakedBackendUrl) {
    console.log(`Baking public auto-sync Store/Cape URL into Ember Client.exe: ${bakedBackendUrl}`);
    fs.writeFileSync(
      buildConfigFile,
      JSON.stringify({ defaultBackendUrl: bakedBackendUrl }, null, 2),
      'utf-8'
    );
  } else if (fs.existsSync(buildConfigFile)) {
    fs.unlinkSync(buildConfigFile);
  }

  try {
    console.log('\n=== Step 2: Building single standalone shareable Ember Client.exe ===');
    run('npx.cmd', ['electron-builder', '--win', 'portable', '--x64', '--config', 'electron-builder-client.yml']);
  } finally {
    if (fs.existsSync(buildConfigFile)) fs.unlinkSync(buildConfigFile);
  }

  const builtClientExe = path.join(rootDir, 'release', 'portable-client', 'Ember Client.exe');
  if (!fs.existsSync(builtClientExe)) {
    throw new Error('Expected portable Ember Client.exe was not generated.');
  }

  fs.mkdirSync(shareableDir, { recursive: true });
  const shareClient = path.join(shareableDir, 'Ember Client.exe');
  fs.copyFileSync(builtClientExe, shareClient);

  // Clean up old separate Studio executable if present
  const oldShareStudio = path.join(shareableDir, 'Ember Client Studio.exe');
  if (fs.existsSync(oldShareStudio)) fs.unlinkSync(oldShareStudio);

  // Place standalone Ember Client.exe directly on Desktop & remove old Studio exe / shortcuts
  const desktopDir = getWindowsDesktopDir();
  for (const oldFile of [
    'Ember Client.lnk',
    'Ember Client Studio (Owner).lnk',
    'Ember Client Studio.exe',
  ]) {
    const p = path.join(desktopDir, oldFile);
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }

  const desktopClient = path.join(desktopDir, 'Ember Client.exe');
  fs.copyFileSync(builtClientExe, desktopClient);

  // Refresh Explorer icon cache
  try {
    execFileSync('ie4uinit.exe', ['-show'], { stdio: 'ignore' });
  } catch {
    // non-fatal
  }

  console.log('\n=== SUCCESS! Unified standalone Ember Client.exe ready ===');
  console.log(`  Desktop:   ${desktopClient} (${(fs.statSync(desktopClient).size / (1024 * 1024)).toFixed(1)} MB)`);
  console.log(`  Shareable: ${shareClient}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
