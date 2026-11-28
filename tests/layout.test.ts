import {describe, expect, it} from 'vitest';

import {
    computeLayout, dropTargetAt, fractionToPixels, mutterMinVisible, pixelsToFraction,
    placeWindow, splitByWeights, type LayoutOptions,
} from '../src/core/layout.js';
import {createStrip, type Strip} from '../src/core/model.js';
import * as ops from '../src/core/ops.js';

const WA = {x: 0, y: 32, width: 1920, height: 1048};
const OPTS: LayoutOptions = {gap: 8, outerMargin: 8, scrollPolicy: 'minimal'};

function stripOf(widths: number[], focused = widths.length - 1): Strip {
    const s = createStrip();
    widths.forEach((w, i) => s.columns.push({tiles: [{id: i + 1, weight: 1}], width: w, focusedRow: 0, maximized: false}));
    s.focusedCol = focused;
    return s;
}

describe('geometry helpers', () => {
    it('two halves exactly fill the usable width with one gap', () => {
        const usable = 1904;
        const half = fractionToPixels(0.5, usable, 8);
        expect(half * 2 + 8).toBe(usable);
        expect(fractionToPixels(1, usable, 8)).toBe(usable);
    });

    it('pixelsToFraction inverts fractionToPixels', () => {
        const px = fractionToPixels(1 / 3, 1904, 8);
        expect(pixelsToFraction(px, 1904, 8)).toBeCloseTo(1 / 3, 2);
    });

    it('splits heights by weight, filling exactly', () => {
        const parts = splitByWeights(1000, [1, 1, 2], 10);
        expect(parts.map(p => p.size).reduce((a, b) => a + b) + 20).toBe(1000);
        expect(parts[2].size).toBeCloseTo(490, -1);
        expect(parts[1].offset).toBe(parts[0].size + 10);
    });

    it('matches Mutter on the minimum visible amount', () => {
        expect(mutterMinVisible(20)).toBe(10);
        expect(mutterMinVisible(200)).toBe(50);
        expect(mutterMinVisible(2000)).toBe(75);
    });
});

describe('computeLayout', () => {
    it('lays out columns left to right with margins and gaps', () => {
        const l = computeLayout(stripOf([0.5, 0.5]), WA, OPTS);
        expect(l.usable).toEqual({x: 8, y: 40, width: 1904, height: 1032});
        expect(l.tiles[0].rect).toEqual({x: 8, y: 40, width: 948, height: 1032});
        expect(l.tiles[1].rect.x).toBe(8 + 948 + 8);
        expect(l.scroll).toBe(0);
    });

    it('centers a lone column narrower than the viewport', () => {
        const opts = {...OPTS, centerSingleColumn: true};
        const l = computeLayout(stripOf([0.5]), WA, opts);
        const r = l.tiles[0].rect;
        expect(r.x - 8).toBe(8 + 1904 - (r.x + r.width));
        // Off: stays at the left margin.
        expect(computeLayout(stripOf([0.5]), WA, OPTS).tiles[0].rect.x).toBe(8);
        // Full width: unaffected.
        expect(computeLayout(stripOf([1]), WA, opts).tiles[0].rect.x).toBe(8);
    });

    it('lays two columns out from the left even with single-column centering', () => {
        const l = computeLayout(stripOf([0.333, 0.333]), WA, {...OPTS, centerSingleColumn: true});
        expect(l.scroll).toBe(0);
        expect(l.tiles[0].rect.x).toBe(8);
    });

    it('splits stacked columns vertically', () => {
        const s = stripOf([0.5]);
        s.columns[0].tiles.push({id: 9, weight: 1});
        const l = computeLayout(s, WA, OPTS);
        const [a, b] = l.tiles;
        expect(a.rect.height + b.rect.height + 8).toBe(1032);
        expect(b.rect.y).toBe(a.rect.y + a.rect.height + 8);
    });

    it('minimal policy scrolls just enough to show the focused column', () => {
        const s = stripOf([0.5, 0.5, 0.5]);
        const l = computeLayout(s, WA, OPTS);
        // Third column's right edge must align with the viewport's right edge.
        const third = l.tiles[2].rect;
        expect(third.x + third.width).toBe(8 + 1904);
        expect(l.scroll).toBe(948 + 8);
    });

    it('minimal policy keeps the scroll when the focused column is visible', () => {
        const s = stripOf([0.5, 0.5, 0.5]);
        s.scroll = computeLayout(s, WA, OPTS).scroll;
        ops.focusColumn(s, 'left');
        expect(computeLayout(s, WA, OPTS).scroll).toBe(s.scroll);
        ops.focusColumn(s, 'left');
        expect(computeLayout(s, WA, OPTS).scroll).toBe(0);
    });

    it('pulls the scroll back when columns are removed', () => {
        const s = stripOf([0.5, 0.5, 0.5]);
        s.scroll = computeLayout(s, WA, OPTS).scroll;
        ops.removeWindow(s, 3);
        expect(computeLayout(s, WA, OPTS).scroll).toBe(0);
    });

    it('center-focused always centers', () => {
        const s = stripOf([0.5]);
        const l = computeLayout(s, WA, {...OPTS, scrollPolicy: 'center-focused'});
        const r = l.tiles[0].rect;
        expect(r.x + r.width / 2).toBeCloseTo(8 + 1904 / 2, 0);
    });

    it('center-on-overflow centers only when it has to scroll', () => {
        const s = stripOf([0.5, 0.5, 0.5], 1);
        const o = {...OPTS, scrollPolicy: 'center-on-overflow' as const};
        expect(computeLayout(s, WA, o).scroll).toBe(0);
        s.focusedCol = 2;
        const l = computeLayout(s, WA, o);
        // Can't center the last column without empty space; clamped to the end.
        expect(l.scroll).toBe(l.totalWidth - 1904);
    });

    it('centering a column on request ignores edge clamping', () => {
        const s = stripOf([0.5]);
        const l = computeLayout(s, WA, {...OPTS, centerFocused: true, noEdgeClamp: true});
        expect(l.tiles[0].rect.x).toBe(8 + Math.round((1904 - 948) / 2));
    });

    it('maximized column takes the full width and is fully shown', () => {
        const s = stripOf([0.5, 0.5, 0.5], 1);
        s.columns[1].maximized = true;
        const l = computeLayout(s, WA, OPTS);
        expect(l.tiles[1].rect).toMatchObject({x: 8, width: 1904});
    });
});

