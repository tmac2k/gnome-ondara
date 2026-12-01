import {describe, expect, it} from 'vitest';

import {appendMissing, normalizeAccel, removeAdded, sameAccel, withoutAccels} from '../src/core/accel.js';
import {deserializeStrip, serializeStrip, createStrip, focusedWindow} from '../src/core/model.js';
import * as ops from '../src/core/ops.js';
import {DEFAULT_FLOAT_RULES, isClipboardHelper, matchRules, parsePresets, parseRules, parseWidth} from '../src/core/rules.js';

describe('clipboard helper windows', () => {
    it("recognizes wl-copy's and wl-paste's focus window", () => {
        expect(isClipboardHelper(['wl-clipboard'])).toBe(true);
        expect(isClipboardHelper(['com.mitchellh.ghostty', 'wl-clipboard'])).toBe(true);
        expect(isClipboardHelper(['com.mitchellh.ghostty'])).toBe(false);
        expect(isClipboardHelper([])).toBe(false);
    });
});

describe('float rules', () => {
    it('floats the calculator and PiP by default', () => {
        expect(matchRules(DEFAULT_FLOAT_RULES, {appIds: ['org.gnome.Calculator'], title: 'Calculator'}).action).toBe('float');
        expect(matchRules(DEFAULT_FLOAT_RULES, {appIds: ['firefox'], title: 'Picture-in-Picture'}).action).toBe('float');
        expect(matchRules(DEFAULT_FLOAT_RULES, {appIds: ['firefox'], title: 'Mozilla Firefox'}).action).toBeNull();
    });

    it('requires both app and title when both are given', () => {
        const rules = [{app: '^code$', title: 'Settings', action: 'float' as const}];
        expect(matchRules(rules, {appIds: ['code'], title: 'Settings'}).action).toBe('float');
        expect(matchRules(rules, {appIds: ['code'], title: 'main.ts'}).action).toBeNull();
    });

    it('returns tile rules with widths', () => {
        const rules = [{app: 'kitty', action: 'tile' as const, width: '800px'}];
        expect(matchRules(rules, {appIds: ['kitty'], title: ''})).toEqual({action: 'tile', width: '800px'});
    });

    it('ignores invalid regexes instead of throwing', () => {
        expect(matchRules([{app: '([', action: 'float'}], {appIds: ['x'], title: ''}).action).toBeNull();
    });

    it('parses JSON and falls back to defaults on garbage', () => {
        expect(parseRules('nope')).toBe(DEFAULT_FLOAT_RULES);
        expect(parseRules('[{"app":"a","action":"tile"}]')).toEqual([{app: 'a', title: undefined, action: 'tile', width: undefined}]);
    });
});

describe('width specs', () => {
    it('parses fractions, percentages and pixels', () => {
        expect(parseWidth('0.5', 1000)).toBe(0.5);
        expect(parseWidth('50%', 1000)).toBe(0.5);
        expect(parseWidth('500px', 1000)).toBe(0.5);
        expect(parseWidth('500px', 1000, 8)).toBeCloseTo(508 / 1008);
        expect(parseWidth('bogus', 1000)).toBeNull();
        expect(parseWidth('3', 1000)).toBe(1);
    });

    it('parses presets', () => {
        expect(parsePresets(['0.333', '0.5', '0.667', '1.0'])).toEqual([0.333, 0.5, 0.667, 1]);
        expect(parsePresets([])).toHaveLength(4);
    });
});

describe('accelerators', () => {
    it('normalizes modifier spellings and order', () => {
        expect(normalizeAccel('<Ctrl><Super>Left')).toBe(normalizeAccel('<Super><Control>left'));
        expect(sameAccel('<Primary>x', '<Control>X')).toBe(true);
        expect(sameAccel('<Super>Left', '<Super><Shift>Left')).toBe(false);
    });

    it('removes only our accelerators from a conflicting key', () => {
        expect(withoutAccels(['<Super>Left', '<Alt>F7'], ['<Super>Left'])).toEqual(['<Alt>F7']);
        expect(withoutAccels(['<Alt>F7'], ['<Super>Left'])).toBeNull();
    });

    it('appends workspace keys only when missing and removes only what it added', () => {
        const user = ['<Super>Page_Down', '<Control><Super>Right'];
        const r = appendMissing(user, ['<Control><Super>Right']);
        expect(r.added).toEqual([]);
        const r2 = appendMissing(['<Super>Page_Down'], ['<Control><Super>Right']);
        expect(r2.values).toEqual(['<Super>Page_Down', '<Control><Super>Right']);
        expect(removeAdded(r2.values, r2.added)).toEqual(['<Super>Page_Down']);
    });
});

describe('serialization', () => {
    it('round-trips and drops windows that no longer exist', () => {
        const s = createStrip();
        ops.insertWindow(s, 1, 0.5);
        ops.insertWindow(s, 2, 0.333);
        ops.moveTuck(s, 'left');
        ops.insertWindow(s, 3, 1);
        ops.focusWindow(s, 2);
        const data = JSON.parse(JSON.stringify(serializeStrip(s)));
        const back = deserializeStrip(data, () => true);
        expect(back.columns.map(c => c.tiles.map(t => t.id))).toEqual([[1, 2], [3]]);
        expect(focusedWindow(back)).toBe(2);

        const pruned = deserializeStrip(data, id => id !== 2);
        expect(pruned.columns.map(c => c.tiles.map(t => t.id))).toEqual([[1], [3]]);
        expect(pruned.columns[1].width).toBe(1);
    });
});
