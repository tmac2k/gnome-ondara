// Theme wallpapers, shared by the shell and the preferences window (no Shell
// imports here). Each theme's wallpapers live in
// ~/.local/share/ondara/backgrounds/<theme>/, and the `theme-backgrounds`
// setting remembers which one each theme uses: a file name, or '' for the
// theme's solid background color. A theme with no entry uses the wallpaper its
// colors.toml names (ondara-themes) if that file is installed, else its first image.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {BUNDLED_WALLPAPERS} from '../core/menu/bundled-themes.js';

const IMAGE_TYPES = /\.(png|jpe?g|webp|svg)$/i;
const KEY = 'theme-backgrounds';

export function backgroundsDir(themeId: string): string {
    return GLib.build_filenamev([GLib.get_user_data_dir(), 'ondara', 'backgrounds', themeId]);
}

/** A theme's installed wallpapers, in name order (they are numbered 0-, 1-, …). */
export function listBackgrounds(themeId: string): string[] {
    const dir = Gio.File.new_for_path(backgroundsDir(themeId));
    const names: string[] = [];
    try {
        const e = dir.enumerate_children('standard::name,standard::type', Gio.FileQueryInfoFlags.NONE, null);
        let info: Gio.FileInfo | null;
        while ((info = e.next_file(null)) !== null) {
            const name = info.get_name();
            if (info.get_file_type() === Gio.FileType.REGULAR && IMAGE_TYPES.test(name))
                names.push(name);
        }
        e.close(null);
    } catch {
        return [];
    }
    return names.sort((a, b) => a.localeCompare(b, undefined, {numeric: true}))
        .map(n => GLib.build_filenamev([backgroundsDir(themeId), n]));
}

/** "2-misty-lake.jpg" -> "Misty Lake"; "nord/nord-03-anime-landscape.jpg" -> "Anime Landscape". */
export function backgroundLabel(path: string): string {
    const theme = GLib.path_get_basename(GLib.path_get_dirname(path));
    let base = GLib.path_get_basename(path).replace(IMAGE_TYPES, '');
    if (theme && base.toLowerCase().startsWith(`${theme.toLowerCase()}-`))
        base = base.slice(theme.length + 1);
    base = base.replace(/^\d+[-_ ]+/, '');
    const words = base.split(/[-_ ]+/).filter(Boolean);
    return words.length ? words.map(w => w[0].toUpperCase() + w.slice(1)).join(' ') : GLib.path_get_basename(path);
}

function choices(settings: Gio.Settings): Record<string, string> {
    return settings.get_value(KEY).deepUnpack() as Record<string, string>;
}

/** The wallpaper a theme uses, or null for its solid color. */
export function chosenBackground(settings: Gio.Settings, themeId: string): string | null {
    const list = listBackgrounds(themeId);
    const entry = choices(settings)[themeId];
    if (entry === '')
        return null;
    const named = (name: string | undefined) => list.find(p => GLib.path_get_basename(p) === name);
    return named(entry) ?? named(BUNDLED_WALLPAPERS[themeId]) ?? list[0] ?? null;
}

/** Remember a theme's wallpaper: a path from listBackgrounds(), or null for the solid color. */
export function setChosenBackground(settings: Gio.Settings, themeId: string, path: string | null): void {
    const map = choices(settings);
    const value = path ? GLib.path_get_basename(path) : '';
    if (map[themeId] === value)
        return;
    map[themeId] = value;
    settings.set_value(KEY, new GLib.Variant('a{ss}', map));
}

/** Copy an image into a theme's folder. Returns the new path. */
export function addBackground(themeId: string, source: Gio.File): string {
    const dir = Gio.File.new_for_path(backgroundsDir(themeId));
    try {
        dir.make_directory_with_parents(null);
    } catch (e) {
        if (!(e instanceof GLib.Error && e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.EXISTS)))
            throw e;
    }
    const name = source.get_basename() ?? 'background.png';
    let target = dir.get_child(name);
    const stem = name.replace(/\.[^.]+$/, '');
    const ext = name.slice(stem.length);
    for (let n = 2; target.query_exists(null); n++)
        target = dir.get_child(`${stem}-${n}${ext}`);
    source.copy(target, Gio.FileCopyFlags.NONE, null, null);
    return target.get_path()!;
}

/** Open a theme's wallpaper folder in the file manager, creating it first. */
export function openBackgroundsFolder(themeId: string): void {
    const dir = Gio.File.new_for_path(backgroundsDir(themeId));
    try {
        dir.make_directory_with_parents(null);
    } catch {
        // Already there.
    }
    Gio.AppInfo.launch_default_for_uri(dir.get_uri(), null);
}
