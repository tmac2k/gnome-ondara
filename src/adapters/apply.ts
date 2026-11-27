// Target rects -> real windows (§11.3 apply.ts, §12.1, §12.6, §12.7).
//
// Real frames are moved with move_resize_frame(user_op = true, ...): for
// non-user moves Mutter keeps windows that were never moved by the user
// *fully* on-screen, while user moves only need clamp(w/4, 10, 75) px visible
// (verified on Mutter 50). Targets that
// Mutter would clamp back on-screen are "parked" inside the monitor and the
// window actor is translated so it still appears at its target; fully
// off-screen windows are hidden. Animations ease the actor translation, so
// pure moves (scrolling) are smooth even though the frame jumps.

import Clutter from 'gi://Clutter';
import Meta from 'gi://Meta';

import {placeWindow, type Rect} from '../core/layout.js';
import {isAnyMaximized, unmaximize, windowActor} from './compat.js';

export interface MonitorInfo {
    index: number;
    rect: Rect;
    neighbors: {left: boolean; right: boolean};
}

interface PlaceState {
    slot: Rect;
    /** Where the window should appear (visual frame rect). */
    target: Rect;
    monitor: MonitorInfo;
    /** Fully off-screen: actor hidden by us. */
    offscreen: boolean;
    hiddenByUs: boolean;
    parked: boolean;
    /** Target-relative visible region when clipping to this monitor. */
    clip: Rect | null;
    requested: {width: number; height: number} | null;
    /** The client didn't accept the requested size (min size, size hints). */
    refused: boolean;
    /** Re-requests sent for the current size before accepting a refusal. */
    retries: number;
    actor: Meta.WindowActor;
    /** notify::visible handler: Mutter re-shows actors on workspace switches. */
    visibleId: number;
}

const EASE_MODE = Clutter.AnimationMode.EASE_OUT_CUBIC;

export class WindowPlacer {
    private _states = new Map<Meta.Window, PlaceState>();

    isOffscreen(win: Meta.Window): boolean {
        return this._states.get(win)?.offscreen ?? false;
    }

    isManaged(win: Meta.Window): boolean {
        return this._states.has(win);
    }

    /** The rect where the window currently appears (frame + translation). */
    visualRect(win: Meta.Window): Rect {
        const f = win.get_frame_rect();
        const actor = windowActor(win);
        return {
            x: f.x + (actor?.translation_x ?? 0),
            y: f.y + (actor?.translation_y ?? 0),
            width: f.width,
            height: f.height,
        };
    }

    place(win: Meta.Window, slot: Rect, monitor: MonitorInfo, animate: boolean, duration: number): void {
        const actor = windowActor(win);
        if (!actor)
            return;
        if (isAnyMaximized(win))
            unmaximize(win);

        let state = this._states.get(win);
        if (state && state.actor !== actor) {
            this._disconnect(state);
            state = undefined;
        }
        if (!state) {
            state = {
                slot, target: slot, monitor, offscreen: false, hiddenByUs: false, parked: false,
                clip: null, requested: null, refused: false, retries: 0, actor, visibleId: 0,
            };
            state.visibleId = actor.connect('notify::visible', () => this._onVisibleChanged(win));
        }
        const sameSize = state.requested !== null &&
            state.requested.width === slot.width && state.requested.height === slot.height;
        state.slot = {...slot};
        state.monitor = monitor;
        this._states.set(win, state);

        const before = this.visualRect(win);
        const frame = win.get_frame_rect();

        // A window that refused this exact size last time keeps its own size
        // and is centered in its slot instead of being asked again.
        const keepSize = sameSize && state.refused;
        const width = keepSize ? frame.width : slot.width;
        const height = keepSize ? frame.height : slot.height;
        const target = keepSize ? centerIn(slot, width, height) : {...slot};
        const placement = placeWindow(target, monitor.rect, monitor.neighbors);

        state.target = target;
        state.parked = placement.parked;
        state.offscreen = !placement.visible;
        state.clip = placement.clip;
        if (!keepSize) {
            if (!sameSize) {
                state.refused = false;
                state.retries = 0;
            }
            state.requested = {width: slot.width, height: slot.height};
        }

        const pf = placement.frame;
        if (frame.x !== pf.x || frame.y !== pf.y || frame.width !== width || frame.height !== height)
            win.move_resize_frame(true, pf.x, pf.y, width, height);

        this._applyVisual(win, before, animate, duration);
    }

