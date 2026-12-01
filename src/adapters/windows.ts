// Meta.Window classification and per-window signal tracking (§3, §12.8).

import GLib from 'gi://GLib';
import Meta from 'gi://Meta';

import {isClipboardHelper, matchRules, type FloatRule, type RuleMatch} from '../core/rules.js';
import {appIds, hasTransientParent, isAnyMaximized, windowActor, workspacesOnlyOnPrimary} from './compat.js';

export type Classification =
    | {tile: true; rule: RuleMatch}
    | {tile: false; reason: string};

/** Windows Ondara never touches at all (not even as floating). */
export function isIgnorable(win: Meta.Window): boolean {
    if (win.is_override_redirect())
        return true;
    const type = win.get_window_type();
    return type === Meta.WindowType.DESKTOP || type === Meta.WindowType.DOCK ||
        isClipboardHelper(appIds(win));
}

export function classify(win: Meta.Window, rules: FloatRule[]): Classification {
    if (isIgnorable(win))
        return {tile: false, reason: 'ignored'};
    if (win.get_window_type() !== Meta.WindowType.NORMAL)
        return {tile: false, reason: 'type'};
    if (hasTransientParent(win))
        return {tile: false, reason: 'transient'};
    if (win.is_skip_taskbar())
        return {tile: false, reason: 'skip-taskbar'};

    const rule = matchRules(rules, {appIds: appIds(win), title: win.get_title() ?? ''});
    if (rule.action === 'float')
        return {tile: false, reason: 'rule'};
    if (rule.action === 'tile')
        return {tile: true, rule};

    if (win.is_above())
        return {tile: false, reason: 'above'};
    if (isSticky(win))
        return {tile: false, reason: 'sticky'};
    if (!isResizable(win))
        return {tile: false, reason: 'fixed-size'};
    return {tile: true, rule};
}

/**
 * Mutter's allows_resize() is false for any maximized or fullscreen window,
 * so apps that start maximized (Chrome, Firefox restoring their last state)
 * would look fixed-size. In those states, fall back to can_maximize(), which
 * Mutter clears only when the size hints really pin the size.
 */
function isResizable(win: Meta.Window): boolean {
    if (win.allows_resize())
        return true;
    if (isAnyMaximized(win) || win.fullscreen)
        return win.can_maximize();
    return false;
}

/** On all workspaces by request (not just because it's on a secondary monitor). */
export function isSticky(win: Meta.Window): boolean {
    if (!win.is_on_all_workspaces())
        return false;
    if (workspacesOnlyOnPrimary()) {
        const primary = global.display.get_primary_monitor();
        if (win.get_monitor() !== primary)
            return false; // secondary-monitor windows are always "on all workspaces"
    }
    return true;
}

export interface WindowEvents {
    ready(win: Meta.Window): void;
    unmanaging(win: Meta.Window): void;
    workspaceChanged(win: Meta.Window): void;
    minimizedChanged(win: Meta.Window): void;
    fullscreenChanged(win: Meta.Window): void;
    maximizedChanged(win: Meta.Window): void;
    sizeChanged(win: Meta.Window): void;
    positionChanged(win: Meta.Window): void;
    stateChanged(win: Meta.Window): void;
    titleChanged(win: Meta.Window): void;
    shown(win: Meta.Window): void;
}

/**
 * Wraps a handler so an exception can never take down the Shell (§9).
 * On error, `onError` gets a chance to unmanage the window.
 */
export function guard<A extends unknown[]>(
    what: string, fn: (...args: A) => void, onError?: (...args: A) => void,
): (...args: A) => void {
    return (...args: A) => {
        try {
            fn(...args);
        } catch (e) {
            logError(e as Error, `[Ondara] ${what}`);
            try {
                onError?.(...args);
            } catch (e2) {
                logError(e2 as Error, `[Ondara] ${what} (recovery)`);
            }
        }
    };
}

/** Tracks signals for every window and reports normalized events. */
export class WindowTracker {
    private _events: WindowEvents;
    private _onError: (win: Meta.Window) => void;
    private _signals = new Map<Meta.Window, {obj: {disconnect(id: number): void}; id: number}[]>();
    private _pendingReady = new Set<Meta.Window>();
    private _firstFrame = new Map<Meta.Window, {actor: Meta.WindowActor; id: number}>();
    private _idleIds = new Set<number>();
    private _displayId = 0;

