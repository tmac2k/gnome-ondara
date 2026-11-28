// Pure layout: model + viewport geometry -> target rects + scroll offset (§2).

import {clamp, type Strip, type WinId} from './model.js';

export interface Rect {
    x: number;
    y: number;
    width: number;
    height: number;
}

export type ScrollPolicy = 'center-focused' | 'minimal' | 'center-on-overflow';

export interface LayoutOptions {
    gap: number;
    outerMargin: number;
    scrollPolicy: ScrollPolicy;
    /** Previous scroll offset (strip coordinates). Defaults to strip.scroll. */
    previousScroll?: number;
    /** Don't pull the scroll back to the strip edges (used by "center column"). */
    noEdgeClamp?: boolean;
    /** Force the focused column to be centered (Super+C). */
    centerFocused?: boolean;
    /** Center a lone column that is narrower than the viewport. */
    centerSingleColumn?: boolean;
}

export interface ColumnLayout {
    /** Strip-space x of the column's left edge. */
    x: number;
    width: number;
}

export interface TileLayout {
    id: WinId;
    col: number;
    row: number;
    /** Target frame rect in screen (stage) coordinates. */
    rect: Rect;
}

export interface LayoutResult {
    scroll: number;
    /** Usable area: viewport minus outer margins, in screen coordinates. */
    usable: Rect;
    columns: ColumnLayout[];
    tiles: TileLayout[];
    totalWidth: number;
}

export function usableArea(workArea: Rect, outerMargin: number): Rect {
    const m = Math.max(0, outerMargin);
    return {
        x: workArea.x + m,
        y: workArea.y + m,
        width: Math.max(1, workArea.width - 2 * m),
        height: Math.max(1, workArea.height - 2 * m),
    };
}

/**
 * Convert a width fraction into pixels so that N columns of 1/N exactly fill
 * the usable width with gaps between them.
 */
export function fractionToPixels(fraction: number, usableWidth: number, gap: number): number {
    if (fraction >= 0.999)
        return usableWidth;
    return Math.max(1, Math.round((usableWidth + gap) * fraction - gap));
}

export function pixelsToFraction(px: number, usableWidth: number, gap: number): number {
    if (px >= usableWidth)
        return 1;
    return (px + gap) / (usableWidth + gap);
}

/** Split `total` px into parts proportional to `weights`, with `gap` between parts. */
export function splitByWeights(total: number, weights: number[], gap: number): {offset: number; size: number}[] {
    const n = weights.length;
    if (n === 0)
        return [];
    const available = Math.max(n, total - gap * (n - 1));
    const sum = weights.reduce((a, b) => a + (b > 0 ? b : 0), 0) || n;
    const out: {offset: number; size: number}[] = [];
    let offset = 0;
    let used = 0;
    for (let i = 0; i < n; i++) {
        const w = weights[i] > 0 ? weights[i] : sum / n;
        const size = i === n - 1 ? available - used : Math.max(1, Math.round(available * w / sum));
        out.push({offset, size});
        used += size;
        offset += size + gap;
    }
    return out;
}

export function computeLayout(strip: Strip, workArea: Rect, opts: LayoutOptions): LayoutResult {
    const gap = Math.max(0, opts.gap);
    const usable = usableArea(workArea, opts.outerMargin);

    const columns: ColumnLayout[] = [];
    let x = 0;
    for (const c of strip.columns) {
        const width = c.maximized ? usable.width : fractionToPixels(c.width, usable.width, gap);
        columns.push({x, width});
        x += width + gap;
    }
    const totalWidth = columns.length > 0 ? x - gap : 0;

    const scroll = computeScroll(strip, columns, totalWidth, usable.width, opts);

    const tiles: TileLayout[] = [];
    strip.columns.forEach((c, ci) => {
        const cl = columns[ci];
        const parts = splitByWeights(usable.height, c.tiles.map(t => t.weight), gap);
        c.tiles.forEach((t, ri) => {
            tiles.push({
                id: t.id,
                col: ci,
                row: ri,
                rect: {
                    x: Math.round(usable.x + cl.x - scroll),
                    y: usable.y + parts[ri].offset,
                    width: cl.width,
                    height: parts[ri].size,
                },
            });
        });
    });

    return {scroll, usable, columns, tiles, totalWidth};
}

function computeScroll(
    strip: Strip, columns: ColumnLayout[], totalWidth: number, viewWidth: number, opts: LayoutOptions,
): number {
    const prev = opts.previousScroll ?? strip.scroll;
    const focused = columns[strip.focusedCol];
    if (!focused)
        return 0;

    const center = focused.x + focused.width / 2 - viewWidth / 2;
    // A lone column narrower than the viewport sits in the middle (as niri's
    // always-center-single-column). With two or more, normal rules apply.
    if (opts.centerSingleColumn && columns.length === 1 && focused.width < viewWidth)
        return center;
    if (opts.centerFocused)
        return opts.noEdgeClamp ? center : clampEdges(center, totalWidth, viewWidth, focused);

    switch (opts.scrollPolicy) {
    case 'center-focused':
        return center;
    case 'center-on-overflow': {
        const minimal = minimalScroll(prev, focused, viewWidth);
        const s = minimal === prev ? prev : center;
        return opts.noEdgeClamp ? s : clampEdges(s, totalWidth, viewWidth, focused);
    }
    case 'minimal':
    default: {
        const s = minimalScroll(prev, focused, viewWidth);
        return opts.noEdgeClamp ? s : clampEdges(s, totalWidth, viewWidth, focused);
    }
    }
}