    /**
     * Re-sync after the client changed size/position on its own schedule
     * (Wayland resizes are asynchronous).
     */
    sync(win: Meta.Window, sizeChanged: boolean): void {
        const state = this._states.get(win);
        const actor = windowActor(win);
        if (!state || !actor)
            return;
        const frame = win.get_frame_rect();
        if (sizeChanged && state.requested) {
            const refused = frame.width !== state.requested.width || frame.height !== state.requested.height;
            // A mismatched size may be a late ack of an older request (or an
            // unmaximize restoring saved geometry): ask once more before
            // treating it as a real refusal.
            if (refused && !state.refused && state.retries < 1) {
                state.retries++;
                const placement = placeWindow(state.target, state.monitor.rect, state.monitor.neighbors);
                win.move_resize_frame(true, placement.frame.x, placement.frame.y,
                    state.requested.width, state.requested.height);
                this._retarget(win, state, actor, win.get_frame_rect());
                return;
            }
            if (refused !== state.refused || refused) {
                state.refused = refused;
                state.target = refused ? centerIn(state.slot, frame.width, frame.height) : {...state.slot};
                const placement = placeWindow(state.target, state.monitor.rect, state.monitor.neighbors);
                state.parked = placement.parked;
                state.offscreen = !placement.visible;
                state.clip = placement.clip;
                if (frame.x !== placement.frame.x || frame.y !== placement.frame.y) {
                    const before = this.visualRect(win);
                    win.move_frame(true, placement.frame.x, placement.frame.y);
                    this._applyVisual(win, before, false, 0);
                    return;
                }
            }
        }
        this._retarget(win, state, actor, frame);
    }

    /** Called when Mutter shows the actor (e.g. after a workspace switch). */
    reassertVisibility(win: Meta.Window): void {
        this._onVisibleChanged(win);
    }

    private _onVisibleChanged(win: Meta.Window): void {
        const state = this._states.get(win);
        const actor = state?.actor;
        if (!state || !actor)
            return;
        // Mutter shows every actor of the workspace it switches to; keep
        // off-screen windows hidden.
        if (state.offscreen && actor.visible && !hasTranslationTransition(actor)) {
            actor.hide();
            state.hiddenByUs = true;
        }
    }

    private _disconnect(state: PlaceState): void {
        if (state.visibleId) {
            try {
                state.actor.disconnect(state.visibleId);
            } catch {
                // actor already destroyed
            }
        }
        state.visibleId = 0;
    }

    /** Should the actor be shown right now (as far as Mutter is concerned)? */
    private _shouldBeShown(win: Meta.Window): boolean {
        if (win.minimized)
            return false;
        const ws = global.workspace_manager.get_active_workspace();
        return win.is_on_all_workspaces() || win.located_on_workspace(ws);
    }

    private _unhide(win: Meta.Window, state: PlaceState): void {
        state.hiddenByUs = false;
        // Windows on other workspaces stay hidden: Mutter shows them on switch.
        if (this._shouldBeShown(win))
            state.actor.show();
    }

