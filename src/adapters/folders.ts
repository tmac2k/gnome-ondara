// Writes the folder icon theme for a theme's accent (see core/folders.ts) to
// ~/.local/share/icons and switches GNOME's icon theme to it. Only when GNOME
// is on Adwaita (or an earlier Ondara folder theme): someone who picked another
// icon theme keeps it.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {FOLDER_ICONS, FOLDER_THEME_PREFIX, folderColors, folderIndexTheme, folderThemeName, recolorSvg} from '../core/folders.js';
import {changeRemembered} from './originals.js';

function iconsDir(): string {
    return GLib.build_filenamev([GLib.get_user_data_dir(), 'icons']);
}

/** Adwaita's scalable places folder, wherever the system keeps it. */
function adwaitaPlaces(): string | null {
    for (const dir of GLib.get_system_data_dirs()) {
        const path = GLib.build_filenamev([dir, 'icons', 'Adwaita', 'scalable', 'places']);
        if (GLib.file_test(GLib.build_filenamev([path, 'folder.svg']), GLib.FileTest.EXISTS))
            return path;
    }
    return null;
}

function write(path: string, text: string): void {
    GLib.file_set_contents(path, text);
}

/** Build the theme for `accent` unless it is already there. False when Adwaita's icons can't be found. */
function build(name: string, accent: string): boolean {
    const dest = GLib.build_filenamev([iconsDir(), name]);
    if (GLib.file_test(GLib.build_filenamev([dest, 'index.theme']), GLib.FileTest.EXISTS))
        return true;
    const source = adwaitaPlaces();
    if (!source)
        return false;
    const places = GLib.build_filenamev([dest, 'scalable', 'places']);
    GLib.mkdir_with_parents(places, 0o755);
    const colors = folderColors(accent);
    for (const icon of FOLDER_ICONS) {
        try {
            const [ok, bytes] = GLib.file_get_contents(GLib.build_filenamev([source, `${icon}.svg`]));
            if (ok)
                write(GLib.build_filenamev([places, `${icon}.svg`]), recolorSvg(new TextDecoder().decode(bytes), colors));
        } catch {
            // An icon this Adwaita version doesn't have: Adwaita's own (if any) shows through.
        }
    }
    // index.theme last: its presence marks a finished theme.
    write(GLib.build_filenamev([dest, 'index.theme']), folderIndexTheme());
    return true;
}

/** Delete Ondara folder themes other than `keep`. */
function prune(keep: string[]): void {
    const dir = Gio.File.new_for_path(iconsDir());
    let children: Gio.FileEnumerator;
    try {
        children = dir.enumerate_children('standard::name', Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null);
    } catch {
        return;
    }
    for (let info = children.next_file(null); info; info = children.next_file(null)) {
        const name = info.get_name();
        if (name.startsWith(FOLDER_THEME_PREFIX) && !keep.includes(name))
            removeTree(dir.get_child(name));
    }
    children.close(null);
}

function removeTree(file: Gio.File): void {
    try {
        const children = file.enumerate_children('standard::name,standard::type', Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null);
        for (let info = children.next_file(null); info; info = children.next_file(null)) {
            const child = file.get_child(info.get_name());
            if (info.get_file_type() === Gio.FileType.DIRECTORY)
                removeTree(child);
            else
                child.delete(null);
        }
        children.close(null);
        file.delete(null);
    } catch (e) {
        logError(e as Error, '[Ondara] removing an old folder icon theme');
    }
}

/** Color GNOME's folder icons with `accent`. `iface` is org.gnome.desktop.interface. */
export function applyFolderColors(iface: Gio.Settings, accent: string): void {
    const current = iface.get_string('icon-theme');
    if (current !== 'Adwaita' && !current.startsWith(FOLDER_THEME_PREFIX))
        return;
    const name = folderThemeName(accent);
    try {
        if (!build(name, accent))
            return;
    } catch (e) {
        logError(e as Error, '[Ondara] folder icons');
        return;
    }
    if (current !== name)
        changeRemembered(iface, ['icon-theme'], () => iface.set_string('icon-theme', name));
    // Keep the theme apps are switching away from until next time, so none of
    // them looks it up after it's gone.
    prune([name, current]);
}
