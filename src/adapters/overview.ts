// Shell integration hooks (§6, §12.10). The only monkey-patches Ondara makes
// live here, are feature-detected, and are fully reverted on disable.

import Meta from 'gi://Meta';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as WorkspaceAnimation from 'resource:///org/gnome/shell/ui/workspaceAnimation.js';
import * as WorkspaceSwitcherPopup from 'resource:///org/gnome/shell/ui/workspaceSwitcherPopup.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Proto = Record<string, any>;

interface Patch {
    proto: Proto;
    name: string;
    original: unknown;
}

/**
 * GNOME's workspace-slide animation clones window actors at their actor
 * position, ignoring translation and our "hidden" state. Teach it about
 * parked windows so they don't flash at the monitor edge mid-slide.
 */
export class ShellPatches {
    private _patches: Patch[] = [];

    enable(isOffscreen: (win: Meta.Window) => boolean): void {
        const group = (WorkspaceAnimation as unknown as Record<string, {prototype: Proto} | undefined>).WorkspaceGroup;
        const base = (WorkspaceAnimation as unknown as Record<string, {prototype: Proto} | undefined>).BaseWorkspaceGroup;

        const showProto = group?.prototype;
        if (showProto && typeof showProto._shouldShowWindow === 'function') {
            const original = showProto._shouldShowWindow;
            // Decide once per window per animation group: GNOME's
            // _syncStacking() expects the same answer it got when it created
            // the clones, even if a window scrolls on-screen mid-slide.
            const decisions = new WeakMap<object, Map<Meta.Window, boolean>>();
            this._patch(showProto, '_shouldShowWindow', function (this: object, win: Meta.Window) {
                let perGroup = decisions.get(this);
                if (!perGroup)
                    decisions.set(this, perGroup = new Map());
                const cached = perGroup.get(win);
                if (cached !== undefined)
                    return cached;
                let show: boolean;
                try {
                    show = isOffscreen(win) ? false : original.call(this, win);
                } catch {
                    show = original.call(this, win);
                }
                perGroup.set(win, show);
                return show;
            });
        }

        const cloneProto = base?.prototype ?? group?.prototype;
        if (cloneProto && typeof cloneProto._createClone === 'function') {
            const original = cloneProto._createClone;
            this._patch(cloneProto, '_createClone', function (this: unknown, actor: Meta.WindowActor) {
                const clone = original.call(this, actor);
                try {
                    clone.x += actor.translation_x;
                    clone.y += actor.translation_y;
                } catch {
                    // ignore
                }
                return clone;
            });
        }
    }

    private _patch(proto: Proto, name: string, fn: unknown): void {
        this._patches.push({proto, name, original: proto[name]});
        proto[name] = fn;
    }

    disable(): void {
        for (const p of this._patches.reverse())
            p.proto[p.name] = p.original;
        this._patches = [];
    }
}

/**
 * Hide GNOME's workspace-switcher OSD (the row of dots shown on every
 * workspace switch). GNOME has no setting for it. The popup is still created
 * and destroyed on GNOME's own timer, so the workspace tracker's
 * block/unblockUpdates pairing is untouched; it just never becomes visible.
 */
export class WorkspacePopupPatch {
    private _proto: Proto | null = null;
    private _original: unknown = null;

    enable(): void {
        if (this._proto)
            return;
        const cls = (WorkspaceSwitcherPopup as unknown as Record<string, {prototype: Proto} | undefined>).WorkspaceSwitcherPopup;
        const proto = cls?.prototype;
        if (!proto || typeof proto.display !== 'function')
            return;
        const original = proto.display;
        proto.display = function (this: Proto, ...args: unknown[]) {
            original.apply(this, args);
            try {
                this.remove_all_transitions();
                this.hide();
            } catch {
                // ignore
            }
        };
        this._proto = proto;
        this._original = original;
    }

    disable(): void {
        if (this._proto)
            this._proto.display = this._original;
        this._proto = null;
        this._original = null;
    }
}

/** Overview / lock-screen visibility, for hiding the focus border. */
export class ShellState {
    private _ids: [object, number][] = [];
    onChange: (() => void) | null = null;

    enable(): void {
        const notify = () => this.onChange?.();
        this._ids.push([Main.overview, Main.overview.connect('showing', notify)]);
        this._ids.push([Main.overview, Main.overview.connect('hidden', notify)]);
        this._ids.push([Main.sessionMode, Main.sessionMode.connect('updated', notify)]);
    }

    get overviewVisible(): boolean {
        return Main.overview.visible;
    }

    get locked(): boolean {
        return Main.sessionMode.isLocked || Main.sessionMode.currentMode === 'unlock-dialog';
    }

    disable(): void {
        for (const [obj, id] of this._ids)
            (obj as {disconnect(id: number): void}).disconnect(id);
        this._ids = [];
        this.onChange = null;
    }
}
