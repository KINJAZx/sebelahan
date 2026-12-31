// Membangun paket Ekstensi Sebelahan MV3 (kompatibel Chrome, Edge, Brave, dan Safari):
// 1. dist/sebelahan-extension/        -> siap Load Unpacked & uji E2E lokal + live sebelahan.com
// 2. web/download/sebelahan-extension.zip -> paket produksi siap unduh & siap unggah ke Chrome Web Store / konversi Safari
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'extension');
const OUT = path.join(ROOT, 'dist', 'sebelahan-extension');
const STORE_TMP = path.join(ROOT, 'dist', 'sebelahan-extension-store');
const ZIP_OUT = path.join(ROOT, 'web', 'download', 'sebelahan-extension.zip');

async function generateIcons(destDir) {
  mkdirSync(destDir, { recursive: true });
  const svgPath = path.join(ROOT, 'web', 'assets', 'ikon.svg');
  // Render SVG tajam ke PNG 16, 32, 48, 128, 256 memakai Chrome headless (sudah tersedia via puppeteer-core) atau sips fallback.
  const sizes = [16, 32, 48, 128, 256];
  const chromePaths = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
  ];
  const chrome = chromePaths.find((p) => existsSync(p));
  if (chrome) {
    const { default: puppeteer } = await import('puppeteer-core');
    const svg = readFileSync(svgPath, 'utf8');
    const br = await puppeteer.launch({ executablePath: chrome, headless: 'new', args: ['--no-sandbox'] });
    try {
      const page = await br.newPage();
      for (const s of sizes) {
        await page.setViewport({ width: s, height: s, deviceScaleFactor: 1 });
        await page.setContent(`<!doctype html><html><body style="margin:0;background:transparent;width:${s}px;height:${s}px;display:grid;place-items:center">${svg.replace('<svg ', `<svg width="${s}" height="${s}" `)}</body></html>`);
        await page.screenshot({ path: path.join(destDir, `icon-${s}.png`), omitBackground: true });
      }
    } finally {
      await br.close();
    }
    return;
  }
  // Fallback macOS sips bila Chrome tidak ada di mesin build
  const basePng = path.join(destDir, 'icon-256.png');
  execFileSync('qlmanage', ['-t', '-s', '256', '-o', destDir, svgPath], { stdio: 'ignore' });
  const qlOut = path.join(destDir, 'ikon.svg.png');
  if (existsSync(qlOut)) copyFileSync(qlOut, basePng);
  for (const s of sizes) {
    if (s === 256) continue;
    execFileSync('sips', ['-z', String(s), String(s), basePng, '--out', path.join(destDir, `icon-${s}.png`)], { stdio: 'ignore' });
  }
  rmSync(qlOut, { force: true });
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

// Bundel skrip JS sebagai IIFE mandiri agar berjalan seragam di Chrome, Edge, dan Safari MV3
const entries = [
  ['background.js', 'background.js'],
  ['content/sebelahan-site.js', 'content/sebelahan-site.js'],
  ['content/provider-main.js', 'content/provider-main.js'],
  ['bridge/netflix-main.js', 'bridge/netflix-main.js'],
  ['sidebar/sidebar.js', 'sidebar/sidebar.js'],
  ['popup/popup.js', 'popup/popup.js'],
];

for (const [from, to] of entries) {
  await esbuild.build({
    entryPoints: [path.join(SRC, from)],
    outfile: path.join(OUT, to),
    bundle: true,
    format: 'iife',
    target: 'es2022',
    minify: true,
    legalComments: 'none',
  });
}

// Bundel CSS sidebar (menggabungkan shared/panel/panel.css ke dalam 1 berkas)
await esbuild.build({
  entryPoints: [path.join(SRC, 'sidebar/sidebar.css')],
  outfile: path.join(OUT, 'sidebar/sidebar.css'),
  bundle: true,
  minify: true,
});

// Salin berkas statis HTML, CSS content script, dan manifest
for (const rel of ['manifest.json', 'content/sidebar-dock.css', 'sidebar/sidebar.html', 'popup/popup.html']) {
  const dest = path.join(OUT, rel);
  mkdirSync(path.dirname(dest), { recursive: true });
  copyFileSync(path.join(SRC, rel), dest);
}

// Generate ikon PNG dari web/assets/ikon.svg (cache di extension/icons/ agar tidak perlu Chrome saat build di CI)
const iconSrc = path.join(SRC, 'icons');
if (!existsSync(path.join(iconSrc, 'icon-128.png'))) {
  await generateIcons(iconSrc);
}
cpSync(iconSrc, path.join(OUT, 'icons'), { recursive: true });

// Salin logo SVG resmi semua layanan streaming untuk popup ekstensi
mkdirSync(path.join(OUT, 'logos'), { recursive: true });
for (const id of ['youtube', 'netflix', 'disney', 'hotstar', 'hbomax', 'prime', 'vidio', 'viu']) {
  copyFileSync(path.join(ROOT, 'shared', 'logo', `${id}.svg`), path.join(OUT, 'logos', `${id}.svg`));
}

// Buat paket produksi (tanpa localhost/127.0.0.1) untuk Chrome Web Store, Safari, & unduhan di situs
rmSync(STORE_TMP, { recursive: true, force: true });
cpSync(OUT, STORE_TMP, { recursive: true });
const manifest = JSON.parse(readFileSync(path.join(STORE_TMP, 'manifest.json'), 'utf8'));
const noLocal = (arr) => arr.filter((u) => !u.startsWith('http://localhost') && !u.startsWith('http://127.0.0.1'));
manifest.host_permissions = noLocal(manifest.host_permissions);
for (const cs of manifest.content_scripts) cs.matches = noLocal(cs.matches);
writeFileSync(path.join(STORE_TMP, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

mkdirSync(path.dirname(ZIP_OUT), { recursive: true });
rmSync(ZIP_OUT, { force: true });
execFileSync('zip', ['-rq', ZIP_OUT, '.'], { cwd: STORE_TMP });

console.log('Ekstensi siap:', OUT);
console.log('Paket produksi (.zip):', ZIP_OUT);
