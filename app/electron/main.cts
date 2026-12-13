import { app, BrowserWindow, dialog, ipcMain, Menu, protocol, session, shell, type IpcMainInvokeEvent } from 'electron';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { loadNative } from './native.cjs';
import { APP_ORIGIN, assetPath, CONTENT_SECURITY_POLICY, CORE_COMMANDS, EXTERNAL_URLS, GITHUB_URL, HOST_COMMANDS, MIME_TYPES, sameOrigin, zoomFactor } from './rules.cjs';

type Args = Record<string, unknown>;

/** Vite's server, only for unpackaged development runs. */
const devUrl = !app.isPackaged && process.argv.includes('--dev-server') ? 'http://127.0.0.1:1420' : null;
const origin = devUrl ?? APP_ORIGIN;
const dist = path.join(__dirname, '..', 'dist');

const native = loadNative();
let window: BrowserWindow | null = null;
let restoreMaximized: boolean | null = null;

function restart(): void {
  // app.exit() skips the normal shutdown, so write preferences out first.
  session.defaultSession.flushStorageData();
  app.releaseSingleInstanceLock();
  const image = process.env.APPIMAGE, mount = process.env.APPDIR;
  // app.relaunch() would start the executable of the mount that is about to disappear.
  if (image && mount && process.execPath.startsWith(mount)) {
    spawn(image, process.argv.slice(1), { detached: true, stdio: 'ignore' }).unref();
  } else {
    app.relaunch();
  }
  app.exit(0);
}

function directory(...names: Parameters<typeof app.getPath>[0][]): string {
  for (const name of names) {
    try {
      const candidate = app.getPath(name);
      if (statSync(candidate).isDirectory()) return candidate;
    } catch { /* try the next one */ }
  }
  return app.getPath('home');
}

/** The interface never supplies a path: every file is chosen in a native dialog. */
async function exportText(owner: BrowserWindow, args: Args): Promise<boolean> {
  const request = JSON.stringify(args);
  const target = JSON.parse(await native.exportTarget(request)) as { name: string; filter: string; extension: string };
  const { canceled, filePath } = await dialog.showSaveDialog(owner, {
    defaultPath: path.join(directory('downloads', 'home'), target.name),
    filters: [{ name: target.filter, extensions: [target.extension] }],
  });
  if (canceled || !filePath) return false;
  await native.exportWrite(request, path.extname(filePath) ? filePath : `${filePath}.${target.extension}`);
  return true;
}

async function backupDatabase(owner: BrowserWindow, args: Args): Promise<boolean> {
  const restore = args.restore === true;
  const folder = directory('documents', 'home');
  let selected: string | undefined;
  if (restore) {
    const result = await dialog.showOpenDialog(owner, {
      defaultPath: folder, properties: ['openFile'],
      filters: [{ name: 'Racing Data Studio', extensions: ['zip', 'sqlite'] }],
    });
    selected = result.canceled ? undefined : result.filePaths[0];
  } else {
    const result = await dialog.showSaveDialog(owner, {
      defaultPath: path.join(folder, native.backupFileName()),
      filters: [{ name: 'ZIP', extensions: ['zip'] }],
    });
    selected = result.canceled ? undefined : result.filePath;
  }
  if (!selected) return false;
  await native.backupDatabase(restore, selected);
  return true;
}

function toggleFullscreen(owner: BrowserWindow): void {
  if (owner.isFullScreen()) {
    owner.setFullScreen(false);
    if (restoreMaximized === true) owner.maximize();
    else if (restoreMaximized === false) owner.unmaximize();
    restoreMaximized = null;
  } else {
    restoreMaximized = owner.isMaximized();
    owner.setFullScreen(true);
  }
}

/** Returns the reply as JSON text, so large results are parsed only once, in the interface. */
async function run(owner: BrowserWindow, command: string, args: Args): Promise<string | undefined> {
  if (CORE_COMMANDS.has(command)) return native.call(command, JSON.stringify(args));
  if (!HOST_COMMANDS.has(command)) throw 'UNKNOWN_COMMAND';
  switch (command) {
    case 'set_application_zoom': {
      const factor = zoomFactor(args.factor);
      owner.webContents.setZoomFactor(factor);
      return JSON.stringify(factor);
    }
    case 'toggle_fullscreen': toggleFullscreen(owner); return undefined;
    case 'open_github': await shell.openExternal(GITHUB_URL); return undefined;
    case 'f1_export_text': return JSON.stringify(await exportText(owner, args));
    case 'f1_backup_database': return JSON.stringify(await backupDatabase(owner, args));
    case 'reset_application':
      await native.call(command, '{}');
      // Let the reply reach the interface before the process is replaced.
      setImmediate(restart);
      return undefined;
    case 'update_install': {
      const next = await native.installUpdate(JSON.stringify(args));
      setImmediate(next === 'relaunch' ? restart : () => app.exit(0));
      return undefined;
    }
    default: throw 'UNKNOWN_COMMAND';
  }
}

