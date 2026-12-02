// Pure strip operations (§3, §4). Every op mutates the strip in place and
// returns true when something changed.

import {
    clamp, createColumn, findWindow, normalize,
    type Column, type Strip, type WinId,
} from './model.js';

export type Direction = 'left' | 'right';
export type VDirection = 'up' | 'down';

export type NewWindowPosition = 'after-focused' | 'end';

/** Insert a window as a new single-tile column and focus it (§3). */
export function insertWindow(
    strip: Strip, id: WinId, width: number, position: NewWindowPosition = 'after-focused',
): void {
    if (findWindow(strip, id))
        return;
    const col = createColumn(id, width);
    const index = position === 'end' || strip.focusedCol < 0
        ? strip.columns.length
        : strip.focusedCol + 1;
    strip.columns.splice(index, 0, col);
    strip.focusedCol = index;
}

/** Insert a window as a new column at a specific index (used for restore/drag-drop). */
export function insertColumnAt(strip: Strip, id: WinId, width: number, index: number, focus = true): void {
    if (findWindow(strip, id))
        return;
    const i = clamp(index, 0, strip.columns.length);
    strip.columns.splice(i, 0, createColumn(id, width));
    if (focus || strip.focusedCol < 0)
        strip.focusedCol = i;
    else if (i <= strip.focusedCol)
        strip.focusedCol++;
}

/** Insert a window as a tile into an existing column at `row` (used for drag-drop). */
export function insertTileAt(strip: Strip, id: WinId, col: number, row: number, focus = true): void {
    if (findWindow(strip, id))
        return;
    const column = strip.columns[col];
    if (!column)
        return;
    const r = clamp(row, 0, column.tiles.length);
    column.tiles.splice(r, 0, {id, weight: averageWeight(column)});
    if (focus) {
        strip.focusedCol = col;
        column.focusedRow = r;
    } else if (r <= column.focusedRow && column.tiles.length > 1) {
        column.focusedRow++;
    }
}

/**
 * Remove a window. Focus goes to the neighbor in the same column first, then
 * the column on the left, then the column on the right (§3).
 * Returns the position it was removed from, or null.
 */
export function removeWindow(strip: Strip, id: WinId): {col: number; row: number} | null {
    const pos = findWindow(strip, id);
    if (!pos)
        return null;
    const column = strip.columns[pos.col];
    const wasFocusedCol = strip.focusedCol === pos.col;
    column.tiles.splice(pos.row, 1);

    if (column.tiles.length > 0) {
        if (column.focusedRow > pos.row || column.focusedRow >= column.tiles.length)
            column.focusedRow = Math.max(0, column.focusedRow - 1);
        return pos;
    }

    strip.columns.splice(pos.col, 1);
    if (strip.columns.length === 0) {
        strip.focusedCol = -1;
    } else if (wasFocusedCol) {
        // Prefer the column on the left, then the right.
        strip.focusedCol = pos.col > 0 ? pos.col - 1 : 0;
    } else if (strip.focusedCol > pos.col) {
        strip.focusedCol--;
    }
    normalize(strip);
    return pos;
}

/** Focus a specific window. Returns true when the focus changed. */
export function focusWindow(strip: Strip, id: WinId): boolean {
    const pos = findWindow(strip, id);
    if (!pos)
        return false;
    const changed = strip.focusedCol !== pos.col || strip.columns[pos.col].focusedRow !== pos.row;
    strip.focusedCol = pos.col;
    strip.columns[pos.col].focusedRow = pos.row;
    return changed;
}

/** Super+Left/Right (§4.1). Keeps the remembered row per column. */
export function focusColumn(strip: Strip, dir: Direction, wrap = false): boolean {
    const n = strip.columns.length;
    if (n === 0)
        return false;
    let next = strip.focusedCol + (dir === 'right' ? 1 : -1);
    if (next < 0 || next >= n) {
        if (!wrap || n === 1)
            return false;
        next = (next + n) % n;
    }
    strip.focusedCol = next;
    return true;
}

