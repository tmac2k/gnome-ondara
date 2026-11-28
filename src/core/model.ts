// Pure data model for Ondara strips. No gi:// imports allowed in core/.

/** Opaque window identity. In the Shell this is Meta.Window.get_stable_sequence(). */
export type WinId = number;

export interface Tile {
    id: WinId;
    /** Relative height weight inside the column (equal split by default). */
    weight: number;
}

export interface Column {
    tiles: Tile[];
    /** Width as a fraction of the usable viewport width. */
    width: number;
    /** Index of the last-focused tile in this column (the "remembered row"). */
    focusedRow: number;
    /** "Maximize column": temporarily full viewport width. */
    maximized: boolean;
    /**
     * Set when the column was widened automatically because its window opened
     * alone on the strip. The next new window shrinks it back to the default.
     */
    autoWidened?: boolean;
}

export interface Strip {
    columns: Column[];
    /** Index of the focused column, or -1 when the strip is empty. */
    focusedCol: number;
    /** Horizontal scroll offset in strip coordinates (px). */
    scroll: number;
}

export function createStrip(): Strip {
    return {columns: [], focusedCol: -1, scroll: 0};
}

export function createColumn(id: WinId, width: number): Column {
    return {tiles: [{id, weight: 1}], width, focusedRow: 0, maximized: false};
}

export interface WindowPosition {
    col: number;
    row: number;
}

export function findWindow(strip: Strip, id: WinId): WindowPosition | null {
    for (let col = 0; col < strip.columns.length; col++) {
        const row = strip.columns[col].tiles.findIndex(t => t.id === id);
        if (row >= 0)
            return {col, row};
    }
    return null;
}

export function focusedColumn(strip: Strip): Column | null {
    return strip.columns[strip.focusedCol] ?? null;
}

export function focusedTile(strip: Strip): Tile | null {
    const col = focusedColumn(strip);
    if (!col)
        return null;
    return col.tiles[col.focusedRow] ?? null;
}

export function focusedWindow(strip: Strip): WinId | null {
    return focusedTile(strip)?.id ?? null;
}

export function allWindows(strip: Strip): WinId[] {
    return strip.columns.flatMap(c => c.tiles.map(t => t.id));
}

export function windowCount(strip: Strip): number {
    return strip.columns.reduce((n, c) => n + c.tiles.length, 0);
}

/** Restore invariants after a mutation (clamps indices, drops empty columns). */
export function normalize(strip: Strip): void {
    strip.columns = strip.columns.filter(c => c.tiles.length > 0);
    if (strip.columns.length === 0) {
        strip.focusedCol = -1;
        return;
    }
    strip.focusedCol = clamp(strip.focusedCol, 0, strip.columns.length - 1);
    for (const c of strip.columns)
        c.focusedRow = clamp(c.focusedRow, 0, c.tiles.length - 1);
}

export function clamp(v: number, lo: number, hi: number): number {
    return Math.min(Math.max(v, lo), hi);
}

// ---- Serialization (persistence across disable/enable, §7) ----

export interface SerializedStrip {
    columns: {width: number; maximized: boolean; focusedRow: number; tiles: {id: WinId; weight: number}[]}[];
    focusedCol: number;
    scroll: number;
}

export function serializeStrip(strip: Strip): SerializedStrip {
    return {
        columns: strip.columns.map(c => ({
            width: c.width,
            maximized: c.maximized,
            focusedRow: c.focusedRow,
            tiles: c.tiles.map(t => ({id: t.id, weight: t.weight})),
        })),
        focusedCol: strip.focusedCol,
        scroll: strip.scroll,
    };
}

/**
 * Rebuild a strip from serialized data, keeping only windows for which
 * `exists(id)` is true.
 */
export function deserializeStrip(data: SerializedStrip, exists: (id: WinId) => boolean): Strip {
    const strip = createStrip();
    const focusedId = data.columns[data.focusedCol]?.tiles[data.columns[data.focusedCol]?.focusedRow ?? 0]?.id;
    for (const c of data.columns ?? []) {
        const tiles = (c.tiles ?? [])
            .filter(t => typeof t.id === 'number' && exists(t.id))
            .map(t => ({id: t.id, weight: t.weight > 0 ? t.weight : 1}));
        if (tiles.length === 0)
            continue;
        strip.columns.push({
            tiles,
            width: c.width > 0 ? c.width : 0.5,
            focusedRow: c.focusedRow ?? 0,
            maximized: !!c.maximized,
        });
    }
    strip.scroll = Number.isFinite(data.scroll) ? data.scroll : 0;
    strip.focusedCol = 0;
    normalize(strip);
    if (focusedId !== undefined) {
        const pos = findWindow(strip, focusedId);
        if (pos) {
            strip.focusedCol = pos.col;
            strip.columns[pos.col].focusedRow = pos.row;
        }
    }
    return strip;
}
