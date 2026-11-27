import {describe, expect, it} from 'vitest';

import {allWindows, createStrip, focusedWindow, type Strip} from '../src/core/model.js';
import * as ops from '../src/core/ops.js';

/** Build a strip from a compact description: [[1], [2, 3]] -> two columns. */
function strip(cols: number[][], focus?: number): Strip {
    const s = createStrip();
    for (const c of cols) {
        s.columns.push({tiles: c.map(id => ({id, weight: 1})), width: 0.5, focusedRow: 0, maximized: false});
    }
    s.focusedCol = cols.length ? cols.length - 1 : -1;
    if (focus !== undefined)
        ops.focusWindow(s, focus);
    return s;
}

function shape(s: Strip): number[][] {
    return s.columns.map(c => c.tiles.map(t => t.id));
}

describe('insert / remove', () => {
    it('opens new windows right of the focused column and focuses them', () => {
        const s = strip([[1], [2], [3]], 1);
        ops.insertWindow(s, 9, 0.5);
        expect(shape(s)).toEqual([[1], [9], [2], [3]]);
        expect(focusedWindow(s)).toBe(9);
    });

    it('can insert at the end', () => {
        const s = strip([[1], [2]], 1);
        ops.insertWindow(s, 9, 0.5, 'end');
        expect(shape(s)).toEqual([[1], [2], [9]]);
    });

    it('inserting without focus keeps the focused window', () => {
        const s = strip([[1], [2]], 2);
        ops.insertColumnAt(s, 9, 0.5, 0, false);
        expect(shape(s)).toEqual([[9], [1], [2]]);
        expect(focusedWindow(s)).toBe(2);
    });

    it('focus goes to the same-column neighbor first', () => {
        const s = strip([[1], [2, 3], [4]], 3);
        ops.removeWindow(s, 3);
        expect(shape(s)).toEqual([[1], [2], [4]]);
        expect(focusedWindow(s)).toBe(2);
    });

    it('then to the column on the left', () => {
        const s = strip([[1], [2], [3]], 2);
        ops.removeWindow(s, 2);
        expect(focusedWindow(s)).toBe(1);
    });

    it('then to the column on the right', () => {
        const s = strip([[1], [2]], 1);
        ops.removeWindow(s, 1);
        expect(focusedWindow(s)).toBe(2);
    });

    it('removing an unfocused column keeps focus on the same window', () => {
        const s = strip([[1], [2], [3]], 3);
        ops.removeWindow(s, 1);
        expect(focusedWindow(s)).toBe(3);
    });

    it('empty strip after removing the last window', () => {
        const s = strip([[1]], 1);
        ops.removeWindow(s, 1);
        expect(s.columns).toEqual([]);
        expect(s.focusedCol).toBe(-1);
        expect(focusedWindow(s)).toBeNull();
    });
});

describe('focus', () => {
    it('moves between columns and remembers the row', () => {
        const s = strip([[1, 2], [3]], 2);
        ops.focusColumn(s, 'right');
        expect(focusedWindow(s)).toBe(3);
        ops.focusColumn(s, 'left');
        expect(focusedWindow(s)).toBe(2);
    });

    it('is a no-op at the edge unless wrapping', () => {
        const s = strip([[1], [2]], 2);
        expect(ops.focusColumn(s, 'right')).toBe(false);
        expect(ops.focusColumn(s, 'right', true)).toBe(true);
        expect(focusedWindow(s)).toBe(1);
    });

    it('moves up and down within a column', () => {
        const s = strip([[1, 2, 3]], 1);
        expect(ops.focusTile(s, 'up')).toBe(false);
        ops.focusTile(s, 'down');
        ops.focusTile(s, 'down');
        expect(focusedWindow(s)).toBe(3);
        expect(ops.focusTile(s, 'down')).toBe(false);
        expect(ops.focusTile(s, 'down', true)).toBe(true);
        expect(focusedWindow(s)).toBe(1);
    });

    it('jumps to first and last', () => {
        const s = strip([[1], [2], [3]], 2);
        ops.focusEdgeColumn(s, 'first');
        expect(focusedWindow(s)).toBe(1);
        ops.focusEdgeColumn(s, 'last');
        expect(focusedWindow(s)).toBe(3);
    });
});