/** Super+Home / Super+End. */
export function focusEdgeColumn(strip: Strip, edge: 'first' | 'last'): boolean {
    if (strip.columns.length === 0)
        return false;
    const next = edge === 'first' ? 0 : strip.columns.length - 1;
    if (next === strip.focusedCol)
        return false;
    strip.focusedCol = next;
    return true;
}

/** Super+Up/Down (§4.1). */
export function focusTile(strip: Strip, dir: VDirection, wrap = false): boolean {
    const column = strip.columns[strip.focusedCol];
    if (!column)
        return false;
    const n = column.tiles.length;
    let next = column.focusedRow + (dir === 'down' ? 1 : -1);
    if (next < 0 || next >= n) {
        if (!wrap || n === 1)
            return false;
        next = (next + n) % n;
    }
    column.focusedRow = next;
    return true;
}

export interface TuckOptions {
    /** When consuming into a neighbor, insert at the same row index instead of at the bottom. */
    consumeAtSameRow?: boolean;
    /** Width for a column created by expelling a window. */
    expelWidth?: number;
}

/**
 * Super+Shift+Left/Right in tuck mode (§4.3, consume/expel).
 * Focus stays on the moved window.
 */
export function moveTuck(strip: Strip, dir: Direction, opts: TuckOptions = {}): boolean {
    const c = strip.focusedCol;
    const column = strip.columns[c];
    if (!column)
        return false;
    const row = column.focusedRow;
    const tile = column.tiles[row];

    if (column.tiles.length > 1) {
        // 1. Expel into a new single-window column on that side.
        column.tiles.splice(row, 1);
        column.focusedRow = clamp(row > 0 ? row - 1 : 0, 0, column.tiles.length - 1);
        const newCol: Column = {
            tiles: [{id: tile.id, weight: 1}],
            width: opts.expelWidth ?? column.width,
            focusedRow: 0,
            maximized: false,
        };
        const index = dir === 'left' ? c : c + 1;
        strip.columns.splice(index, 0, newCol);
        strip.focusedCol = index;
        return true;
    }

    // 2. Alone in its column: consume into the neighbor.
    const ni = dir === 'left' ? c - 1 : c + 1;
    const neighbor = strip.columns[ni];
    if (!neighbor)
        return false; // 3. At the edge: no-op.

    const insertRow = opts.consumeAtSameRow
        ? clamp(row, 0, neighbor.tiles.length)
        : neighbor.tiles.length;
    neighbor.tiles.splice(insertRow, 0, {id: tile.id, weight: averageWeight(neighbor)});
    neighbor.focusedRow = insertRow;
    strip.columns.splice(c, 1);
    strip.focusedCol = dir === 'left' ? ni : ni - 1;
    return true;
}

/** Super+Shift+Left/Right in swap mode: swap whole columns, with no tucking. */
export function moveSwap(strip: Strip, dir: Direction): boolean {
    const c = strip.focusedCol;
    const ni = dir === 'left' ? c - 1 : c + 1;
    if (c < 0 || ni < 0 || ni >= strip.columns.length)
        return false;
    [strip.columns[c], strip.columns[ni]] = [strip.columns[ni], strip.columns[c]];
    strip.focusedCol = ni;
    return true;
}

/** Super+Shift+Up/Down: reorder inside the column (§4.3). */
export function moveTile(strip: Strip, dir: VDirection): boolean {
    const column = strip.columns[strip.focusedCol];
    if (!column)
        return false;
    const r = column.focusedRow;
    const nr = dir === 'up' ? r - 1 : r + 1;
    if (nr < 0 || nr >= column.tiles.length)
        return false;
    [column.tiles[r], column.tiles[nr]] = [column.tiles[nr], column.tiles[r]];
    column.focusedRow = nr;
    return true;
}

export interface ResizeLimits {
    /** Minimum width fraction (from the window's minimum size). */
    min: number;
    /** Maximum width fraction (full viewport = 1). */
    max: number;
}

