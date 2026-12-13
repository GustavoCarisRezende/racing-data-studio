# Demo mode (dev only)

Runs the frontend in a normal browser with a simulated, in-memory desktop backend and
synthetic (fictional) F1 data. Nothing touches disk or the network.

```sh
cd app && npm run dev
```

- `http://127.0.0.1:1420/?demo` – seasons 2024 and 2025 already imported (2025 has two
  snapshots, the newest active), default models present.
- `http://127.0.0.1:1420/?demo=empty` – first-run experience: no local seasons.
- Add `&lang=en` for English team, event and circuit names.

Any year from 1950 to the current year can be "synchronized" (takes ~4 s). State resets on reload.

Files: `demo-ipc.ts` (command handlers, `installDemoIpc` / `createDemoBackend`),
`demo-data.ts` (deterministic season generator). Test:
`node --experimental-strip-types --test tests/demo-ipc.test.mjs`.
