// Kadomo themes on GNOME. One theme restyles everything at once, like Kadomo's
// theme-set: the Super menu, Ondara's focus border and workspace numbers, and
// GNOME's light/dark style, accent color, and wallpaper. Each theme remembers its own wallpaper (see backgrounds.ts); a
// theme without one gives the desktop its background color.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {DEFAULT_THEME, nearestGnomeAccent, paletteById, type Palette} from '../core/menu/palette.js';
import {chosenBackground, listBackgrounds, openBackgroundsFolder, setChosenBackground} from './backgrounds.js';
import type {SettingsAdapter} from './settings.js';

function schema(id: string): Gio.Settings | null {
    const s = Gio.SettingsSchemaSource.get_default()?.lookup(id, true);
    return s ? new Gio.Settings({settings_schema: s}) : null;
}

export class ThemeService {
    private _settings: SettingsAdapter;
    private _interface: Gio.Settings | null = null;
    private _background: Gio.Settings | null = null;
    private _applyingApps = false;
    private _pendingApps: Palette | null = null;
    private _destroyed = false;
    private _appliedBackground = '';

    constructor(settings: SettingsAdapter) {
        this._settings = settings;
        // Only a change to the current theme's pick should repaint the desktop.
        this._appliedBackground = `${this.current.id}:${this.background ?? ''}`;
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

    /** Apply the same saved palette to the menu's companion apps, including on upgrade. */
    syncApps(): void {
        if (GLib.getenv('ONDARA_DISABLE_APP_THEMES') === '1')
            return;
        this._pendingApps = this.chosen;
        if (this._applyingApps || !this._pendingApps)
            return;
        void this._applyApps();
    }

    private async _applyApps(): Promise<void> {
        this._applyingApps = true;
        try {
            const root = Gio.File.new_for_uri(import.meta.url).get_parent()!.get_parent()!;
            const helper = root.resolve_relative_path('app-themes/apply.py').get_path()!;
            // Only one writer at a time. If the user scrolls through several choices,
            // apply the newest committed selection when the current process finishes.
            while (this._pendingApps && !this._destroyed) {
                const p = this._pendingApps;
                this._pendingApps = null;
                try {
                    const proc = Gio.Subprocess.new(['python3', helper, p.id],
                        Gio.SubprocessFlags.STDERR_PIPE | Gio.SubprocessFlags.STDOUT_SILENCE);
                    const stderr = await new Promise<string | null>((resolve, reject) => {
                        proc.communicate_utf8_async(null, null, (_proc, result) => {
                            try {
                                resolve(proc.communicate_utf8_finish(result)[2]);
                            } catch (e) {
                                reject(e);
                            }
                        });
                    });
                    if (!proc.get_successful())
                        throw new Error(stderr?.trim() || 'Application theme helper failed');
                } catch (e) {
                    logError(e as Error, '[Ondara] applying app themes');
                    if (!this._destroyed && this.chosen?.id === p.id)
                        Main.notify('Ondara', `Some apps could not switch to ${p.name}. ${(e as Error).message}`);
                }
            }
        } finally {
            this._applyingApps = false;
        }
    }

    /** A committed selection also styles GNOME. */
    themeChanged(): void {
        const p = this.chosen;
        this.syncApps();
        if (!p)
            return;
        this._applyStyle(p);
        this._applyBackground(p);
    }

    /** Wallpapers available for the current theme. */
    backgrounds(): string[] {
        return listBackgrounds(this.current.id);
    }

    /** The current theme's wallpaper, or null for its solid color. */
    get background(): string | null {
        return chosenBackground(this._settings.gsettings, this.current.id);
    }

    /** Pick the current theme's wallpaper (null: its solid color). */
    setBackground(path: string | null): void {
        setChosenBackground(this._settings.gsettings, this.current.id, path);
        this._applyBackground(this.current);
    }

    /** The theme's next wallpaper, wrapping around. Returns its path, or null when it has none. */
    nextBackground(): string | null {
        const list = this.backgrounds();
        if (list.length === 0)
            return null;
        const at = list.indexOf(this.background ?? '');
        const next = list[(at + 1) % list.length];
        this.setBackground(next);
        return next;
    }

    /** Open the current theme's wallpaper folder to add images. */
    openBackgroundsFolder(): void {
        openBackgroundsFolder(this.current.id);
    }

    /**
     * `theme-backgrounds` changed (e.g. from the preferences): show the
     * current theme's pick if that is what changed.
     */
    backgroundChanged(): void {
        const want = `${this.current.id}:${this.background ?? ''}`;
        if (want !== this._appliedBackground)
            this._applyBackground(this.current);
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
        this._destroyed = true;
        this._pendingApps = null;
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

    private _applyBackground(p: Palette): void {
        const path = chosenBackground(this._settings.gsettings, p.id);
        this._appliedBackground = `${p.id}:${path ?? ''}`;
        if (path) {
            this._setPicture(path);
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