/** Super+Plus/Minus: grow/shrink the focused column's width (§4.1). */
export function resizeColumn(strip: Strip, delta: number, limits: ResizeLimits = {min: 0.05, max: 1}): boolean {
    const column = strip.columns[strip.focusedCol];
    if (!column)
        return false;
    const base = column.maximized ? 1 : column.width;
    const next = clamp(base + delta, limits.min, limits.max);
    const changed = Math.abs(next - column.width) > 1e-9 || column.maximized;
    column.width = next;
    column.maximized = false;
    return changed;
}

/** Super+R: cycle the focused column through width presets. */
export function cycleWidthPreset(strip: Strip, presets: number[]): boolean {
    const column = strip.columns[strip.focusedCol];
    if (!column || presets.length === 0)
        return false;
    const sorted = [...presets].sort((a, b) => a - b);
    const current = column.maximized ? 1 : column.width;
    // Next preset strictly larger than the current width (with tolerance), else wrap.
    const next = sorted.find(p => p > current + 0.01) ?? sorted[0];
    column.width = next;
    column.maximized = false;
    return true;
}

/** Super+F: toggle "maximize column". */
export function toggleMaximizeColumn(strip: Strip, value?: boolean): boolean {
    const column = strip.columns[strip.focusedCol];
    if (!column)
        return false;
    const next = value ?? !column.maximized;
    if (next === column.maximized)
        return false;
    column.maximized = next;
    return true;
}

export function setColumnMaximized(strip: Strip, id: WinId, value: boolean): boolean {
    const pos = findWindow(strip, id);
    if (!pos)
        return false;
    const column = strip.columns[pos.col];
    if (column.maximized === value)
        return false;
    column.maximized = value;
    return true;
}

/** Ctrl+Super+Plus/Minus: grow/shrink the focused tile's height share. */
export function resizeTileHeight(strip: Strip, delta: number, minShare = 0.1): boolean {
    const column = strip.columns[strip.focusedCol];
    if (!column || column.tiles.length < 2)
        return false;
    const n = column.tiles.length;
    const total = column.tiles.reduce((s, t) => s + t.weight, 0);
    const shares = column.tiles.map(t => t.weight / total);
    const r = column.focusedRow;
    const maxShare = 1 - minShare * (n - 1);
    const target = clamp(shares[r] + delta, minShare, maxShare);
    const actualDelta = target - shares[r];
    if (Math.abs(actualDelta) < 1e-9)
        return false;
    // The other tiles absorb the difference proportionally.
    const othersTotal = 1 - shares[r];
    for (let i = 0; i < n; i++) {
        if (i === r)
            shares[i] = target;
        else
            shares[i] = othersTotal > 0 ? shares[i] - actualDelta * (shares[i] / othersTotal) : (1 - target) / (n - 1);
    }
    // Keep every other tile above the minimum share.
    for (let i = 0; i < n; i++) {
        if (i !== r && shares[i] < minShare)
            shares[i] = minShare;
    }
    const sum = shares.reduce((a, b) => a + b, 0);
    column.tiles.forEach((t, i) => {
        t.weight = shares[i] / sum;
    });
    return true;
}

/** Super+0: reset column width and tile heights. */
export function resetColumn(strip: Strip, defaultWidth: number): boolean {
    const column = strip.columns[strip.focusedCol];
    if (!column)
        return false;
    column.width = defaultWidth;
    column.maximized = false;
    for (const t of column.tiles)
        t.weight = 1;
    return true;
}

/** Move every column of `src` to the end of `dst` (monitor removal, §5). */
export function appendStrip(dst: Strip, src: Strip): void {
    if (src.columns.length === 0)
        return;
    dst.columns.push(...src.columns);
    if (dst.focusedCol < 0)
        dst.focusedCol = 0;
    src.columns = [];
    src.focusedCol = -1;
}

function averageWeight(column: Column): number {
    if (column.tiles.length === 0)
        return 1;
    return column.tiles.reduce((s, t) => s + t.weight, 0) / column.tiles.length;
}
