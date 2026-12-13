# Sources for packaging components

Racing Data Studio uses Electron and electron-builder to package the desktop application.
The platform archives include the dependency notices and inventories generated for each
target. The links below identify the components supplied outside the application's Cargo and
npm runtime dependency graphs.

## Electron and Chromium

- The version is recorded in `ELECTRON-VERSION.txt`. Electron's license is
  `LICENSE.electron.txt` and the notices of Chromium and its components are
  `LICENSES.chromium.html`. [Electron sources](https://github.com/electron/electron)
  · [Chromium sources](https://chromium.googlesource.com/chromium/src)
- FFmpeg ships as a separate library, built by Electron with Chromium's configuration.
  [Electron build configuration](https://github.com/electron/electron/tree/main/build)

## Linux AppImage

- `appimage-files.json` lists every file in the image.
- The AppImage runtime reports its upstream commit in `APPIMAGE-RUNTIME.txt`.
  [AppImage type-2 runtime](https://github.com/AppImage/type2-runtime)
- The launcher and the few libraries under `usr/lib` (libappindicator, libgconf,
  libindicator, libnotify, libXss, libXtst) come from electron-builder's AppImage tools.
  [electron-builder binaries](https://github.com/electron-userland/electron-builder-binaries)

## Windows NSIS

- The bootstrap executable and plug-ins come from the NSIS distribution used by
  electron-builder. [electron-builder binaries](https://github.com/electron-userland/electron-builder-binaries)
  · [NSIS license and compression-module terms](https://nsis.sourceforge.io/License)