describe('placeWindow (off-screen handling)', () => {
    const MON = {x: 0, y: 0, width: 1920, height: 1080};

    it('leaves on-screen windows alone', () => {
        const t = {x: 100, y: 40, width: 800, height: 1000};
        expect(placeWindow(t, MON, {left: false, right: false})).toMatchObject({frame: t, offsetX: 0, visible: true, parked: false, clip: null});
    });

    it('allows partial overhang when Mutter would accept it', () => {
        const t = {x: 1500, y: 40, width: 800, height: 1000};
        const p = placeWindow(t, MON, {left: false, right: false});
        expect(p.parked).toBe(false);
    });

    it('parks windows that are fully off-screen and hides them', () => {
        const t = {x: 2500, y: 40, width: 800, height: 1000};
        const p = placeWindow(t, MON, {left: false, right: false});
        expect(p.parked).toBe(true);
        expect(p.visible).toBe(false);
        expect(p.frame.x).toBe(1920 - 75);
        expect(p.frame.x + p.offsetX).toBe(2500);
    });

    it('keeps parked frames inside the monitor when a neighbor is on that side', () => {
        const t = {x: 1800, y: 40, width: 800, height: 1000};
        const p = placeWindow(t, MON, {left: false, right: true});
        expect(p.parked).toBe(true);
        expect(p.frame.x + p.frame.width).toBe(1920);
        expect(p.frame.x + p.offsetX).toBe(1800);
        // Partly visible: shown, but clipped to this monitor.
        expect(p.visible).toBe(true);
        expect(p.clip).toEqual({x: 0, y: 0, width: 120, height: 1000});
    });

    it('parks to the left as well', () => {
        const t = {x: -2000, y: 40, width: 800, height: 1000};
        const p = placeWindow(t, MON, {left: false, right: false});
        expect(p.frame.x + p.frame.width).toBe(75);
        expect(p.visible).toBe(false);
    });
});

describe('dropTargetAt', () => {
    it('finds gaps, edges and tiles', () => {
        const s = stripOf([0.5, 0.5]);
        const l = computeLayout(s, WA, OPTS);
        const c0 = l.tiles[0].rect;
        expect(dropTargetAt(l, c0.x + 5, 500)).toEqual({kind: 'column', index: 0});
        expect(dropTargetAt(l, c0.x + c0.width / 2, 100)).toEqual({kind: 'tile', col: 0, row: 0});
        expect(dropTargetAt(l, c0.x + c0.width / 2, 1000)).toEqual({kind: 'tile', col: 0, row: 1});
        expect(dropTargetAt(l, c0.x + c0.width - 5, 500)).toEqual({kind: 'column', index: 1});
        expect(dropTargetAt(l, 1919, 500)).toEqual({kind: 'column', index: 2});
    });
});
