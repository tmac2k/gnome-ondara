// Shell integration hooks (§6, §12.10). The only monkey-patches Scanline makes
// live here, are feature-detected, and are fully reverted on disable.

import Meta from 'gi://Meta';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as WorkspaceAnimation from 'resource:///org/gnome/shell/ui/workspaceAnimation.js';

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
