import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

// Compiled by `npm run build`.
const rules = createRequire(import.meta.url)('../dist-electron/rules.cjs');
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('the shell allows exactly the commands the core answers, none twice', () => {
  const core = [...read('native/core/src/api.rs').matchAll(/^ {12}"(\w+)" =>/gm)].map(match => match[1]);
  // The reset is answered by the core, but the host has to restart the process afterwards.
  assert.deepEqual([...rules.CORE_COMMANDS, 'reset_application'].sort(), core.sort());
  assert.ok([...rules.CORE_COMMANDS].every(command => !rules.HOST_COMMANDS.has(command)));
});

test('every command the interface invokes is allowed', () => {
  const sources = readdirSync(new URL('../src/', import.meta.url), { recursive: true })
    .filter(file => /\.tsx?$/.test(file) && !file.startsWith('dev'));
  const invoked = new Set(sources.flatMap(file => [...read(`src/${file}`).matchAll(/invoke(?:<[^()]*>)?\(\s*'([a-z0-9_]+)'/g)].map(match => match[1])));
  assert.ok(invoked.size > 20);
  for (const command of invoked) assert.ok(rules.CORE_COMMANDS.has(command) || rules.HOST_COMMANDS.has(command), command);
});

test('the interface protocol never serves a file outside the build', () => {
  const root = path.resolve('/app/dist');
  assert.equal(rules.assetPath(root, 'app://rds/'), path.join(root, 'index.html'));
  assert.equal(rules.assetPath(root, 'app://rds/assets/a.js?x=1#y'), path.join(root, 'assets', 'a.js'));
  for (const url of ['app://rds/..%2f..%2fetc/passwd', 'app://rds/%2e%2e%2fsecret', 'app://rds/%00', 'app://rds/%E0%A4%A', 'app://other/index.html', 'file:///etc/passwd', 'nonsense']) {
    const file = rules.assetPath(root, url);
    assert.ok(file === null || file.startsWith(root + path.sep), url);
  }
  assert.equal(rules.assetPath(root, 'app://rds/..%2f..%2fetc/passwd'), null);
});

test('navigation stays on the application origin and only known pages open outside', () => {
  assert.equal(rules.sameOrigin('app://rds/index.html#/f1', rules.APP_ORIGIN), true);
  for (const url of ['https://example.com', 'app://evil/index.html', 'file:///tmp/a.html', '']) assert.equal(rules.sameOrigin(url, rules.APP_ORIGIN), false);
  assert.ok([...rules.EXTERNAL_URLS].every(url => url.startsWith('https://github.com/')));
  assert.ok(read('src/categories/f1/data-view.tsx').includes('https://github.com/jolpica/jolpica-f1/blob/main/TERMS.md'));
  assert.ok(rules.EXTERNAL_URLS.has('https://github.com/jolpica/jolpica-f1/blob/main/TERMS.md'));
});

test('the window keeps the interface sandboxed and the policy strict', () => {
  const main = read('electron/main.cts');
  for (const setting of ['contextIsolation: true', 'sandbox: true', 'nodeIntegration: false', 'Menu.setApplicationMenu(null)']) assert.ok(main.includes(setting), setting);
  assert.ok(!/unsafe-inline|unsafe-eval|https?:|\*/.test(rules.CONTENT_SECURITY_POLICY));
});

test('a reset runs before the profile is chosen and before the single-instance lock', () => {
  const main = read('electron/main.cts');
  const order = ['native.start(process.execPath)', "app.setPath('userData'", 'app.requestSingleInstanceLock()'].map(step => main.indexOf(step));
  assert.ok(order.every(index => index >= 0));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
});