describe('tuck (§4.3, §4.4 walkthrough)', () => {
    it('follows the spec walkthrough exactly', () => {
        // Start: [A] [B] [C*]
        const A = 1, B = 2, C = 3;
        const s = strip([[A], [B], [C]], C);

        ops.moveTuck(s, 'left'); // [A] [B / C*]
        expect(shape(s)).toEqual([[A], [B, C]]);
        expect(focusedWindow(s)).toBe(C);

        ops.moveTuck(s, 'left'); // [A] [C*] [B]
        expect(shape(s)).toEqual([[A], [C], [B]]);
        expect(focusedWindow(s)).toBe(C);

        ops.moveTuck(s, 'left'); // [A / C*] [B]
        expect(shape(s)).toEqual([[A, C], [B]]);
        expect(focusedWindow(s)).toBe(C);

        ops.moveTile(s, 'up'); // [C* / A] [B]
        expect(shape(s)).toEqual([[C, A], [B]]);
        expect(focusedWindow(s)).toBe(C);

        ops.moveTuck(s, 'right'); // [A] [C*] [B]
        expect(shape(s)).toEqual([[A], [C], [B]]);
        expect(focusedWindow(s)).toBe(C);
    });

    it('is a no-op for a lone window in the first column', () => {
        const s = strip([[1], [2]], 1);
        expect(ops.moveTuck(s, 'left')).toBe(false);
        expect(shape(s)).toEqual([[1], [2]]);
    });

    it('expels left from a stacked first column', () => {
        const s = strip([[1, 2]], 2);
        expect(ops.moveTuck(s, 'left')).toBe(true);
        expect(shape(s)).toEqual([[2], [1]]);
        expect(focusedWindow(s)).toBe(2);
    });

    it('can consume at the same row', () => {
        const s = strip([[1, 2, 3], [4]], 4);
        ops.moveTuck(s, 'left', {consumeAtSameRow: true});
        expect(shape(s)).toEqual([[4, 1, 2, 3]]);
        expect(focusedWindow(s)).toBe(4);
    });

    it('walks a window through the whole strip by repeating one key', () => {
        const s = strip([[1], [2], [3], [4]], 4);
        const seen: string[] = [];
        while (ops.moveTuck(s, 'left'))
            seen.push(JSON.stringify(shape(s)));
        expect(shape(s)).toEqual([[4], [1], [2], [3]]);
        expect(seen.length).toBe(6);
        expect(allWindows(s).sort()).toEqual([1, 2, 3, 4]);
    });
});

describe('swap mode', () => {
    it('swaps whole columns', () => {
        const s = strip([[1, 2], [3]], 3);
        ops.moveSwap(s, 'left');
        expect(shape(s)).toEqual([[3], [1, 2]]);
        expect(focusedWindow(s)).toBe(3);
        expect(ops.moveSwap(s, 'left')).toBe(false);
    });
});

describe('resizing', () => {
    it('grows and shrinks the column, clamped', () => {
        const s = strip([[1]], 1);
        ops.resizeColumn(s, 0.1);
        expect(s.columns[0].width).toBeCloseTo(0.6);
        for (let i = 0; i < 10; i++)
            ops.resizeColumn(s, 0.1);
        expect(s.columns[0].width).toBe(1);
        for (let i = 0; i < 20; i++)
            ops.resizeColumn(s, -0.1);
        expect(s.columns[0].width).toBeCloseTo(0.05);
    });

    it('shrinking a maximized column starts from full width', () => {
        const s = strip([[1]], 1);
        ops.toggleMaximizeColumn(s);
        ops.resizeColumn(s, -0.1);
        expect(s.columns[0].maximized).toBe(false);
        expect(s.columns[0].width).toBeCloseTo(0.9);
    });

    it('cycles width presets', () => {
        const s = strip([[1]], 1);
        const presets = [1 / 3, 0.5, 2 / 3, 1];
        ops.cycleWidthPreset(s, presets);
        expect(s.columns[0].width).toBeCloseTo(2 / 3);
        ops.cycleWidthPreset(s, presets);
        expect(s.columns[0].width).toBe(1);
        ops.cycleWidthPreset(s, presets);
        expect(s.columns[0].width).toBeCloseTo(1 / 3);
    });

    it('resizes tile heights and the others absorb the difference', () => {
        const s = strip([[1, 2, 3]], 1);
        ops.resizeTileHeight(s, 0.2);
        const w = s.columns[0].tiles.map(t => t.weight);
        expect(w.reduce((a, b) => a + b)).toBeCloseTo(1);
        expect(w[0]).toBeCloseTo(1 / 3 + 0.2);
        expect(w[1]).toBeCloseTo(w[2]);
    });

    it('tile height respects a minimum share', () => {
        const s = strip([[1, 2]], 1);
        for (let i = 0; i < 20; i++)
            ops.resizeTileHeight(s, 0.1);
        const w = s.columns[0].tiles.map(t => t.weight);
        expect(w[1]).toBeGreaterThanOrEqual(0.099);
        expect(ops.resizeTileHeight(strip([[1]], 1), 0.1)).toBe(false);
    });

    it('reset restores width and equal heights', () => {
        const s = strip([[1, 2]], 1);
        ops.resizeTileHeight(s, 0.2);
        ops.resizeColumn(s, 0.2);
        ops.resetColumn(s, 0.5);
        expect(s.columns[0].width).toBe(0.5);
        expect(s.columns[0].tiles.every(t => t.weight === 1)).toBe(true);
    });
});

describe('drag and drop inserts', () => {
    it('inserts a tile into a column', () => {
        const s = strip([[1], [2]], 1);
        ops.insertTileAt(s, 9, 1, 0);
        expect(shape(s)).toEqual([[1], [9, 2]]);
        expect(focusedWindow(s)).toBe(9);
    });
});

describe('appendStrip', () => {
    it('moves columns onto another strip in order', () => {
        const a = strip([[1]], 1);
        const b = strip([[2], [3]], 2);
        ops.appendStrip(a, b);
        expect(shape(a)).toEqual([[1], [2], [3]]);
        expect(b.columns).toEqual([]);
        expect(focusedWindow(a)).toBe(1);
    });
});
