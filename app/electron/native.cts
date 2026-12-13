/** Types of the Rust addon built from app/native/node. Payloads cross as JSON text. */
import path from 'node:path';

export type Native = {
  start(executable: string): string;
  openDatabase(): void;
  call(command: string, args: string): Promise<string>;
  installUpdate(args: string): Promise<'relaunch' | 'quit'>;
  exportTarget(args: string): Promise<string>;
  exportWrite(args: string, path: string): Promise<void>;
  backupFileName(): string;
  backupDatabase(restore: boolean, path: string): Promise<void>;
};

export const loadNative = (): Native => require(path.join(__dirname, 'rds_node.node')) as Native;
