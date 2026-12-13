/**
 * Captures the documentation screenshots: same screens, size and data in every language.
 * Uses the app's own Chromium and the browser demo mode, so no real data, database or
 * network is involved. From app/, with the packages already built:
 *
 *     npm run screenshots              # every screen
 *     npm run screenshots -- home data # only some
 *
 * Writes docs/images/<locale>/<screen>.png, always 1920x1080.
 */
const { app, BrowserWindow } = require('electron');
const { mkdirSync, mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { setTimeout: sleep } = require('node:timers/promises');

const root = path.resolve(__dirname, '..', '..');
const output = process.env.SCREENSHOT_DIR ?? path.join(root, 'docs', 'images');
const PORT = 1431, WIDTH = 1920, HEIGHT = 1080;
// The app's own zoom (Ctrl -): whole screens fit without scrolling.
const ZOOM = 0.9;
const LOCALES = { 'pt-BR': '', 'en-US': '&lang=en' };
const WAIT = 'const wait = ms => new Promise(done => setTimeout(done, ms));';
// [file name, route, script run before the capture], in the order of the app tabs
const SCREENS = [
  ['home', '#/f1/home', ''],
  ['analysis', '#/f1/analysis', `
    for (let i = 0; i < 6; i++) { document.querySelectorAll('.rds-sb-legend button')[i].click(); await wait(500); }
    document.activeElement?.blur();`],
  // Seasons first, then the analysis: ready-made analyses keep the seasons and start without changes to save.
  ['ranking', '#/f1/analysis', `
    document.querySelector('.rds-sb-quick-filter summary').click(); await wait(800);
    [...document.querySelectorAll('.rds-sb-filter-body label')].find(label => /2024/.test(label.textContent)).querySelector('input').click(); await wait(1500);
    document.querySelector('.rds-sb-quick-filter[open] summary')?.click(); await wait(300);
    document.querySelectorAll('.rds-sb-preset')[1].click(); await wait(500);
    document.querySelector('.rds-sb-dialog-actions .rds-sb-primary')?.click(); await wait(2000);
    document.querySelector('.rds-sb-presets summary').click(); document.activeElement?.blur();`],
  ['events', '#/f1/events', ''],
  ['data', '#/f1/data', ''],
];

// A throwaway profile: nothing of the real application is read or written.
const profile = mkdtempSync(path.join(tmpdir(), 'rds-screenshots-'));
app.setPath('userData', profile);
app.commandLine.appendSwitch('force-device-scale-factor', '1');
app.on('window-all-closed', () => {});

async function capture(locale, language, name, route, script) {
  const window = new BrowserWindow({
    show: false, frame: false, width: WIDTH, height: HEIGHT, useContentSize: true,
    webPreferences: { offscreen: true, sandbox: true, partition: `${locale}-${name}`, backgroundThrottling: false },
  });
  const contents = window.webContents;
  const url = `http://127.0.0.1:${PORT}/?demo${language}${route}`;
  // Preferences live in the page's storage: set them on a first load, then load again.
  await window.loadURL(url);
  await contents.executeJavaScript(`
    localStorage.setItem('racing-data-studio.locale', '${locale}');
    localStorage.setItem('racing-data-studio.tutorial.v1', JSON.stringify({ version: 2, status: 'skipped' }));`);
  await window.loadURL('about:blank');
  await window.loadURL(url);
  contents.setZoomFactor(ZOOM);
  // Transitions would be captured halfway.
  await contents.insertCSS('* { transition: none !important; animation: none !important; caret-color: transparent !important; } ::-webkit-scrollbar { display: none; }');
  await sleep(4500);
  await contents.executeJavaScript(`(async () => { ${WAIT} ${script} await wait(900); window.scrollTo(0, 0); })()`, true);
  await sleep(500);
  const image = await contents.capturePage();
  const size = image.getSize();
  if (size.width !== WIDTH || size.height !== HEIGHT) throw new Error(`${locale}/${name}: unexpected size ${size.width}x${size.height}`);
  const target = path.join(output, locale, `${name}.png`);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, image.toPNG());
  console.log(path.relative(root, target));
  window.destroy();
}

async function main() {
  await app.whenReady();
  const { createServer } = await import('vite');
  const server = await createServer({ root: path.join(root, 'app'), configFile: path.join(root, 'app', 'vite.config.ts'), server: { port: PORT } });
  await server.listen();
  try {
    const only = new Set(process.argv.slice(process.argv.indexOf(__filename) + 1).filter(value => SCREENS.some(([name]) => name === value)));
    for (const [locale, language] of Object.entries(LOCALES)) {
      for (const [name, route, script] of SCREENS) {
        if (!only.size || only.has(name)) await capture(locale, language, name, route, script);
      }
    }
  } finally {
    await server.close();
  }
}

main().then(() => 0, error => { console.error(error); return 1; }).then(code => {
  rmSync(profile, { recursive: true, force: true });
  app.exit(code);
});
