/** Decisions of the desktop shell that do not need Electron, so they can be tested directly. */
import path from 'node:path';

/** Commands answered by the Rust core. None of them takes a file path. */
export const CORE_COMMANDS: ReadonlySet<string> = new Set([
  'reset_status', 'update_status', 'update_check', 'update_download',
  'f1_sync', 'f1_sync_status', 'f1_local_seasons', 'f1_analysis_snapshots', 'f1_analysis_catalog', 'f1_analysis_pinned',
  'f1_analyses_list', 'f1_analysis_load', 'f1_analysis_save', 'f1_analysis_delete',
  'f1_models_list', 'f1_model_load', 'f1_model_save', 'f1_model_delete',
  'f1_models_v3_list', 'f1_model_v3_load', 'f1_model_v3_save', 'f1_model_v3_delete', 'f1_models_restore_defaults',
  'f1_season_details', 'f1_remote_seasons', 'f1_snapshots', 'f1_restore_snapshot', 'f1_copy_snapshot_events',
  'f1_snapshot_rename', 'f1_snapshot_activate', 'f1_snapshot_delete', 'f1_snapshot_dependents',
]);

/** Commands that need a window, a native chooser or a restart. */
export const HOST_COMMANDS: ReadonlySet<string> = new Set([
  'set_application_zoom', 'toggle_fullscreen', 'open_github',
  'f1_export_text', 'f1_backup_database', 'reset_application', 'update_install',
]);

export const APP_ORIGIN = 'app://rds';
export const GITHUB_URL = 'https://github.com/GustavoCarisRezende/racing-data-studio';
/** The only pages the app opens in the system browser. */
export const EXTERNAL_URLS: ReadonlySet<string> = new Set([GITHUB_URL, 'https://github.com/jolpica/jolpica-f1/blob/main/TERMS.md']);

export const CONTENT_SECURITY_POLICY = "default-src 'self'; style-src 'self'; img-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

export const MIME_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2',
};

export function zoomFactor(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0.7 || value > 2) throw 'INVALID_ZOOM';
  return Math.round(value * 100) / 100;
}

/** Maps an `app://rds/…` request to a file of the built interface, never outside of it. */
export function assetPath(root: string, requestUrl: string): string | null {
  let url: URL, pathname: string;
  try { url = new URL(requestUrl); pathname = decodeURIComponent(url.pathname); } catch { return null; }
  if (url.protocol !== 'app:' || url.host !== 'rds' || pathname.includes('\0')) return null;
  const file = path.join(root, pathname === '/' ? 'index.html' : pathname);
  const relative = path.relative(root, file);
  return relative && !relative.startsWith('..') && !path.isAbsolute(relative) ? file : null;
}

export function sameOrigin(url: string, origin: string): boolean {
  try {
    const target = new URL(url), expected = new URL(origin);
    return target.protocol === expected.protocol && target.host === expected.host;
  } catch { return false; }
}
