// A light Kadomo theme gets a light top bar: the theme's background behind dark
// text. The overview and the lock screen keep GNOME's own see-through bar.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import type {Palette} from '../core/menu/palette.js';
import {popupCss} from '../core/menu/popup-css.js';

const LIGHT = 'ondara-light-panel';
const POPUP = 'ondara-popup';
const POPUP_LIGHT = 'ondara-popup-light';

interface PopupMenu {
    actor: St.Widget;
}

export class PanelStyle {
    private _palette: () => Palette | null;
    private _signals: [{disconnect(id: number): void}, number][] = [];
    private _overview = false;
    /** The generated popup stylesheet now loaded into the shell theme. */
    private _sheet: Gio.File | null = null;
    /** The St.Theme `_sheet` was loaded into. */
    private _sheetTheme: St.Theme | null = null;
    private _sheetCss = '';
    private _sheetSerial = 0;

    /** `palette` gives the chosen theme, or null when none was picked. */
    constructor(palette: () => Palette | null) {
        this._palette = palette;
    }

    enable(): void {
        if (this._signals.length)
            return;
        this._overview = Main.overview.visible;
        this._connect(Main.overview, 'showing', () => {
            this._overview = true;
            this.refresh();
        });
        this._connect(Main.overview, 'hiding', () => {
            this._overview = false;
            this.refresh();
        });
        this._connect(Main.sessionMode, 'updated', () => this.refresh());
        // A new shell theme (e.g. GNOME switching light/dark) drops our sheet.
        // Loading our own sheet also emits 'changed' on the same theme, so only
        // a different theme object counts; otherwise this would recurse forever.
        this._connect(St.ThemeContext.get_for_stage(global.stage), 'changed', () => {
            const theme = St.ThemeContext.get_for_stage(global.stage).get_theme();
            if (theme === this._sheetTheme)
                return;
            this._sheet = null;
            this._sheetTheme = null;
            this._sheetCss = '';
            this.refresh();
        });
        this.refresh();
    }

    disable(): void {
        for (const [obj, id] of this._signals)
            obj.disconnect(id);
        this._signals = [];
        this._set(null);
        this._popups(null);
        this._loadSheet(null);
    }

    /** Re-read the theme (call after it changes). */
    refresh(): void {
        if (!this._signals.length)
            return;
        const p = this._palette();
        const light = p?.mode === 'light' && !this._overview && !Main.sessionMode.isLocked;
        this._set(light ? p : null);
        this._loadSheet(p ? popupCss(p) : null);
        this._popups(p);
    }

    /** Swap the generated popup stylesheet for `css` (null removes it). */
    private _loadSheet(css: string | null): void {
        if (css === this._sheetCss && (css === null || this._sheet))
            return;
        const theme = St.ThemeContext.get_for_stage(global.stage).get_theme();
        if (this._sheet) {
            if (this._sheetTheme === theme)
                theme.unload_stylesheet(this._sheet);
            try {
                this._sheet.delete(null);
            } catch {
                // Already gone.
            }
        }
        this._sheet = null;
        this._sheetTheme = null;
        this._sheetCss = '';
        if (!css)
            return;
        try {
            const dir = GLib.build_filenamev([GLib.get_user_cache_dir(), 'ondara']);
            GLib.mkdir_with_parents(dir, 0o755);
            // A fresh name each time, so St never reuses a stale parse of the file.
            const file = Gio.File.new_for_path(GLib.build_filenamev([dir, `popups-${++this._sheetSerial}.css`]));
            file.replace_contents(new TextEncoder().encode(css), null, false,
                Gio.FileCreateFlags.REPLACE_DESTINATION, null);
            // Set these first: load_stylesheet emits 'changed' synchronously.
            this._sheet = file;
            this._sheetTheme = theme;
            this._sheetCss = css;
            theme.load_stylesheet(file);
        } catch (e) {
            this._sheet = null;
            this._sheetTheme = null;
            this._sheetCss = '';
            console.error(`Ondara: could not load the popup stylesheet: ${e}`);
        }
    }

    /** The top bar's menus (system status, calendar, ...) take the theme's colors. */
    private _popups(p: Palette | null): void {
        const area = Main.panel.statusArea as unknown as Record<string, {menu?: PopupMenu} | undefined>;
        for (const button of Object.values(area)) {
            const actor = button?.menu?.actor;
            if (!actor)
                continue;
            actor.remove_style_class_name(POPUP);
            actor.remove_style_class_name(POPUP_LIGHT);
            if (!p) {
                actor.set_style(null);
                continue;
            }
            const c = p.colors;
            actor.add_style_class_name(POPUP);
            if (p.mode === 'light')
                actor.add_style_class_name(POPUP_LIGHT);
            actor.set_style(
                `-arrow-background-color: ${c.background}; -arrow-border-color: ${c.line_highlight_border}; ` +
                `color: ${c.foreground};`);
        }
    }

    private _set(p: Palette | null): void {
        const panel = Main.panel;
        if (p) {
            panel.add_style_class_name(LIGHT);
            panel.set_style(`background-color: ${p.colors.background};`);
        } else {
            panel.remove_style_class_name(LIGHT);
            panel.set_style(null);
        }
    }

    private _connect(obj: object, signal: string, cb: () => void): void {
        const o = obj as {connect(s: string, cb: () => void): number; disconnect(id: number): void};
        this._signals.push([o, o.connect(signal, cb)]);
    }
}