    /**
     * Stop managing a window's placement: drop translation, show it again, and
     * move it fully on-screen if it was parked.
     */
    release(win: Meta.Window, opts: {center?: boolean; workArea?: Rect} = {}): void {
        const state = this._states.get(win);
        this._states.delete(win);
        if (state)
            this._disconnect(state);
        const actor = windowActor(win);
        if (!actor)
            return;
        const visual = this.visualRect(win);
        actor.remove_transition('translation-x');
        actor.remove_transition('translation-y');
        actor.translation_x = 0;
        actor.translation_y = 0;
        if (actor.has_clip)
            actor.remove_clip();
        if (state?.hiddenByUs && this._shouldBeShown(win))
            actor.show();

        const area = opts.workArea;
        if (!area)
            return;
        if (opts.center || state?.parked) {
            const w = Math.min(visual.width, area.width);
            const h = Math.min(visual.height, area.height);
            const r = centerIn(area, w, h);
            win.move_resize_frame(true, r.x, r.y, w, h);
        } else if (visual.x !== win.get_frame_rect().x) {
            win.move_frame(true, visual.x, visual.y);
        }
    }

    forget(win: Meta.Window): void {
        const state = this._states.get(win);
        if (state)
            this._disconnect(state);
        this._states.delete(win);
    }

    private _applyVisual(win: Meta.Window, before: Rect, animate: boolean, duration: number): void {
        const state = this._states.get(win);
        const actor = windowActor(win);
        if (!state || !actor)
            return;
        const after = win.get_frame_rect();
        const tx = state.target.x - after.x;
        const ty = state.target.y - after.y;
        const startX = before.x - after.x;
        const startY = before.y - after.y;

        if (!state.offscreen && state.hiddenByUs)
            this._unhide(win, state);

        const moving = Math.abs(startX - tx) > 0.5 || Math.abs(startY - ty) > 0.5;
        if (animate && duration > 0 && moving && actor.visible) {
            if (actor.has_clip)
                actor.remove_clip();
            actor.remove_transition('translation-x');
            actor.remove_transition('translation-y');
            actor.translation_x = startX;
            actor.translation_y = startY;
            actor.ease({
                translationX: tx,
                translationY: ty,
                duration,
                mode: EASE_MODE,
                onStopped: (finished: boolean) => {
                    if (finished)
                        this._settle(win);
                },
            });
        } else {
            actor.remove_transition('translation-x');
            actor.remove_transition('translation-y');
            actor.translation_x = tx;
            actor.translation_y = ty;
            this._settle(win);
        }
    }

    private _retarget(win: Meta.Window, state: PlaceState, actor: Meta.WindowActor, frame: Rect): void {
        const tx = state.target.x - frame.x;
        const ty = state.target.y - frame.y;
        const tX = actor.get_transition('translation-x');
        if (tX) {
            // Keep the running animation, but aim it at the right place now
            // that the frame has moved under it.
            actor.ease({
                translationX: tx,
                translationY: ty,
                duration: Math.max(0, tX.get_duration() - tX.get_elapsed_time()),
                mode: EASE_MODE,
                onStopped: (finished: boolean) => {
                    if (finished)
                        this._settle(win);
                },
            });
        } else {
            actor.translation_x = tx;
            actor.translation_y = ty;
            this._settle(win);
        }
    }

    /** Final state once the window is where it belongs: visibility and clip. */
    private _settle(win: Meta.Window): void {
        const state = this._states.get(win);
        const actor = windowActor(win);
        if (!state || !actor)
            return;
        if (state.clip && !state.offscreen) {
            // Clip in actor coordinates (the actor covers the buffer rect,
            // which includes client-side shadows around the frame).
            const frame = win.get_frame_rect();
            const buffer = win.get_buffer_rect();
            actor.set_clip(
                frame.x - buffer.x + state.clip.x, frame.y - buffer.y + state.clip.y,
                state.clip.width, state.clip.height);
        } else if (actor.has_clip) {
            actor.remove_clip();
        }
        if (state.offscreen && actor.visible) {
            actor.hide();
            state.hiddenByUs = true;
        } else if (!state.offscreen && state.hiddenByUs) {
            this._unhide(win, state);
        }
    }
}

function hasTranslationTransition(actor: Clutter.Actor): boolean {
    return !!actor.get_transition('translation-x');
}

export function centerIn(area: Rect, width: number, height: number): Rect {
    return {
        x: Math.round(area.x + (area.width - width) / 2),
        y: Math.round(area.y + (area.height - height) / 2),
        width,
        height,
    };
}
