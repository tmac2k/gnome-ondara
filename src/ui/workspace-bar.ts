// Numbered workspace buttons in the top bar, in place of GNOME's Activities
// dots (§5.2). Shows the first N workspaces (always-shown-workspaces), the
// active one, and every workspace with windows.
// Workspaces stay GNOME's: clicking a number activates that Meta.Workspace the
// same way the stock indicator and overview thumbnails do, and clicking the
// active number toggles the overview (what the Activities button did).

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

import {afterLogo} from './logo.js';


const ROLE = 'ondara-workspaces';

/** Black or white, whichever reads better on the `#rrggbb` color. */
function textOn(color: string): string {
    const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(color);
    if (!m)
        return '#ffffff';
    const [r, g, b] = [m[1], m[2], m[3]].map(h => parseInt(h, 16));
    return (0.299 * r + 0.587 * g + 0.114 * b) > 150 ? '#0b0c16' : '#ffffff';
}

/** Windows that make a workspace count as "occupied". */
function counts(win: Meta.Window): boolean {
    return !win.skip_taskbar && !win.is_on_all_workspaces() &&
        win.get_window_type() !== Meta.WindowType.DESKTOP;
}

function isOccupied(ws: Meta.Workspace): boolean {
    return ws.list_windows().some(counts);
}

const WorkspaceBarButton = GObject.registerClass(
class WorkspaceBarButton extends PanelMenu.Button {
    declare _box: St.BoxLayout;

    _init() {
        super._init(0.0, 'Workspaces', true);
        this.add_style_class_name('ondara-workspaces');
        this._box = new St.BoxLayout({
            style_class: 'ondara-workspaces-box',
            y_align: Clutter.ActorAlign.CENTER,
        });
        this.add_child(this._box);
    }

    vfunc_scroll_event(event: Clutter.Event): boolean {
        return Main.wm.handleWorkspaceScroll(event);
    }

    rebuild(overviewVisible: boolean, alwaysShown: number, accent: string | null) {
        this._box.destroy_all_children();
        const wm = global.workspace_manager;
        const active = wm.get_active_workspace_index();
        for (let i = 0; i < wm.get_n_workspaces(); i++) {
            const ws = wm.get_workspace_by_index(i)!;
            const occupied = isOccupied(ws);
            if (i !== active && !occupied && i >= alwaysShown)
                continue;
            const classes = ['ondara-workspace'];
            if (i === active)
                classes.push('active');
            if (occupied)
                classes.push('occupied');
            const button = new St.Button({
                style_class: classes.join(' '),
                label: String(i + 1),
                y_align: Clutter.ActorAlign.CENTER,
                can_focus: true,
                accessible_name: `Workspace ${i + 1}`,
            });
            if (i === active && overviewVisible)
                button.add_style_pseudo_class('checked');
            // A Kadomo theme fills the active number's square with its accent.
            if (i === active && accent)
                button.set_style(`background-color: ${accent}; color: ${textOn(accent)};`);
            button.connect('clicked', () => {
                if (ws.index() === wm.get_active_workspace_index()) {
                    if (Main.overview.shouldToggleByCornerOrButton())
                        Main.overview.toggle();
                } else {
                    ws.activate(global.get_current_time());
                }
            });
            this._box.add_child(button);
        }
    }
});

type WorkspaceBarButtonType = InstanceType<typeof WorkspaceBarButton>;

export class WorkspaceBar {
    private _alwaysShown: () => number;
    private _accent: () => string | null;
    private _button: WorkspaceBarButtonType | null = null;
    private _signals: [{disconnect(id: number): void}, number][] = [];
    private _wsSignals = new Map<Meta.Workspace, number[]>();

    constructor(alwaysShown: () => number, accent: () => string | null = () => null) {
        this._alwaysShown = alwaysShown;
        this._accent = accent;
    }

    refresh(): void {
        this._update();
    }

    enable(): void {
        if (this._button)
            return;
        this._button = new WorkspaceBarButton();
        Main.panel.addToStatusArea(ROLE, this._button, afterLogo(0), 'left');

        const wm = global.workspace_manager;
        const update = () => this._update();
        this._connect(wm, 'active-workspace-changed', update);
        this._connect(wm, 'workspace-added', () => this._trackWorkspaces());
        this._connect(wm, 'workspace-removed', () => this._trackWorkspaces());
        this._connect(wm, 'workspaces-reordered', update);
        this._connect(Main.overview, 'showing', update);
        this._connect(Main.overview, 'hiding', update);
        // The panel re-shows Activities whenever the session mode changes
        // (e.g. after unlocking), so hide it again afterwards. While locked,
        // hide our buttons instead: the lock screen has no workspaces.
        this._connect(Main.sessionMode, 'updated', () => this._syncVisibility());
        this._trackWorkspaces();
        this._syncVisibility();
    }

    disable(): void {
        for (const [obj, id] of this._signals)
            obj.disconnect(id);
        this._signals = [];
        this._untrackWorkspaces();
        this._button?.destroy();
        this._button = null;
        const activities = Main.panel.statusArea.activities;
        if (activities && Main.sessionMode.panel.left.includes('activities'))
            activities.container.show();
    }

    private _syncVisibility(): void {
        const locked = Main.sessionMode.isLocked;
        if (this._button)
            this._button.container.visible = !locked;
        if (!locked)
            Main.panel.statusArea.activities?.container.hide();
    }

    private _connect(obj: object, signal: string, cb: () => void): void {
        const o = obj as {connect(s: string, cb: () => void): number; disconnect(id: number): void};
        this._signals.push([o, o.connect(signal, cb)]);
    }

    /** Watch window-added/removed on every workspace (they change occupancy). */
    private _trackWorkspaces(): void {
        this._untrackWorkspaces();
        const wm = global.workspace_manager;
        for (let i = 0; i < wm.get_n_workspaces(); i++) {
            const ws = wm.get_workspace_by_index(i)!;
            this._wsSignals.set(ws, [
                ws.connect('window-added', () => this._update()),
                ws.connect('window-removed', () => this._update()),
            ]);
        }
        this._update();
    }

    private _untrackWorkspaces(): void {
        for (const [ws, ids] of this._wsSignals)
            ids.forEach(id => ws.disconnect(id));
        this._wsSignals.clear();
    }

    private _update(): void {
        try {
            this._button?.rebuild(Main.overview.visible, this._alwaysShown(), this._accent());
        } catch (e) {
            logError(e as Error, '[Ondara] workspace bar');
        }
    }
}
