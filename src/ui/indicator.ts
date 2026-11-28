// Optional top-bar minimap of the active strip (§6 "Top bar"). Off by default.

import GObject from 'gi://GObject';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

import {afterLogo} from './logo.js';
import type {LayoutResult} from '../core/layout.js';
import type {Strip} from '../core/model.js';

const PX_PER_VIEWPORT = 36;

const MinimapButton = GObject.registerClass(
class MinimapButton extends PanelMenu.Button {
    declare _box: St.BoxLayout;

    _init() {
        super._init(0.5, 'Ondara', true);
        this._box = new St.BoxLayout({
            style_class: 'ondara-minimap',
            y_align: Clutter.ActorAlign.CENTER,
        });
        this.add_child(this._box);
    }

    update(strip: Strip | null, layout: LayoutResult | null) {
        this._box.destroy_all_children();
        if (!strip || !layout || strip.columns.length === 0) {
            this._box.add_child(new St.Widget({style_class: 'ondara-minimap-empty'}));
            return;
        }
        const scale = PX_PER_VIEWPORT / layout.usable.width;
        const viewL = layout.scroll;
        const viewR = layout.scroll + layout.usable.width;
        layout.columns.forEach((c, i) => {
            const inView = c.x + c.width > viewL + 1 && c.x < viewR - 1;
            const classes = ['ondara-minimap-column'];
            if (inView)
                classes.push('in-view');
            if (i === strip.focusedCol)
                classes.push('focused');
            this._box.add_child(new St.Widget({
                style_class: classes.join(' '),
                width: Math.max(3, Math.round(c.width * scale)),
            }));
        });
    }
});

type MinimapButtonType = InstanceType<typeof MinimapButton>;

export class Minimap {
    private _button: MinimapButtonType | null = null;

    enable(): void {
        if (this._button)
            return;
        this._button = new MinimapButton();
        Main.panel.addToStatusArea('ondara-minimap', this._button, afterLogo(1), 'left');
    }

    update(strip: Strip | null, layout: LayoutResult | null): void {
        this._button?.update(strip, layout);
    }

    disable(): void {
        this._button?.destroy();
        this._button = null;
    }
}
