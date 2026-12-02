// App shortcuts: Super+Enter opens a Ghostty window, Super+Shift+Enter the default browser.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';

/** Ghostty's desktop file: the distro package's, then the snap's. */
const GHOSTTY = ['com.mitchellh.ghostty.desktop', 'ghostty_ghostty.desktop'];

function context(): Gio.AppLaunchContext {
    // Shell's context puts the window on the current workspace and gives it focus.
    return global.create_app_launch_context(0, -1);
}

/** A new Ghostty window; a running single-instance Ghostty opens it in place. */
export function openTerminal(): void {
    const apps = Shell.AppSystem.get_default();
    const app = GHOSTTY.map(id => apps.lookup_app(id)).find(found => found);
    if (!app) {
        GLib.spawn_command_line_async('ghostty');
        return;
    }
    if (app.get_app_info().list_actions().includes('new-window'))
        app.launch_action('new-window', global.get_current_time(), -1);
    else
        app.open_new_window(-1);
}

/** The default web browser, with no URL so it opens a new window. */
export function openBrowser(): void {
    const app = Gio.AppInfo.get_default_for_uri_scheme('https')
        ?? Gio.AppInfo.get_default_for_type('x-scheme-handler/http', false);
    if (!app) {
        log('[Ondara] no default web browser');
        return;
    }
    app.launch([], context());
}
