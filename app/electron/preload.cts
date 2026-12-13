/** The interface's only door out of its sandbox. The main process decides what is allowed. */
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('rds', {
  upgraded: process.argv.includes('--rds-upgraded'),
  async invoke(command: string, args?: Record<string, unknown>) {
    const reply = await ipcRenderer.invoke('rds:invoke', command, args);
    // Plain strings cross the context bridge unchanged; Error objects would not.
    if (!reply.ok) throw reply.error;
    return reply.json === undefined ? null : JSON.parse(reply.json);
  },
});
