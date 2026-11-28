// Focus border (§2 "Focus border", §12.13). One St.Widget per monitor,
// stacked directly above the focused window's actor and tracking its visual
// position (frame rect + actor translation) during animations.

import Meta from 'gi://Meta';
import St from 'gi://St';

import type {Config} from '../adapters/settings.js';
import {windowActor} from '../adapters/compat.js';

const FALLBACK_ACCENT = '#3584e4';

function accentSupported(): boolean {
    return 'accent_color' in St.Settings.get();
}

export interface BorderTarget {
    win: Meta.Window;
    /** Full opacity when focus is on this monitor, dimmed otherwise. */
    active: boolean;
}

export class FocusBorder {
    private _widget: St.Widget;
    private _win: Meta.Window | null = null;
    private _actorSignals: number[] = [];
    private _winSignals: number[] = [];
    private _config: Config;
    private _themeAccent: () => string | null;
    private _active = true;

    /** `themeAccent` gives the Kadomo theme's accent, or null when no theme is chosen. */
    constructor(config: Config, themeAccent: () => string | null = () => null) {
        this._config = config;
        this._themeAccent = themeAccent;
        this._widget = new St.Widget({
            name: 'ondara-focus-border',
            reactive: false,
            can_focus: false,
            visible: false,
        });
        global.window_group.add_child(this._widget);
        this._applyStyle();
    }

    setConfig(config: Config): void {
        this._config = config;
        this._applyStyle();
        this.sync();
    }

    refreshStyle(): void {
        this._applyStyle();
    }

    private _applyStyle(): void {
        const c = this._config;
        let color = c.borderColor.trim();
        if (!color || color === 'theme')
            color = this._themeAccent() ?? 'accent';
        if (color === 'accent')
            color = accentSupported() ? '-st-accent-color' : FALLBACK_ACCENT;
        // Toggle a no-op property so St re-resolves -st-accent-color after the
        // accent changes.
        this._widget.set_style(null);
        this._widget.set_style(
            `border: ${c.borderWidth}px solid ${color};` +
            `border-radius: ${c.borderRadius > 0 ? c.borderRadius + c.borderWidth : 0}px;` +
            'background-color: transparent; box-shadow: none;');
    }

    /** Point the border at a window, or hide it with null. */
    track(target: BorderTarget | null): void {
        const win = target?.win ?? null;
        this._active = target?.active ?? true;
        if (win !== this._win) {
            this._disconnect();
            this._win = win;
            if (win) {
                const actor = windowActor(win);
                if (actor) {
                    for (const prop of ['x', 'y', 'translation-x', 'translation-y', 'width', 'height', 'visible'])
                        this._actorSignals.push(actor.connect(`notify::${prop}`, () => this.sync()));
                    this._actorSignals.push(actor.connect('destroy', () => {
                        this._actorSignals = [];
                        this.track(null);
                    }));
                }
                this._winSignals.push(win.connect('size-changed', () => this.sync()));
                this._winSignals.push(win.connect('position-changed', () => this.sync()));
            }
        }
        this.sync();
    }

    get window(): Meta.Window | null {
        return this._win;
    }

    sync(): void {
        const w = this._widget;
        const win = this._win;
        const bw = this._config.borderWidth;
        const actor = win ? windowActor(win) : null;
        if (!win || !actor || bw <= 0 || !actor.visible || win.minimized || win.fullscreen) {
            w.hide();
            return;
        }
        // Keep the border in the same parent as the actor, directly above it.
        const parent = actor.get_parent();
        if (!parent)
            return w.hide();
        if (w.get_parent() !== parent) {
            w.get_parent()?.remove_child(w);
            parent.add_child(w);
        }
        parent.set_child_above_sibling(w, actor);

        const f = win.get_frame_rect();
        w.set_position(
            Math.round(f.x + actor.translation_x - bw),
            Math.round(f.y + actor.translation_y - bw));
        w.set_size(f.width + 2 * bw, f.height + 2 * bw);
        w.opacity = Math.round(255 * (this._active ? 1 : this._config.borderInactiveOpacity));
        w.show();
    }

    hide(): void {
        this._widget.hide();
    }

    private _disconnect(): void {
        const actor = this._win ? windowActor(this._win) : null;
        if (actor)
            this._actorSignals.forEach(id => actor.disconnect(id));
        if (this._win)
            this._winSignals.forEach(id => this._win!.disconnect(id));
        this._actorSignals = [];
        this._winSignals = [];
    }

    destroy(): void {
        this._disconnect();
        this._win = null;
        this._widget.destroy();
    }
}
