#!/usr/bin/env node
// Builds the Rust addon and places it next to the compiled shell.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, renameSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const app = new URL('../', import.meta.url);
const debug = process.argv.includes('--debug');
const library = process.platform === 'win32' ? 'rds_node.dll' : 'librds_node.so';

execFileSync('cargo', ['build', '--manifest-path', fileURLToPath(new URL('native/Cargo.toml', app)), '--locked', '-p', 'rds-node', ...(debug ? [] : ['--release'])], { stdio: 'inherit' });

const target = process.env.CARGO_TARGET_DIR
  ? new URL(`file://${process.env.CARGO_TARGET_DIR}/`)
  : new URL('native/target/', app);
const output = new URL('dist-electron/', app);
mkdirSync(output, { recursive: true });
// Rename over the old file: overwriting it in place would crash a running app.
copyFileSync(new URL(`${debug ? 'debug' : 'release'}/${library}`, target), new URL('rds_node.node.tmp', output));
renameSync(new URL('rds_node.node.tmp', output), new URL('rds_node.node', output));
