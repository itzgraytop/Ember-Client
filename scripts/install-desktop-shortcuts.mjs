import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rcedit } from 'rcedit';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'release', 'win-unpacked');
const clientExe = path.join(outDir, 'Ember Client.exe');
const studioExe = path.join(outDir, 'Ember Client Studio.exe');
const iconPath = path.join(rootDir, 'assets', 'branding', 'icon.ico');

if (!fs.existsSync(clientExe)) {
  console.error(`Packaged executable not found at: ${clientExe}`);
  console.error('Run "npm.cmd run package:dir" first.');
  process.exit(1);
}

async function main() {
  // 1. Embed the exact Ember Client crimson EC icon & metadata into Ember Client.exe
  console.log('Embedding Ember Client logo icon into Ember Client.exe...');
  await rcedit(clientExe, {
    icon: iconPath,
    'version-string': {
      ProductName: 'Ember Client',
      FileDescription: 'Ember Client — Minecraft Java Launcher & Cosmetics Store',
      CompanyName: 'Ember Client',
      OriginalFilename: 'Ember Client.exe',
      InternalName: 'Ember Client',
    },
  });

  // 2. Create standalone Ember Client Studio.exe right beside Ember Client.exe and embed its icon & metadata
  console.log('Creating standalone Ember Client Studio.exe with Ember Client logo icon...');
  fs.copyFileSync(clientExe, studioExe);
  await rcedit(studioExe, {
    icon: iconPath,
    'version-string': {
      ProductName: 'Ember Client Studio',
      FileDescription: 'Ember Client Studio — Owner Console for Capes & Cosmetics',
      CompanyName: 'Ember Client',
      OriginalFilename: 'Ember Client Studio.exe',
      InternalName: 'Ember Client Studio',
    },
  });

  // 3. Create / refresh both Windows Desktop shortcuts pointing to each dedicated .exe
  const psScript = `
$desktop = [Environment]::GetFolderPath('Desktop')
$shell = New-Object -ComObject WScript.Shell

$clientLink = Join-Path $desktop "Ember Client.lnk"
$s1 = $shell.CreateShortcut($clientLink)
$s1.TargetPath = "${clientExe.replace(/"/g, '`"')}"
$s1.Arguments = ""
$s1.WorkingDirectory = "${outDir.replace(/"/g, '`"')}"
$s1.IconLocation = "${clientExe.replace(/"/g, '`"')},0"
$s1.Description = "Ember Client — Minecraft Java Launcher & Cosmetics Store"
$s1.Save()

$studioLink = Join-Path $desktop "Ember Client Studio (Owner).lnk"
$s2 = $shell.CreateShortcut($studioLink)
$s2.TargetPath = "${studioExe.replace(/"/g, '`"')}"
$s2.Arguments = ""
$s2.WorkingDirectory = "${outDir.replace(/"/g, '`"')}"
$s2.IconLocation = "${studioExe.replace(/"/g, '`"')},0"
$s2.Description = "Ember Client Studio — Owner Console for Capes & Cosmetics"
$s2.Save()

# Refresh Explorer icon cache so new embedded .exe icons show immediately
Start-Process "ie4uinit.exe" -ArgumentList "-show" -NoNewWindow -ErrorAction SilentlyContinue

Write-Output "Packaged executables:"
Write-Output "  - ${clientExe}"
Write-Output "  - ${studioExe}"
Write-Output "Desktop shortcuts:"
Write-Output "  - $clientLink"
Write-Output "  - $studioLink"
`;

  const output = execFileSync(
    'powershell.exe',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
    { encoding: 'utf-8' }
  );
  console.log(output.trim());
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
