// Ondara logo at the far left of the top bar. Clicking it toggles the Super menu.

import GObject from 'gi://GObject';
import Gio from 'gi://Gio';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

export const LOGO_ROLE = 'ondara-logo';

const LogoButton = GObject.registerClass(
class LogoButton extends PanelMenu.Button {
    declare _onActivate: (() => void) | undefined;

    _init() {
        super._init(0.0, 'Ondara', true);
        this.add_style_class_name('ondara-logo');
    }

    setup(iconPath: string, onActivate: () => void) {
        this._onActivate = onActivate;
        this.add_child(new St.Icon({
            gicon: Gio.FileIcon.new(Gio.File.new_for_path(iconPath)),
            style_class: 'system-status-icon ondara-logo-icon',
        }));
    }

    vfunc_event(event: Clutter.Event): boolean {
        const type = event.type();
        if (type === Clutter.EventType.BUTTON_PRESS || type === Clutter.EventType.TOUCH_BEGIN) {
            this._onActivate?.();
            return Clutter.EVENT_STOP;
        }
        return Clutter.EVENT_PROPAGATE;
    }

    vfunc_key_press_event(event: Clutter.Event): boolean {
        const key = event.get_key_symbol();
        if (key === Clutter.KEY_Return || key === Clutter.KEY_KP_Enter || key === Clutter.KEY_space) {
            this._onActivate?.();
            return Clutter.EVENT_STOP;
        }
        return Clutter.EVENT_PROPAGATE;
    }
});

type LogoButtonType = InstanceType<typeof LogoButton>;

export class Logo {
    private _iconPath: string;
    private _onActivate: () => void;
    private _button: LogoButtonType | null = null;
    private _sessionId = 0;

    constructor(extensionPath: string, onActivate: () => void) {
        this._iconPath = `${extensionPath}/icons/ondara-symbolic.svg`;
        this._onActivate = onActivate;
    }

    enable(): void {
        if (this._button)
            return;
        this._button = new LogoButton();
        this._button.setup(this._iconPath, this._onActivate);
        Main.panel.addToStatusArea(LOGO_ROLE, this._button, 0, 'left');
        // The lock screen has no Super menu.
        this._sessionId = Main.sessionMode.connect('updated', () => this._syncVisibility());
        this._syncVisibility();
    }

    disable(): void {
        if (this._sessionId)
            Main.sessionMode.disconnect(this._sessionId);
        this._sessionId = 0;
        this._button?.destroy();
        this._button = null;
    }

    private _syncVisibility(): void {
        if (this._button)
            this._button.container.visible = !Main.sessionMode.isLocked;
    }
}

/** Left-box index just after the logo, so items added later never go in front of it. */
export function afterLogo(index: number): number {
    return Main.panel.statusArea[LOGO_ROLE] ? index + 1 : index;
}
