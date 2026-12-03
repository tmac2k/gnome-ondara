// Ondara themes on GNOME. One theme restyles everything at once: the Super menu, Ondara's focus border and workspace numbers, and
// GNOME's light/dark style, accent color, folder icons, and wallpaper. Each theme remembers its own wallpaper (see backgrounds.ts); a
// theme without one gives the desktop its background color.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {githubRepoUrl, repoLabel} from '../core/github.js';
import {DEFAULT_THEME, RENAMED_THEMES, importedPalettes, isImported, nearestGnomeAccent, paletteById, type Palette} from '../core/menu/palette.js';
import {chosenBackground, listBackgrounds, openBackgroundsFolder, setChosenBackground} from './backgrounds.js';
import {loadImportedThemes, readCatalog} from './imported-themes.js';
import {applyFolderColors} from './folders.js';
import {changeRemembered} from './originals.js';
import type {SettingsAdapter} from './settings.js';
import {ProgressPopup, type ProgressState} from '../ui/progress-popup.js';

export type OmarchyKind = 'official' | 'community';

/** The app-themes folder installed next to the extension's code. */
function helperPath(name: string): string {
    const root = Gio.File.new_for_uri(import.meta.url).get_parent()!.get_parent()!;
    return root.resolve_relative_path(`app-themes/${name}`).get_path()!;
}

/** Run a helper; resolves with its stdout, rejects with its stderr. */
function runHelper(argv: string[], stdin: string | null = null): Promise<string> {
    return new Promise((resolve, reject) => {
        let flags = Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE;
        if (stdin !== null)
            flags |= Gio.SubprocessFlags.STDIN_PIPE;
        let proc: Gio.Subprocess;
        try {
            proc = Gio.Subprocess.new(argv, flags);
        } catch (e) {
            reject(e);
            return;
        }
        proc.communicate_utf8_async(stdin, null, (_proc, result) => {
            try {
                const [, stdout, stderr] = proc.communicate_utf8_finish(result);
                if (proc.get_successful())
                    resolve(stdout ?? '');
                else
                    reject(new Error(stderr?.trim().split('\n').pop() || `${argv[1]} failed`));
            } catch (e) {
                reject(e);
            }
        });
    });
}

/** One "ondara-progress {json}" line from omarchy.py's stderr. */
interface Progress {
    index: number;
    total: number;
    name: string;
    step: string;
}

const PROGRESS_PREFIX = 'ondara-progress ';

/**
 * Run a helper, passing on its progress lines as they arrive. Resolves with
 * its stdout; rejects with the last other line on its stderr.
 */
function runHelperLive(argv: string[], onProgress: (p: Progress) => void): Promise<string> {
    return new Promise((resolve, reject) => {
        let proc: Gio.Subprocess;
        try {
            proc = Gio.Subprocess.new(argv, Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE);
        } catch (e) {
            reject(e);
            return;
        }
        const out: string[] = [];
        let lastError = '';
        // Both pipes read to the end, and the process gone.
        let pending = 3;
        const finish = () => {
            if (--pending > 0)
                return;
            if (proc.get_successful())
                resolve(out.join('\n'));
            else
                reject(new Error(lastError || `${argv[1]} failed`));
        };
        const readLines = (pipe: Gio.InputStream | null, onLine: (line: string) => void) => {
            if (!pipe) {
                finish();
                return;
            }
            const stream = new Gio.DataInputStream({base_stream: pipe, close_base_stream: true});
            const next = () => stream.read_line_async(GLib.PRIORITY_DEFAULT, null, (_s, result) => {
                let line: string | null = null;
                try {
                    [line] = stream.read_line_finish_utf8(result);
                } catch (e) {
                    logError(e as Error, '[Ondara] reading a helper');
                }
                if (line === null) {
                    finish();
                    return;
                }
                onLine(line);
                next();
            });
            next();
        };
        readLines(proc.get_stdout_pipe(), line => out.push(line));
        readLines(proc.get_stderr_pipe(), line => {
            if (line.startsWith(PROGRESS_PREFIX)) {
                try {
                    onProgress(JSON.parse(line.slice(PROGRESS_PREFIX.length)));
                } catch {
                    // A malformed line only loses a progress update.
                }
            } else if (line.trim()) {
                lastError = line.trim();
            }
        });
        proc.wait_async(null, (_p, result) => {
            try {
                proc.wait_finish(result);
            } catch (e) {
                logError(e as Error, '[Ondara] waiting for a helper');
            }
            finish();
        });
    });
}

