// Strips per (workspace × monitor), following GNOME's workspaces (§5).
// Scanline never activates workspaces itself; it only reacts.

import Meta from 'gi://Meta';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {createStrip, type Strip} from '../core/model.js';
import type {Rect} from '../core/layout.js';
import type {MonitorInfo} from './apply.js';
import {workspacesOnlyOnPrimary} from './compat.js';

export interface StripRef {
    strip: Strip;
    /** null for a fixed strip on a secondary monitor (workspaces-only-on-primary). */
    workspace: Meta.Workspace | null;
    monitor: number;
}

export class StripRegistry {
    private _byWorkspace = new Map<Meta.Workspace, Map<number, StripRef>>();
    private _fixed = new Map<number, StripRef>();

    /** Is the strip for (workspace, monitor) a fixed (workspace-independent) one? */
    isFixedMonitor(monitor: number): boolean {
        return workspacesOnlyOnPrimary() && monitor !== global.display.get_primary_monitor();
    }

    get(workspace: Meta.Workspace | null, monitor: number): StripRef | null {
        if (this.isFixedMonitor(monitor)) {
            let ref = this._fixed.get(monitor);
            if (!ref) {
                ref = {strip: createStrip(), workspace: null, monitor};
                this._fixed.set(monitor, ref);
            }
            return ref;
        }
        if (!workspace)
            return null;
        let perMonitor = this._byWorkspace.get(workspace);
        if (!perMonitor)
            this._byWorkspace.set(workspace, perMonitor = new Map());
        let ref = perMonitor.get(monitor);
        if (!ref) {
            ref = {strip: createStrip(), workspace, monitor};
            perMonitor.set(monitor, ref);
        }
        return ref;
    }

    /** The strip currently shown on a monitor. */
    active(monitor: number): StripRef | null {
        return this.get(global.workspace_manager.get_active_workspace(), monitor);
    }

    isActive(ref: StripRef): boolean {
        return ref.workspace === null || ref.workspace === global.workspace_manager.get_active_workspace();
    }

    all(): StripRef[] {
        const out: StripRef[] = [...this._fixed.values()];
        for (const m of this._byWorkspace.values())
            out.push(...m.values());
        return out;
    }

    dropWorkspace(workspace: Meta.Workspace): StripRef[] {
        const m = this._byWorkspace.get(workspace);
        this._byWorkspace.delete(workspace);
        return m ? [...m.values()] : [];
    }

    /** Remove refs that no longer match the monitor layout; return them for merging. */
    takeInvalid(nMonitors: number): StripRef[] {
        const out: StripRef[] = [];
        for (const [mon, ref] of this._fixed) {
            if (mon >= nMonitors || !this.isFixedMonitor(mon)) {
                this._fixed.delete(mon);
                out.push(ref);
            }
        }
        for (const m of this._byWorkspace.values()) {
            for (const [mon, ref] of m) {
                if (mon >= nMonitors || this.isFixedMonitor(mon)) {
                    m.delete(mon);
                    out.push(ref);
                }
            }
        }
        return out;
    }

    clear(): void {
        this._byWorkspace.clear();
        this._fixed.clear();
    }
}

export function workAreaFor(ref: StripRef): Rect {
    const ws = ref.workspace ?? global.workspace_manager.get_active_workspace();
    const r = ws.get_work_area_for_monitor(ref.monitor);
    return {x: r.x, y: r.y, width: r.width, height: r.height};
}

export function monitorInfo(index: number): MonitorInfo {
    const monitors = Main.layoutManager.monitors;
    const m = monitors[index] ?? Main.layoutManager.primaryMonitor;
    const rect = {x: m.x, y: m.y, width: m.width, height: m.height};
    const overlapsV = (o: {y: number; height: number}) => o.y < rect.y + rect.height && rect.y < o.y + o.height;
    let left = false;
    let right = false;
    for (const o of monitors) {
        if (o.index === m.index || !overlapsV(o))
            continue;
        if (o.x + o.width <= rect.x)
            left = true;
        if (o.x >= rect.x + rect.width)
            right = true;
    }
    return {index: m.index, rect, neighbors: {left, right}};
}

/** Index of the monitor directly left/right of `index`, or -1. */
export function neighborMonitor(index: number, dir: 'left' | 'right'): number {
    const monitors = Main.layoutManager.monitors;
    const m = monitors[index];
    if (!m)
        return -1;
    const cy = m.y + m.height / 2;
    let best = -1;
    let bestDist = Infinity;
    for (const o of monitors) {
        if (o.index === index)
            continue;
        const isSide = dir === 'left' ? o.x + o.width <= m.x + 1 : o.x >= m.x + m.width - 1;
        if (!isSide)
            continue;
        const ocx = o.x + o.width / 2;
        const ocy = o.y + o.height / 2;
        const dist = Math.abs(ocx - (m.x + m.width / 2)) + 2 * Math.abs(ocy - cy);
        if (dist < bestDist) {
            bestDist = dist;
            best = o.index;
        }
    }
    return best;
}
