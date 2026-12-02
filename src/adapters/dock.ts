// The dock's transparency, through its own settings. Ubuntu Dock and
// Dash to Dock share the dash-to-dock schema: `transparency-mode` picks
// DEFAULT (the shell theme's look), DYNAMIC (see-through until a window
// touches it) or FIXED, and `background-opacity` is FIXED's opacity.
// `dash-max-icon-size` is the icons' size, which the dock shrinks below when
// they do not all fit.
//
// Where the schema lives depends on the distro:
// - Ubuntu: ubuntu-dock ships it system-wide (/usr/share/glib-2.0/schemas).
// - Fedora: stock GNOME has no dock; Dash to Dock comes either from the
//   gnome-shell-extension-dash-to-dock RPM (system-wide schema) or from
//   extensions.gnome.org (schema inside the extension's own folder).
// Plain Gio only, so prefs.js can use it too.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {changeRemembered} from './originals.js';

const SCHEMA = 'org.gnome.shell.extensions.dash-to-dock';
/** The docks that use this schema. */
export const DOCK_EXTENSION_UUIDS = ['ubuntu-dock@ubuntu.com', 'dash-to-dock@micxgx.gmail.com'];

export type DockTransparency = 'default' | 'dynamic' | number;

/** The menu's choices: the two modes, then fixed opacities. */
export const DOCK_OPACITIES = [1, 0.8, 0.6, 0.4, 0.2, 0] as const;

/** Ondara's starting transparency, for a dock nobody has set yet. */
export const DOCK_DEFAULT_OPACITY = 0.4;

/** The icon sizes on offer, in pixels. The schema allows 16 to 64. */
export const DOCK_ICON_SIZES = [24, 32, 40, 48, 56, 64] as const;

const ICON_SIZE_KEY = 'dash-max-icon-size';
const WATCHED_KEYS = ['transparency-mode', 'background-opacity', ICON_SIZE_KEY];

/** Every choice, in menu order. */
export const DOCK_CHOICES: DockTransparency[] = ['default', 'dynamic', ...DOCK_OPACITIES];

/** The schema from the system, or from a user-installed Dash to Dock. */
function lookupSchema(): Gio.Settings | null {
    const found = Gio.SettingsSchemaSource.get_default()?.lookup(SCHEMA, true);
    if (found)
        return new Gio.Settings({settings_schema: found});
    const roots = [
        GLib.build_filenamev([GLib.get_user_data_dir(), 'gnome-shell', 'extensions']),
        ...GLib.get_system_data_dirs().map(d => GLib.build_filenamev([d, 'gnome-shell', 'extensions'])),
    ];
    for (const root of roots) {
        for (const uuid of DOCK_EXTENSION_UUIDS) {
            const dir = GLib.build_filenamev([root, uuid, 'schemas']);
            if (!GLib.file_test(GLib.build_filenamev([dir, 'gschemas.compiled']), GLib.FileTest.EXISTS))
                continue;
            try {
                const source = Gio.SettingsSchemaSource.new_from_directory(dir, Gio.SettingsSchemaSource.get_default(), false);
                const s = source.lookup(SCHEMA, false);
                if (s)
                    return new Gio.Settings({settings_schema: s});
            } catch (e) {
                logError(e as Error, '[Ondara] dock schema');
            }
        }
    }
    return null;
}

export class DockService {
    private _settings: Gio.Settings | null = null;
    private _changedId = 0;

    /** False when no dock's settings are installed. */
    get available(): boolean {
        return this._dock() !== null;
    }

    get transparency(): DockTransparency {
        const s = this._dock();
        if (!s)
            return 'default';
        switch (s.get_string('transparency-mode')) {
        case 'FIXED': return Math.round(s.get_double('background-opacity') * 100) / 100;
        case 'DYNAMIC': return 'dynamic';
        default: return 'default';
        }
    }

    setTransparency(value: DockTransparency): void {
        const s = this._dock();
        if (!s)
            return;
        changeRemembered(s, ['transparency-mode', 'background-opacity'], () => {
            if (typeof value === 'number') {
                s.set_double('background-opacity', Math.min(1, Math.max(0, value)));
                s.set_string('transparency-mode', 'FIXED');
            } else {
                s.set_string('transparency-mode', value === 'dynamic' ? 'DYNAMIC' : 'DEFAULT');
            }
        });
    }

    /** The icons' size in pixels (the most the dock draws them at). */
    get iconSize(): number {
        return this._dock()?.get_int(ICON_SIZE_KEY) ?? 48;
    }

    setIconSize(px: number): void {
        const s = this._dock();
        if (!s)
            return;
        changeRemembered(s, [ICON_SIZE_KEY], () => s.set_int(ICON_SIZE_KEY, Math.min(64, Math.max(16, Math.round(px)))));
    }

    /**
     * Set `value` unless the user already chose a transparency (either key
     * holds a user value). False when there is no dock to set.
     */
    applyDefault(value: DockTransparency): boolean {
        const s = this._dock();
        if (!s)
            return false;
        if (s.get_user_value('transparency-mode') === null && s.get_user_value('background-opacity') === null)
            this.setTransparency(value);
        return true;
    }

    /** Call `cb` when the dock's transparency or icon size changes (from here or elsewhere). */
    onChanged(cb: () => void): void {
        const s = this._dock();
        if (!s || this._changedId)
            return;
        this._changedId = s.connect('changed', (_s: Gio.Settings, key: string) => {
            if (WATCHED_KEYS.includes(key))
                cb();
        });
    }

    destroy(): void {
        if (this._settings && this._changedId)
            this._settings.disconnect(this._changedId);
        this._changedId = 0;
        this._settings = null;
    }

    /** Looked up until found, so a dock installed later is picked up. */
    private _dock(): Gio.Settings | null {
        this._settings ??= lookupSchema();
        return this._settings;
    }
}

/** "80%", "Dynamic", "Theme Default": the row label for a choice. */
export function dockTransparencyLabel(value: DockTransparency): string {
    if (value === 'default')
        return 'Theme Default';
    if (value === 'dynamic')
        return 'Dynamic';
    if (value >= 1)
        return 'Opaque';
    if (value <= 0)
        return 'Clear';
    return `${Math.round(value * 100)}%`;
}