/** The JSON summary on a helper's last stdout line. */
function summary(stdout: string): {imported?: string[]; failed?: {name: string; error: string}[]; removed?: string[]} {
    try {
        return JSON.parse(stdout.trim().split('\n').pop() ?? '{}');
    } catch {
        return {};
    }
}

/** The desktop background keys a theme sets. */
const BACKGROUND_KEYS = ['picture-uri', 'picture-uri-dark', 'picture-options', 'color-shading-type', 'primary-color'];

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
    /** Import, uninstall and catalog work runs one job at a time. */
    private _jobs: Promise<void> = Promise.resolve();
    private _busy: string | null = null;
    private _refreshingCatalog = false;
    private _catalogTried = false;
    private _themesChanged: (() => void)[] = [];
    private _popup: ProgressPopup | null = null;
    /** Imports waiting behind the one running, so the popup can say "then 2 more". */
    private _waiting = 0;

    constructor(settings: SettingsAdapter) {
        this._settings = settings;
        this._migrateRenamed();
        loadImportedThemes();
        // Only a change to the current theme's pick should repaint the desktop.
        this._appliedBackground = `${this.current.id}:${this.background ?? ''}`;
    }

    /** The chosen theme, or null when none was ever picked. */
    get chosen(): Palette | null {
        const id = this._settings.gsettings.get_string('theme');
        return id ? paletteById(id) : null;
    }

    /** The theme the menu uses: the chosen one, else the default (neon). */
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
            const helper = helperPath('apply.py');
            // Only one writer at a time. If the user scrolls through several choices,
            // apply the newest committed selection when the current process finishes.
            while (this._pendingApps && !this._destroyed) {
                const p = this._pendingApps;
                this._pendingApps = null;
                try {
                    // Imported themes aren't prerendered: the helper renders the palette it's given.
                    if (isImported(p.id))
                        await runHelper(['python3', helper, '--palette'], JSON.stringify(p));
                    else
                        await runHelper(['python3', helper, p.id]);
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

    // ------------------------------------------------------------ Omarchy themes

    /** Called after themes are imported or uninstalled, and when the catalog arrives. */
    onThemesChanged(cb: () => void): () => void {
        this._themesChanged.push(cb);
        return () => {
            this._themesChanged = this._themesChanged.filter(c => c !== cb);
        };
    }

    /** What an import or uninstall is doing right now, or null. */
    get busy(): string | null {
        return this._busy;
    }

    get catalog() {
        return readCatalog();
    }

    /** Imported themes, in name order. */
    get imported(): Palette[] {
        return importedPalettes();
    }

    /** Fetch the theme list once per session if it was never downloaded. */
    ensureCatalog(): void {
        if (this._catalogTried)
            return;
        this._catalogTried = true;
        this.refreshCatalog(true);
    }

    /** Fetch the list of themes that can be imported (in the background). */
    refreshCatalog(quiet = false): void {
        if (this._refreshingCatalog)
            return;
        this._refreshingCatalog = true;
        this._queue(null, async () => {
            if (!quiet)
                this._progress({title: 'Fetching the Omarchy theme list', detail: 'Official and community themes', status: 'working'});
            try {
                await runHelper(['python3', helperPath('omarchy.py'), 'catalog']);
                const errors = readCatalog()?.errors ?? [];
                if (errors.length > 0) {
                    Main.notify('Ondara', `Couldn't refresh every Omarchy theme list: ${errors.join('; ')}`);
                    this._progress({title: "Couldn't refresh every theme list", detail: errors.join('; '), status: 'error'});
                } else if (!quiet) {
                    this._progress({title: 'Omarchy theme list updated', detail: 'Appearance › Import Omarchy Themes', status: 'done'});
                }
            } catch (e) {
                logError(e as Error, '[Ondara] Omarchy catalog');
                Main.notify('Ondara', `Couldn't download the Omarchy theme list. ${(e as Error).message}`);
                this._progress({title: "Couldn't download the theme list", detail: (e as Error).message, status: 'error'});
            } finally {
                this._refreshingCatalog = false;
            }
        });
    }

    /** Import official themes by folder name, or community themes by repository URL ('--all' for every one). */
    importThemes(kind: OmarchyKind, which: string[], label: string): void {
        this._waiting++;
        if (this._busy)
            this._progressWaiting();
        this._queue(`Importing ${label}…`, async () => {
            this._waiting--;
            const more = () => (this._waiting > 0 ? ` · then ${this._waiting} more` : '');
            this._progress({title: `Installing ${label}`, detail: `Starting…${more()}`, status: 'working'});
            try {
                const stdout = await runHelperLive(['python3', helperPath('omarchy.py'), 'import', kind, ...which], p => {
                    const many = p.total > 1;
                    this._progress({
                        title: many ? `Installing ${label}` : `Installing ${p.name}`,
                        detail: (many ? `${p.index + 1} of ${p.total} · ${p.name} · ${p.step}` : p.step) + more(),
                        fraction: many ? p.index / p.total : null,
                        status: 'working',
                    });
                });
                const out = summary(stdout);
                const ok = out.imported?.length ?? 0;
                const failed = out.failed ?? [];
                if (failed.length > 0) {
                    let text = ok === 1 ? 'Imported 1 Omarchy theme.' : `Imported ${ok} Omarchy themes.`;
                    text += ` ${failed.length} failed: ${failed.slice(0, 3).map(f => `${f.name} (${f.error})`).join(', ')}${failed.length > 3 ? ', …' : ''}`;
                    Main.notify('Ondara', text);
                }
                if (ok === 0) {
                    this._progress({
                        title: `Couldn't install ${label}`,
                        detail: failed[0]?.error ?? 'Nothing to install',
                        status: 'error',
                    });
                } else {
                    this._progress({
                        title: ok === 1 && failed.length === 0 ? `Installed ${label}` : `Installed ${ok} theme${ok === 1 ? '' : 's'}`,
                        detail: failed.length > 0 ? `${failed.length} failed · see the notification` : 'Find it under Appearance › Themes',
                        fraction: failed.length > 0 ? null : 1,
                        status: failed.length > 0 ? 'error' : 'done',
                    });
                }
            } catch (e) {
                logError(e as Error, '[Ondara] Omarchy import');
                Main.notify('Ondara', `Couldn't import ${label}. ${(e as Error).message}`);
                this._progress({title: `Couldn't install ${label}`, detail: (e as Error).message, status: 'error'});
            }
        });
    }

    /**
     * Install an Omarchy theme from any GitHub repository: one with a
     * colors.toml (or an older alacritty.toml), like those on the Omarchy
     * manual's Extra Themes page. False when `text` isn't a GitHub repository URL.
     */
    importFromUrl(text: string): boolean {
        const url = githubRepoUrl(text);
        if (!url)
            return false;
        this.importThemes('community', [url], repoLabel(url));
        return true;
    }

    /** Another import was asked for while one runs. */
    private _progressWaiting(): void {
        this._progress({
            title: this._busy?.replace(/^Importing/, 'Installing').replace(/…$/, '') ?? 'Installing themes',
            detail: `${this._waiting} more queued`,
            status: 'working',
        });
    }

    private _progress(state: ProgressState): void {
        if (this._destroyed)
            return;
        try {
            this._popup ??= new ProgressPopup(() => this.current);
            this._popup.show(state);
        } catch (e) {
            logError(e as Error, '[Ondara] progress popup');
        }
    }

    /** Remove imported themes and their wallpapers ('--all' for every imported theme). */
    uninstallThemes(ids: string[] | '--all', label: string): void {
        this._queue(`Uninstalling ${label}…`, async () => {
            try {
                const args = ids === '--all' ? ['--all'] : ids;
                const out = summary(await runHelper(['python3', helperPath('omarchy.py'), 'uninstall', ...args]));
                const removed = out.removed ?? [];
                this._forget(removed);
                Main.notify('Ondara', removed.length === 1 ? `Uninstalled ${label}.` : `Uninstalled ${removed.length} themes.`);
            } catch (e) {
                logError(e as Error, '[Ondara] uninstall themes');
                Main.notify('Ondara', `Couldn't uninstall ${label}. ${(e as Error).message}`);
            }
        });
    }

    /** Settings that name a renamed theme (RENAMED_THEMES) move to its new id. */
    private _migrateRenamed(): void {
        const gs = this._settings.gsettings;
        const theme = gs.get_string('theme');
        if (theme in RENAMED_THEMES)
            gs.set_string('theme', RENAMED_THEMES[theme]);
        const map = gs.get_value('theme-backgrounds').deepUnpack() as Record<string, string>;
        let changed = false;
        for (const [from, to] of Object.entries(RENAMED_THEMES)) {
            if (from in map) {
                // A wallpaper named for its theme (glacier-01-…) was renamed with it.
                if (!(to in map))
                    map[to] = from === 'glacier' ? map[from].replace(/^glacier-/, 'sora-') : map[from];
                delete map[from];
                changed = true;
            }
        }
        if (changed)
            gs.set_value('theme-backgrounds', new GLib.Variant('a{ss}', map));
    }

    /** Settings that name removed themes: switch away from one in use, drop its wallpaper pick. */
    private _forget(removed: string[]): void {
        if (removed.length === 0)
            return;
        const gs = this._settings.gsettings;
        const map = gs.get_value('theme-backgrounds').deepUnpack() as Record<string, string>;
        let changed = false;
        for (const id of removed) {
            if (id in map) {
                delete map[id];
                changed = true;
            }
        }
        if (changed)
            gs.set_value('theme-backgrounds', new GLib.Variant('a{ss}', map));
        if (removed.includes(gs.get_string('theme')))
            gs.set_string('theme', DEFAULT_THEME);
    }

    private _queue(busy: string | null, job: () => Promise<void>): void {
        this._jobs = this._jobs.then(async () => {
            if (this._destroyed)
                return;
            if (busy)
                this._busy = busy;
            try {
                await job();
            } finally {
                this._busy = null;
                if (!this._destroyed) {
                    loadImportedThemes();
                    for (const cb of this._themesChanged)
                        cb();
                }
            }
        }).catch(e => logError(e as Error, '[Ondara] theme job'));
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
        changeRemembered(s, ['color-scheme'], () => s.set_string('color-scheme', dark ? 'prefer-dark' : 'default'));
        return dark;
    }

    get darkMode(): boolean {
        return this._iface()?.get_string('color-scheme') === 'prefer-dark';
    }

    destroy(): void {
        this._destroyed = true;
        this._popup?.destroy();
        this._popup = null;
        this._themesChanged = [];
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
        changeRemembered(s, ['color-scheme'], () => s.set_string('color-scheme', p.mode === 'dark' ? 'prefer-dark' : 'default'));
        // GNOME 47+ only has named accents: take the closest one.
        if (s.settings_schema.has_key('accent-color')) {
            try {
                changeRemembered(s, ['accent-color'], () => s.set_string('accent-color', nearestGnomeAccent(p.colors.accent)));
            } catch (e) {
                logError(e as Error, '[Ondara] accent color');
            }
        }
        // Adwaita's folders are always blue: give them the theme's exact accent.
        applyFolderColors(s, p.colors.accent);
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
        changeRemembered(bg, BACKGROUND_KEYS, () => {
            bg.set_string('picture-options', 'none');
            bg.set_string('picture-uri', '');
            bg.set_string('picture-uri-dark', '');
            bg.set_string('color-shading-type', 'solid');
            bg.set_string('primary-color', p.colors.background);
        });
    }

    private _setPicture(path: string): void {
        const bg = this._bg();
        if (!bg)
            return;
        const uri = Gio.File.new_for_path(path).get_uri();
        changeRemembered(bg, BACKGROUND_KEYS, () => {
            bg.set_string('picture-uri', uri);
            bg.set_string('picture-uri-dark', uri);
            bg.set_string('picture-options', 'zoom');
            bg.set_string('primary-color', this.current.colors.background);
        });
    }
}
