#!/usr/bin/env python3
"""Capture the documentation screenshots: same screens, size and data in every language.

Uses WebKitGTK (the engine of the Linux app) and the browser demo mode, so no real data,
database or network is involved. Run from the repository root, with packages already built:

    GDK_BACKEND=x11 python3 -B scripts/screenshots.py

Writes docs/images/<locale>/<screen>.png, always 1920x1080.
"""
import os
import signal
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import gi

gi.require_version("Gtk", "3.0")
gi.require_version("WebKit2", "4.1")
from gi.repository import GLib, Gtk, WebKit2  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
PORT = 1431
WIDTH, HEIGHT = 1920, 1080
# The app's own zoom (Ctrl -): whole screens fit without scrolling.
ZOOM = 0.9
LOCALES = {"pt-BR": "", "en-US": "&lang=en"}
WAIT = "const wait = ms => new Promise(done => setTimeout(done, ms));"
# (file name, route, script run before the capture), in the order of the app tabs
SCREENS = [
    ("home", "#/f1/home", ""),
    ("analysis", "#/f1/analysis", """
        for (let i = 0; i < 6; i++) { document.querySelectorAll('.rds-sb-legend button')[i].click(); await wait(500); }
        document.activeElement?.blur();"""),
    # Seasons first, then the analysis: ready-made analyses keep the seasons and start without changes to save.
    ("ranking", "#/f1/analysis", """
        document.querySelector('.rds-sb-quick-filter summary').click(); await wait(800);
        [...document.querySelectorAll('.rds-sb-filter-body label')].find(label => /2024/.test(label.textContent)).querySelector('input').click(); await wait(1500);
        document.querySelector('.rds-sb-quick-filter[open] summary')?.click(); await wait(300);
        document.querySelectorAll('.rds-sb-preset')[1].click(); await wait(500);
        document.querySelector('.rds-sb-dialog-actions .rds-sb-primary')?.click(); await wait(2000);
        document.querySelector('.rds-sb-presets summary').click(); document.activeElement?.blur();"""),
    ("events", "#/f1/events", ""),
    ("data", "#/f1/data", ""),
]


def capture(locale, language, name, route, script):
    """Load one screen in a fresh, private browser and save what is visible."""
    failure = []
    window = Gtk.OffscreenWindow()
    window.set_default_size(WIDTH, HEIGHT)
    view = WebKit2.WebView.new_with_context(WebKit2.WebContext.new_ephemeral())
    view.set_size_request(WIDTH, HEIGHT)
    view.set_zoom_level(ZOOM)
    skip_tour = "localStorage.setItem('racing-data-studio.tutorial.v1', JSON.stringify({ version: 2, status: 'skipped' }));"
    # Offscreen windows have no frame clock, so animation frames come from timers.
    setup = f"""localStorage.setItem('racing-data-studio.locale', '{locale}'); {skip_tour}
        window.requestAnimationFrame = run => setTimeout(() => run(performance.now()), 16); window.cancelAnimationFrame = clearTimeout;"""
    view.get_user_content_manager().add_script(WebKit2.UserScript.new(
        setup, WebKit2.UserContentInjectedFrames.TOP_FRAME, WebKit2.UserScriptInjectionTime.START, None, None))
    # ...and CSS transitions would be captured halfway.
    view.get_user_content_manager().add_style_sheet(WebKit2.UserStyleSheet.new(
        "* { transition: none !important; animation: none !important; caret-color: transparent !important; }",
        WebKit2.UserContentInjectedFrames.TOP_FRAME, WebKit2.UserStyleLevel.USER, None, None))
    window.add(view)
    window.show_all()

    def saved(source, result):
        target = ROOT / "docs" / "images" / locale / f"{name}.png"
        target.parent.mkdir(parents=True, exist_ok=True)
        surface = source.get_snapshot_finish(result)
        if (surface.get_width(), surface.get_height()) != (WIDTH, HEIGHT):
            failure.append(f"unexpected size {surface.get_width()}x{surface.get_height()}")
        else:
            surface.write_to_png(str(target))
            print(target.relative_to(ROOT))
        Gtk.main_quit()

    def ready(source, result):
        try:
            source.call_async_javascript_function_finish(result)
        except GLib.Error as error:
            failure.append(error.message)
            Gtk.main_quit()
            return
        view.get_snapshot(WebKit2.SnapshotRegion.VISIBLE, WebKit2.SnapshotOptions.NONE, None, saved)

    def prepare():
        view.call_async_javascript_function(f"{WAIT} {script} await wait(900); window.scrollTo(0, 0);", -1, None, None, None, None, ready)
        return False

    def timeout():
        failure.append("timed out")
        Gtk.main_quit()
        return False

    def loaded(_, event):
        if event == WebKit2.LoadEvent.FINISHED:
            GLib.timeout_add(4500, prepare)

    view.connect("load-changed", loaded)
    view.load_uri(f"http://127.0.0.1:{PORT}/?demo{language}{route}")
    guard = GLib.timeout_add(60_000, timeout)
    Gtk.main()
    if "timed out" not in failure:
        GLib.source_remove(guard)
    window.destroy()
    if failure:
        raise SystemExit(f"{locale}/{name}: {failure[0]}")


def main():
    server = subprocess.Popen(["npx", "vite", "--port", str(PORT), "--strictPort", "--host", "127.0.0.1"],
                              cwd=ROOT / "app", stdout=subprocess.DEVNULL, start_new_session=True)
    try:
        for _ in range(60):
            if server.poll() is not None:
                raise SystemExit("The preview server did not start; is the port in use?")
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{PORT}/", timeout=1).close()
                break
            except OSError:
                time.sleep(0.5)
        only = set(sys.argv[1:])
        for locale, language in LOCALES.items():
            for screen in SCREENS:
                if not only or screen[0] in only:
                    capture(locale, language, *screen)
    finally:
        if server.poll() is None:
            os.killpg(server.pid, signal.SIGTERM)


if __name__ == "__main__":
    main()
