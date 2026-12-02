// A small status popup under the top bar's right end while themes download,
// like the notice Omarchy shows while it installs a theme: a spinner, what's
// happening, and a progress bar when there's more than one theme. It turns
// into a check (or a warning) when the work is done, then fades away. Colors
// come from the current theme, like the Super menu's.

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Spinner} from 'resource:///org/gnome/shell/ui/animation.js';

import {menuColors, withAlpha, type Palette} from '../core/menu/palette.js';

export interface ProgressState {
    title: string;
    detail?: string;
    /** 0–1 draws a progress bar; null leaves it out. */
    fraction?: number | null;
    status: 'working' | 'done' | 'error';
}

const WIDTH = 360;
const MARGIN = 12;
const BAR_HEIGHT = 4;
const FONT = 'JetBrainsMono Nerd Font, JetBrainsMono NF, JetBrains Mono, monospace';
const HIDE_AFTER = {done: 4, error: 10};

export class ProgressPopup {
    private _palette: () => Palette;
    private _frame: St.BoxLayout | null = null;
    private _inner: St.BoxLayout | null = null;
    private _spinner: InstanceType<typeof Spinner> | null = null;
    private _icon: St.Icon | null = null;
    private _title: St.Label | null = null;
    private _detail: St.Label | null = null;
    private _track: St.Widget | null = null;
    private _fill: St.Widget | null = null;
    private _hideId = 0;

    constructor(palette: () => Palette) {
        this._palette = palette;
    }

    show(state: ProgressState): void {
        this._clearTimer();
        this._ensure();
        const c = menuColors(this._palette());
        const border = c.border.length > 1
            ? `background-gradient-direction: horizontal; background-gradient-start: ${c.border[0]}; background-gradient-end: ${c.border[1]};`
            : `background-color: ${c.border[0]};`;
        this._frame!.set_style(`${border} padding: 2px;`);
        this._inner!.set_style(
            `background-color: ${withAlpha(c.background, 0.97)}; padding: 14px 16px; spacing: 10px;` +
            `font-family: ${FONT}; color: ${c.foreground};`);

        const working = state.status === 'working';
        this._spinner!.visible = working;
        if (working)
            this._spinner!.play();
        else
            this._spinner!.stop();
        this._icon!.visible = !working;
        this._icon!.icon_name = state.status === 'error' ? 'dialog-warning-symbolic' : 'object-select-symbolic';
        this._icon!.set_style(`color: ${state.status === 'error' ? c.warning : c.accent};`);

        this._title!.text = state.title;
        this._title!.set_style(`font-size: 15px; font-weight: bold; color: ${c.foreground};`);
        this._detail!.text = state.detail ?? '';
        this._detail!.visible = !!state.detail;
        this._detail!.set_style(`font-size: 12px; color: ${c.muted};`);

        const fraction = state.fraction;
        this._track!.visible = typeof fraction === 'number';
        this._track!.set_style(`height: ${BAR_HEIGHT}px; background-color: ${withAlpha(c.muted, 0.3)};`);
        const inner = WIDTH - 2 * 2 - 2 * 16;
        this._fill!.set_style(`height: ${BAR_HEIGHT}px; background-color: ${c.accent};`);
        this._fill!.width = Math.round(inner * Math.min(1, Math.max(0, fraction ?? 0)));

        this._place();
        this._frame!.remove_all_transitions();
        this._frame!.opacity = 255;

        if (state.status !== 'working') {
            this._hideId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, HIDE_AFTER[state.status], () => {
                this._hideId = 0;
                this.hide();
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    /** Fade out and go. */
    hide(): void {
        this._clearTimer();
        const frame = this._frame;
        if (!frame)
            return;
        frame.ease({
            opacity: 0,
            duration: 250,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onComplete: () => {
                if (this._frame === frame)
                    this.destroy();
            },
        });
    }

    destroy(): void {
        this._clearTimer();
        this._frame?.destroy();
        this._frame = this._inner = null;
        this._spinner = null;
        this._icon = this._title = this._detail = null;
        this._track = this._fill = null;
    }

    private _ensure(): void {
        if (this._frame)
            return;
        const vertical = (box: St.BoxLayout) => {
            if ('orientation' in box)
                box.orientation = Clutter.Orientation.VERTICAL;
            else
                (box as St.BoxLayout).vertical = true;
            return box;
        };
        this._frame = vertical(new St.BoxLayout({name: 'ondara-progress', reactive: true, width: WIDTH}));
        // A click dismisses it; the work carries on.
        this._frame.connect('button-press-event', () => {
            this.hide();
            return Clutter.EVENT_STOP;
        });
        this._inner = vertical(new St.BoxLayout({x_expand: true}));
        this._frame.add_child(this._inner);

        const row = new St.BoxLayout({x_expand: true, style: 'spacing: 12px;'});
        this._spinner = new Spinner(16, {animate: true, hideOnStop: false});
        this._spinner.y_align = Clutter.ActorAlign.CENTER;
        this._icon = new St.Icon({icon_size: 16, y_align: Clutter.ActorAlign.CENTER});
        const text = vertical(new St.BoxLayout({x_expand: true, style: 'spacing: 2px;'}));
        this._title = new St.Label({x_expand: true});
        this._title.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        this._detail = new St.Label({x_expand: true});
        this._detail.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        text.add_child(this._title);
        text.add_child(this._detail);
        row.add_child(this._spinner);
        row.add_child(this._icon);
        row.add_child(text);
        this._inner.add_child(row);

        this._track = new St.Widget({x_expand: true});
        this._fill = new St.Widget();
        this._track.add_child(this._fill);
        this._inner.add_child(this._track);

        Main.layoutManager.addTopChrome(this._frame);
    }

    /** Top right of the primary monitor, under the top bar. */
    private _place(): void {
        const m = Main.layoutManager.primaryMonitor;
        if (!m || !this._frame)
            return;
        const panel = Main.panel.height ?? 0;
        this._frame.set_position(m.x + m.width - WIDTH - MARGIN, m.y + panel + MARGIN);
    }

    private _clearTimer(): void {
        if (this._hideId) {
            GLib.source_remove(this._hideId);
            this._hideId = 0;
        }
    }
}
