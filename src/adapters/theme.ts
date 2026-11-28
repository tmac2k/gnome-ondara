// Kadomo themes on GNOME. One theme restyles everything at once, like Kadomo's
// theme-set: the Super menu, Ondara's focus border and workspace numbers, and
// (with theme-applies-desktop on) GNOME's light/dark style, accent color, and
// wallpaper. Wallpapers come from ~/.local/share/ondara/backgrounds/<theme>/
// (scripts/install-backgrounds.sh copies Kadomo's); without one the desktop
// gets the theme's background color.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {DEFAULT_THEME, nearestGnomeAccent, paletteById, type Palette} from '../core/menu/palette.js';
import type {SettingsAdapter} from './settings.js';

const IMAGE_TYPES = /\.(png|jpe?g|webp|svg)$/i;

function schema(id: string): Gio.Settings | null {
    const s = Gio.SettingsSchemaSource.get_default()?.lookup(id, true);
    return s ? new Gio.Settings({settings_schema: s}) : null;
}

export function backgroundsDir(themeId: string): string {
    return GLib.build_filenamev([GLib.get_user_data_dir(), 'ondara', 'backgrounds', themeId]);
}

/** A theme's installed wallpapers, in name order (Kadomo numbers them 0-, 1-, …). */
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

export class ThemeService {
    private _settings: SettingsAdapter;
    private _interface: Gio.Settings | null = null;
    private _background: Gio.Settings | null = null;

    constructor(settings: SettingsAdapter) {
        this._settings = settings;
    }

    /** The chosen theme, or null when none was ever picked. */
    get chosen(): Palette | null {
        const id = this._settings.gsettings.get_string('theme');
        return id ? paletteById(id) : null;
    }

    /** The theme the menu uses: the chosen one, else Kadomo's default (tmac2k). */
    get current(): Palette {
        return this.chosen ?? paletteById(DEFAULT_THEME)!;
    }

    /** The accent Ondara's border and workspace numbers use, or null to follow GNOME. */
    get accent(): string | null {
        return this.chosen?.colors.accent ?? null;
    }

    /**
     * Switch to a theme. The `theme` setting changing (from here or from the
     * preferences) is what restyles everything: see themeChanged().
     */
    apply(id: string): void {
        if (!paletteById(id))
            return;
        if (this._settings.gsettings.get_string('theme') === id) {
            this.themeChanged();
            return;
        }
        this._settings.gsettings.set_string('theme', id);
    }

    /** The `theme` setting changed: style GNOME to match, when theme-applies-desktop is on. */
    themeChanged(): void {
        const p = this.chosen;
        this._settings.gsettings.set_int('theme-background-index', 0);
        if (!p || !this._settings.gsettings.get_boolean('theme-applies-desktop'))
            return;
        this._applyStyle(p);
        this._applyBackground(p, 0);
    }

    /** Wallpapers available for the current theme. */
    backgrounds(): string[] {
        return listBackgrounds(this.current.id);
    }

    /** The theme's next wallpaper, wrapping around. Returns its path, or null when it has none. */
    nextBackground(): string | null {
        const list = this.backgrounds();
        if (list.length === 0)
            return null;
        const next = (this._settings.gsettings.get_int('theme-background-index') + 1) % list.length;
        this._settings.gsettings.set_int('theme-background-index', next);
        this._setPicture(list[next]);
        return list[next];
    }

    /** Light <-> dark for GNOME (Settings → Appearance's switch). Returns the new state. */
    toggleDarkMode(): boolean {
        const s = this._iface();
        if (!s)
            return false;
        const dark = s.get_string('color-scheme') !== 'prefer-dark';
        s.set_string('color-scheme', dark ? 'prefer-dark' : 'default');
        return dark;
    }

    get darkMode(): boolean {
        return this._iface()?.get_string('color-scheme') === 'prefer-dark';
    }

    destroy(): void {
        this._interface = null;
        this._background = null;
    }

    private _iface(): Gio.Settings | null {
        this._interface ??= schema('org.gnome.desktop.interface');
        return this._interface;
    }

    private _bg(): Gio.Settings | null {
        this._background ??= schema('org.gnome.desktop.background');
        return this._background;
    }

    private _applyStyle(p: Palette): void {
        const s = this._iface();
        if (!s)
            return;
        s.set_string('color-scheme', p.mode === 'dark' ? 'prefer-dark' : 'default');
        // GNOME 47+ only has named accents: take the closest one.
        if (s.settings_schema.has_key('accent-color')) {
            try {
                s.set_string('accent-color', nearestGnomeAccent(p.colors.accent));
            } catch (e) {
                logError(e as Error, '[Ondara] accent color');
            }
        }
    }

    private _applyBackground(p: Palette, index: number): void {
        const list = listBackgrounds(p.id);
        if (list.length > 0) {
            this._setPicture(list[Math.min(index, list.length - 1)]);
            return;
        }
        const bg = this._bg();
        if (!bg)
            return;
        bg.set_string('picture-options', 'none');
        bg.set_string('picture-uri', '');
        bg.set_string('picture-uri-dark', '');
        bg.set_string('color-shading-type', 'solid');
        bg.set_string('primary-color', p.colors.background);
    }

    private _setPicture(path: string): void {
        const bg = this._bg();
        if (!bg)
            return;
        const uri = Gio.File.new_for_path(path).get_uri();
        bg.set_string('picture-uri', uri);
        bg.set_string('picture-uri-dark', uri);
        bg.set_string('picture-options', 'zoom');
        bg.set_string('primary-color', this.current.colors.background);
    }
}