function trusted(event: IpcMainInvokeEvent): BrowserWindow {
  const frame = event.senderFrame;
  if (!window || event.sender !== window.webContents || !frame || frame !== window.webContents.mainFrame || !sameOrigin(frame.url, origin)) {
    throw 'WINDOW_DENIED';
  }
  return window;
}

ipcMain.handle('rds:invoke', async (event, command: unknown, args: unknown) => {
  try {
    const owner = trusted(event);
    if (typeof command !== 'string') throw 'UNKNOWN_COMMAND';
    return { ok: true, json: await run(owner, command, args && typeof args === 'object' ? args as Args : {}) };
  } catch (error) {
    return { ok: false, error: typeof error === 'string' ? error : error instanceof Error ? error.message : String(error) };
  }
});

function createWindow(upgraded: boolean): void {
  const icon = path.join(__dirname, '..', 'build', 'icon.png');
  window = new BrowserWindow({
    title: 'Racing Data Studio', width: 1024, height: 720, minWidth: 360, minHeight: 480,
    show: false, backgroundColor: '#0b0e13',
    ...(process.platform === 'linux' && existsSync(icon) ? { icon } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true, sandbox: true, nodeIntegration: false,
      // Chromium would download spelling dictionaries from the network.
      spellcheck: false,
      devTools: !app.isPackaged,
      additionalArguments: upgraded ? ['--rds-upgraded'] : [],
    },
  });
  const contents = window.webContents;
  contents.on('will-navigate', (event, url) => { if (!sameOrigin(url, origin)) event.preventDefault(); });
  contents.on('will-redirect', (event, url) => { if (!sameOrigin(url, origin)) event.preventDefault(); });
  contents.on('will-attach-webview', event => event.preventDefault());
  contents.setWindowOpenHandler(({ url }) => {
    if (EXTERNAL_URLS.has(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  // The application keeps its own zoom preference; drop the level Chromium remembers.
  contents.on('did-navigate', () => contents.setZoomFactor(1));
  window.once('ready-to-show', () => { window?.maximize(); window?.show(); });
  window.on('closed', () => { window = null; });
  void window.loadURL(devUrl ?? `${APP_ORIGIN}/index.html`);
}

async function serveInterface(request: Request): Promise<Response> {
  const file = assetPath(dist, request.url);
  if (!file) return new Response(null, { status: 404 });
  try {
    return new Response(new Uint8Array(await readFile(file)), {
      headers: {
        'Content-Type': MIME_TYPES[path.extname(file)] ?? 'application/octet-stream',
        'Content-Security-Policy': CONTENT_SECURITY_POLICY,
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}

function fail(error: unknown): never {
  dialog.showErrorBox('Racing Data Studio', error instanceof Error ? error.message : String(error));
  app.exit(1);
  throw error;
}

function start(): void {
  protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
  // No menu: its accelerators would reload, open developer tools and zoom behind the app's back.
  Menu.setApplicationMenu(null);

  // A pending reset has to run before Chromium touches its profile, which includes
  // the files of the single-instance lock.
  let startup: { profileDir: string; upgraded: boolean };
  try {
    startup = JSON.parse(native.start(process.execPath));
    mkdirSync(startup.profileDir, { recursive: true });
  } catch (error) { return fail(error); }
  app.setPath('userData', startup.profileDir);
  app.setPath('crashDumps', path.join(startup.profileDir, 'Crashpad'));

  if (!app.requestSingleInstanceLock()) { app.exit(0); return; }
  app.on('second-instance', () => {
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.on('window-all-closed', () => app.quit());

  void app.whenReady().then(() => {
    native.openDatabase();
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    session.defaultSession.setPermissionCheckHandler(() => false);
    protocol.handle('app', serveInterface);
    createWindow(startup.upgraded);
  }).catch(fail);
}

start();