function minimalScroll(prev: number, focused: ColumnLayout, viewWidth: number): number {
    let s = prev;
    if (focused.x + focused.width > s + viewWidth)
        s = focused.x + focused.width - viewWidth;
    if (focused.x < s)
        s = focused.x;
    return s;
}

/** Avoid empty space before the first column or after the last one, keeping the focused column visible. */
function clampEdges(s: number, totalWidth: number, viewWidth: number, focused: ColumnLayout): number {
    const maxScroll = Math.max(0, totalWidth - viewWidth);
    let out = clamp(s, 0, maxScroll);
    // Clamping never hides the focused column, but guard against rounding.
    if (focused.x < out)
        out = focused.x;
    if (focused.x + focused.width > out + viewWidth)
        out = focused.x + focused.width - viewWidth;
    return out;
}

// ---- Off-screen placement (§12.1) ----

/** Pixels of `rect` that lie inside `area` horizontally (assuming vertical overlap). */
export function visibleWidth(rect: Rect, area: Rect): number {
    const left = Math.max(rect.x, area.x);
    const right = Math.min(rect.x + rect.width, area.x + area.width);
    return Math.max(0, right - left);
}

/**
 * Mutter keeps at least clamp(width / 4, 10, 75) px of a window on screen
 * (constrain_partially_onscreen). Return the amount we must keep visible.
 */
export function mutterMinVisible(width: number): number {
    return clamp(Math.floor(width / 4), 10, 75);
}

export interface Placement {
    /** Where to put the real window frame. */
    frame: Rect;
    /** Horizontal offset to apply visually (actor translation) so the window appears at the target. */
    offsetX: number;
    /** False when the target is entirely outside the monitor: hide the actor. */
    visible: boolean;
    parked: boolean;
    /**
     * Visible part of the target in target-relative coordinates, when the
     * window must be clipped so it doesn't paint onto a neighboring monitor.
     */
    clip: Rect | null;
}

/**
 * Decide where the real frame goes for a target rect. Targets that would be
 * clamped by Mutter (or would spill onto a neighboring monitor) are "parked":
 * the frame stays inside this monitor and the actor is translated (and hidden
 * when fully off-screen).
 */
export function placeWindow(
    target: Rect, monitor: Rect, neighbors: {left: boolean; right: boolean},
): Placement {
    const visW = visibleWidth(target, monitor);
    const need = mutterMinVisible(target.width);
    const spillsLeft = target.x < monitor.x;
    const spillsRight = target.x + target.width > monitor.x + monitor.width;
    const spillOntoNeighbor = (spillsLeft && neighbors.left) || (spillsRight && neighbors.right);

    if (visW >= target.width || (visW >= need && !spillOntoNeighbor)) {
        return {frame: {...target}, offsetX: 0, visible: true, parked: false, clip: null};
    }

    // Park the frame. With a neighbor on that side, keep it fully inside this
    // monitor so Mutter doesn't reassign it; otherwise leave just the minimum
    // sliver inside.
    let fx: number;
    if (spillsLeft) {
        fx = neighbors.left ? monitor.x : monitor.x + need - target.width;
    } else {
        fx = neighbors.right
            ? monitor.x + monitor.width - target.width
            : monitor.x + monitor.width - need;
    }
    const frame = {...target, x: Math.round(fx)};
    let clip: Rect | null = null;
    if (spillOntoNeighbor && visW > 0) {
        const left = Math.max(target.x, monitor.x) - target.x;
        clip = {x: left, y: 0, width: visW, height: target.height};
    }
    return {frame, offsetX: target.x - frame.x, visible: visW > 0, parked: true, clip};
}

// ---- Hit testing for drag & drop ----

export type DropTarget =
    | {kind: 'column'; index: number} // insert as a new column at index
    | {kind: 'tile'; col: number; row: number}; // tuck into column at row

/** Find where a window dropped at screen point (px, py) should go. */
export function dropTargetAt(layout: LayoutResult, px: number, py: number): DropTarget {
    const sx = px - layout.usable.x + layout.scroll;
    const cols = layout.columns;
    if (cols.length === 0)
        return {kind: 'column', index: 0};
    for (let i = 0; i < cols.length; i++) {
        const c = cols[i];
        if (sx < c.x)
            return {kind: 'column', index: i};
        if (sx <= c.x + c.width) {
            const edge = Math.min(c.width * 0.25, 120);
            if (sx < c.x + edge)
                return {kind: 'column', index: i};
            if (sx > c.x + c.width - edge)
                return {kind: 'column', index: i + 1};
            // Middle of a column: tuck at the row under the pointer.
            const tiles = layout.tiles.filter(t => t.col === i);
            let row = tiles.length;
            for (const t of tiles) {
                if (py < t.rect.y + t.rect.height / 2) {
                    row = t.row;
                    break;
                }
            }
            return {kind: 'tile', col: i, row};
        }
    }
    return {kind: 'column', index: cols.length};
}
