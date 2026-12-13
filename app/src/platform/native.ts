/**
 * The only door from the interface to the desktop process. The Electron preload
 * (app/electron/preload.cts) provides `window.rds`; demo mode and tests install their own.
 * Commands reject with a plain string code, never an Error object.
 */
export type NativeBridge = {
  invoke(command: string, args?: Record<string, unknown>): Promise<unknown>;
  /** First run after replacing a WebView build: its browser preferences do not carry over. */
  upgraded?: boolean;
};

declare global {
  interface Window { rds?: NativeBridge }
}

const bridge = (): NativeBridge | undefined => (typeof window === 'undefined' ? undefined : window.rds);

export const isDesktop = (): boolean => bridge() !== undefined;
export const isUpgradedInstall = (): boolean => bridge()?.upgraded === true;

export function invoke<T = unknown>(command: string, args?: Record<string, unknown>): Promise<T> {
  const native = bridge();
  if (!native) return Promise.reject('DESKTOP_ONLY');
  return native.invoke(command, args) as Promise<T>;
}