    constructor(events: WindowEvents, onError: (win: Meta.Window) => void) {
        this._events = events;
        this._onError = onError;
    }

    enable(): Meta.Window[] {
        this._displayId = global.display.connect('window-created',
            guard('window-created', (_d: Meta.Display, win: Meta.Window) => this._track(win, false)));
        const existing = global.display.list_all_windows().filter(w => !isIgnorable(w));
        for (const win of existing)
            this._track(win, true);
        return existing;
    }

    private _connect(win: Meta.Window, obj: {connect(sig: string, cb: (...a: never[]) => void): number; disconnect(id: number): void}, sig: string, cb: () => void) {
        const id = obj.connect(sig, guard(sig, cb, () => this._onError(win)));
        let list = this._signals.get(win);
        if (!list)
            this._signals.set(win, list = []);
        list.push({obj, id});
    }

    private _track(win: Meta.Window, existing: boolean): void {
        if (isIgnorable(win) || this._signals.has(win))
            return;
        const e = this._events;
        const w = win as unknown as Parameters<WindowTracker['_connect']>[1];
        this._connect(win, w, 'unmanaging', () => {
            this.untrack(win);
            e.unmanaging(win);
        });
        this._connect(win, w, 'workspace-changed', () => e.workspaceChanged(win));
        this._connect(win, w, 'notify::minimized', () => e.minimizedChanged(win));
        this._connect(win, w, 'notify::fullscreen', () => e.fullscreenChanged(win));
        this._connect(win, w, 'notify::maximized-horizontally', () => e.maximizedChanged(win));
        this._connect(win, w, 'notify::maximized-vertically', () => e.maximizedChanged(win));
        this._connect(win, w, 'size-changed', () => e.sizeChanged(win));
        this._connect(win, w, 'position-changed', () => e.positionChanged(win));
        this._connect(win, w, 'notify::above', () => e.stateChanged(win));
        this._connect(win, w, 'notify::on-all-workspaces', () => e.stateChanged(win));
        this._connect(win, w, 'notify::title', () => e.titleChanged(win));
        this._connect(win, w, 'shown', () => e.shown(win));

        if (existing) {
            e.ready(win);
            return;
        }
        // Wait for the first frame: before it, the window has no real
        // geometry and apps may still restore their own (§12.7).
        this._pendingReady.add(win);
        const actor = windowActor(win);
        if (actor) {
            const id = actor.connect('first-frame', guard('first-frame', () => this._ready(win)));
            this._firstFrame.set(win, {actor, id});
        } else {
            const idle = GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                this._idleIds.delete(idle);
                this._ready(win);
                return GLib.SOURCE_REMOVE;
            });
            this._idleIds.add(idle);
        }
    }

    private _dropFirstFrame(win: Meta.Window): void {
        const ff = this._firstFrame.get(win);
        this._firstFrame.delete(win);
        if (ff) {
            try {
                ff.actor.disconnect(ff.id);
            } catch {
                // actor already destroyed
            }
        }
    }

    private _ready(win: Meta.Window): void {
        this._dropFirstFrame(win);
        if (!this._pendingReady.delete(win))
            return;
        if (!this._signals.has(win))
            return;
        this._events.ready(win);
    }

    isReady(win: Meta.Window): boolean {
        return this._signals.has(win) && !this._pendingReady.has(win);
    }

    untrack(win: Meta.Window): void {
        const list = this._signals.get(win);
        this._signals.delete(win);
        this._pendingReady.delete(win);
        this._dropFirstFrame(win);
        for (const {obj, id} of list ?? []) {
            try {
                obj.disconnect(id);
            } catch {
                // already gone
            }
        }
    }

    disable(): void {
        if (this._displayId)
            global.display.disconnect(this._displayId);
        this._displayId = 0;
        for (const win of [...this._signals.keys()])
            this.untrack(win);
        for (const id of this._idleIds)
            GLib.source_remove(id);
        this._idleIds.clear();
    }
}
