// Feature-detected wrappers around Mutter APIs that change between releases
// (§12.11). Everything version-sensitive lives here.

import Gio from 'gi://Gio';
import Meta from 'gi://Meta';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyWindow = Meta.Window & Record<string, any>;

export function isMaximized(win: Meta.Window): boolean {
    const w = win as AnyWindow;
    if (typeof w.is_maximized === 'function')
        return w.is_maximized();
    if (typeof w.get_maximized === 'function')
        return w.get_maximized() !== 0;
    return !!(w.maximized_horizontally || w.maximized_vertically);
}

/** True for any maximize state (incl. half-tiled: one axis maximized). */
export function isAnyMaximized(win: Meta.Window): boolean {
    const w = win as AnyWindow;
    return isMaximized(win) || !!w.maximized_horizontally || !!w.maximized_vertically;
}

export function unmaximize(win: Meta.Window): void {
    const unmax = (win as AnyWindow).unmaximize as (flags?: number) => void;
    // Mutter 49+: unmaximize() takes no flags. Older: unmaximize(Meta.MaximizeFlags.BOTH).
    const flags = (Meta as unknown as {MaximizeFlags?: {BOTH: number}}).MaximizeFlags;
    if (unmax.length === 0 || !flags)
        unmax.call(win);
    else
        unmax.call(win, flags.BOTH);
}

export function windowActor(win: Meta.Window): Meta.WindowActor | null {
    return (win.get_compositor_private() as Meta.WindowActor | null) ?? null;
}

export function appIds(win: Meta.Window): string[] {
    const w = win as AnyWindow;
    const ids: string[] = [];
    for (const fn of ['get_wm_class', 'get_wm_class_instance', 'get_gtk_application_id', 'get_sandboxed_app_id']) {
        try {
            const v = typeof w[fn] === 'function' ? w[fn]() : null;
            if (v)
                ids.push(String(v));
        } catch {
            // ignore
        }
    }
    return ids;
}

export function hasTransientParent(win: Meta.Window): boolean {
    return !!win.get_transient_for() || (typeof win.is_attached_dialog === 'function' && win.is_attached_dialog());
}

export function workspacesOnlyOnPrimary(): boolean {
    return Meta.prefs_get_workspaces_only_on_primary();
}

let wmPrefs: Gio.Settings | null = null;

/** Click-to-focus (vs. sloppy/mouse focus), from GNOME's own setting. */
export function isClickFocus(): boolean {
    wmPrefs ??= new Gio.Settings({schema_id: 'org.gnome.desktop.wm.preferences'});
    return wmPrefs.get_string('focus-mode') === 'click';
}

export function releaseCompat(): void {
    wmPrefs = null;
}
