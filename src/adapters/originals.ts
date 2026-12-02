// What Ondara changes in GNOME's own settings (light or dark style, accent
// color, wallpaper, the dock's transparency), recorded for uninstall.sh to put
// back. The first change of a key keeps what it held before (null: unset);
// every change updates what Ondara wrote, so uninstall.sh only puts back a key
// that still holds Ondara's value and leaves one the user has changed since.
// Same format as the "dconf" section apply.py writes to originals.json; values
// are GVariant text as `dconf read` prints it. Plain Gio only, so prefs.js can
// use it too.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

type Record = {dconf?: {[path: string]: {previous: string | null; written: string}}};

function recordPath(): string {
    return GLib.build_filenamev([GLib.get_user_state_dir(), 'ondara', 'originals-shell.json']);
}

function load(): Record {
    try {
        const [ok, bytes] = GLib.file_get_contents(recordPath());
        if (ok) {
            const data = JSON.parse(new TextDecoder().decode(bytes));
            if (data && typeof data === 'object')
                return data as Record;
        }
    } catch {
        // No record yet, or an unreadable one: start over.
    }
    return {};
}

function userValue(s: Gio.Settings, key: string): string | null {
    return s.get_user_value(key)?.print(true) ?? null;
}

/** Run `change`, which sets `keys` of `s`, and record what they held before. */
export function changeRemembered(s: Gio.Settings, keys: string[], change: () => void): void {
    const before = keys.map(k => userValue(s, k));
    change();
    try {
        const data = load();
        const dconf = data.dconf ??= {};
        let dirty = false;
        keys.forEach((key, i) => {
            const target = `${s.path}${key}`;
            const after = userValue(s, key);
            if (after === null)
                return;
            const entry = dconf[target];
            if (!entry) {
                if (before[i] === after)
                    return;
                dconf[target] = {previous: before[i], written: after};
                dirty = true;
            } else if (entry.written !== after) {
                entry.written = after;
                dirty = true;
            }
        });
        if (!dirty)
            return;
        const path = recordPath();
        GLib.mkdir_with_parents(GLib.path_get_dirname(path), 0o700);
        GLib.file_set_contents(path, JSON.stringify(data, null, 2) + '\n');
    } catch (e) {
        logError(e as Error, '[Ondara] recording changed settings');
    }
}
