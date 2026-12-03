import {describe, expect, it} from 'vitest';

import {formatAccel, formatAccels} from '../src/core/menu/keys.js';
import {Catalog, Categories, MenuModel, ROOT, type MenuItem} from '../src/core/menu/model.js';
import {
    allPalettes, fillPalette, menuColors, mix, nearestGnomeAccent, paletteById, parseGradient, RENAMED_THEMES,
} from '../src/core/menu/palette.js';
import {SearchIndex, Tier, words} from '../src/core/menu/search.js';
import {boost, emptyUsage, frecency, recordRun, sanitizeUsage} from '../src/core/menu/usage.js';

const app = (title: string, extra: Partial<MenuItem> = {}): MenuItem =>
    ({id: `app:${title}`, title, kind: 'app', parent: Categories.apps, run: () => {}, ...extra});

describe('search', () => {
    const titles = ['Visual Studio Code', 'Files', 'Firefox', 'Text Editor', 'GNOME Settings', 'VSCodium'];
    const index = new SearchIndex(titles.map(t => ({title: t, kind: 'app' as const})));
    const top = (q: string) => titles[index.search(q)[0]?.index ?? -1];

    it('ranks exact, then prefix, then word starts', () => {
        expect(top('files')).toBe('Files');
        expect(top('fir')).toBe('Firefox');
        expect(top('code')).toBe('Visual Studio Code');
    });

    it('matches initials and fuzzy subsequences', () => {
        expect(index.search('vsc')[0].tier).toBeGreaterThanOrEqual(Tier.Acronym);
        expect(top('txed')).toBe('Text Editor');
    });

    it('splits words at case changes', () => {
        expect(words('VSCodium').starts).toEqual([0, 2]);
        expect(words('gitHub').starts).toEqual([0, 3]);
    });

    it('folds accents and case', () => {
        const i = new SearchIndex([{title: 'Rosé Pine', kind: 'action'}]);
        expect(i.search('rose')[0].tier).toBe(Tier.Prefix);
    });

    it('boosts reorder within a tier only', () => {
        const i = new SearchIndex([{title: 'Firefox', kind: 'app'}, {title: 'Firewall', kind: 'app'}]);
        expect(i.search('fire', {boost: n => (n === 1 ? 50 : 0)})[0].index).toBe(1);
        expect(i.search('firefox', {boost: n => (n === 1 ? 99 : 0)})[0].index).toBe(0);
    });
});

describe('usage', () => {
    it('grows frecency with use and decays with age', () => {
        const u = emptyUsage();
        recordRun(u, 'a', 'fi', 1000);
        recordRun(u, 'a', 'fi', 1000);
        expect(frecency(u, 'a', 1000)).toBeGreaterThan(0);
        expect(frecency(u, 'a', 1000 + 86400 * 60)).toBeLessThan(frecency(u, 'a', 1000));
        expect(boost(u, 'a', 'fi', 1000)).toBeGreaterThan(boost(u, 'a', 'other', 1000));
    });

    it('sanitizes garbage', () => {
        expect(sanitizeUsage('nope')).toEqual(emptyUsage());
        expect(sanitizeUsage({records: {a: {count: 'x'}}, favorites: [1, 'b']})).toEqual({records: {}, picks: {}, favorites: ['b']});
    });
});

describe('catalog and model', () => {
    let ran: string[] = [];
    const items = (): MenuItem[] => [
        {id: Categories.apps, title: 'Apps', kind: 'category', parent: ROOT, order: 0},
        {id: Categories.system, title: 'System', kind: 'category', parent: ROOT, order: 6},
        {id: Categories.about, title: 'About', kind: 'category', parent: ROOT, order: 5},
        app('Firefox', {run: () => ran.push('firefox'), actions: [{id: 'quit', title: 'Quit', confirm: 'Quit Firefox?', run: () => ran.push('quit')}]}),
        app('Files'),
        {id: 'sys:heading', title: 'Power', kind: 'info', parent: Categories.system, heading: true, order: 0},
        {id: 'sys:lock', title: 'Lock Screen', kind: 'action', parent: Categories.system, order: 1, run: () => ran.push('lock')},
        {id: 'sys:off', title: 'Shut Down…', kind: 'action', parent: Categories.system, order: 2, confirm: 'Shut down?', run: () => ran.push('off')},
    ];
    const model = () => {
        ran = [];
        return new MenuModel(new Catalog(items()), emptyUsage(), () => 1000);
    };
    const titles = (m: MenuModel) => m.rows.map(r => (r.type === 'item' ? r.item.title : r.type === 'action' ? r.action.title : r.label));

    it('puts rows made from the query above the results, without remembering them', () => {
        ran = [];
        const typed: MenuItem = {id: 'typed', title: 'Typed Row', kind: 'action', parent: Categories.system, run: () => ran.push('typed')};
        const m = new MenuModel(new Catalog(items(), text => (text.startsWith('http') ? [typed] : [])), emptyUsage(), () => 1000);
        m.setQuery('lock');
        expect(titles(m)).toEqual(['Lock Screen']);
        m.setQuery('https://x');
        expect(titles(m)[0]).toBe('Typed Row');
        m.toggleActions();
        expect(m.mode).toBe('list');
        const effect = m.activate();
        expect(effect.kind).toBe('run');
        if (effect.kind === 'run')
            effect.run();
        expect(ran).toEqual(['typed']);
        expect(JSON.stringify(m.usage)).not.toContain('typed');
    });

    it('drops empty categories and sorts by order', () => {
        expect(titles(model())).toEqual(['Apps', 'System']);
    });

    it('opens categories, skips headings, and goes back', () => {
        const m = model();
        m.select(1);
        m.activate();
        expect(m.breadcrumb).toEqual(['System']);
        expect(m.selectedItem?.id).toBe('sys:lock');
        m.move(-1);
        expect(m.selectedItem?.id).toBe('sys:off');
        m.move(1);
        expect(m.selectedItem?.id).toBe('sys:lock');
        expect(m.back()).toBe(true);
        expect(m.selectedItem?.id).toBe(Categories.system);
    });

    it('wraps arrow movement around the ends', () => {
        const m = model();
        m.first();
        expect(titles(m)[m.selection]).toBe('Apps');
        m.move(-1);
        expect(titles(m)[m.selection]).toBe('System');
        m.move(1);
        expect(titles(m)[m.selection]).toBe('Apps');
    });

    it('runs, records usage, and closes', () => {
        const m = model();
        m.setQuery('fire');
        const effect = m.activate();
        expect(effect.kind).toBe('run');
        if (effect.kind === 'run')
            effect.run();
        expect(ran).toEqual(['firefox']);
        expect(m.usage.records['app:Firefox'].count).toBe(1);
    });

    it('confirms before dangerous items, and Esc cancels', () => {
        const m = model();
        m.setQuery('shut');
        expect(m.activate().kind).toBe('none');
        expect(m.mode).toBe('confirm');
        expect(m.escape().kind).toBe('none');
        expect(m.mode).toBe('list');
        m.activate();
        const effect = m.activate();
        expect(effect.kind).toBe('run');
    });

    it('shows actions with Tab and a favorite toggle', () => {
        const m = model();
        m.setQuery('firefox');
        m.toggleActions();
        expect(titles(m)).toEqual(['Quit', 'Add to Favorites']);
        m.select(1);
        m.activate();
        expect(m.usage.favorites).toEqual(['app:Firefox']);
        m.setQuery('');
        expect(titles(m)[0]).toBe('Firefox');
    });

    it('confirms secondary actions', () => {
        const m = model();
        m.setQuery('firefox');
        m.toggleActions();
        m.activate();
        expect(titles(m)).toEqual(['Quit Firefox?', 'Cancel']);
        const effect = m.activate();
        if (effect.kind === 'run')
            effect.run();
        expect(ran).toEqual(['quit']);
    });

    it('scopes with prefixes and falls back to a global search', () => {
        const m = model();
        m.setQuery('@');
        expect(titles(m)).toEqual(['Files', 'Firefox']);
        m.setQuery('!lock');
        expect(titles(m)).toEqual(['Lock Screen']);
        m.setQuery('');
        m.reset(Categories.system);
        m.setQuery('files');
        expect(m.globalFallback).toBe(true);
        expect(titles(m)).toEqual(['Files']);
    });

    it('escape cascades: search, back, close', () => {
        const m = model();
        m.reset(Categories.system);
        m.setQuery('lo');
        expect(m.escape().kind).toBe('none');
        expect(m.query).toBe('');
        expect(m.escape().kind).toBe('none');
        expect(m.path).toEqual([]);
        expect(m.escape().kind).toBe('close');
    });
});

describe('palettes', () => {
    it('ships the bundled themes', () => {
        expect(allPalettes().map(p => p.id).sort()).toEqual([
            'ayu-mirage', 'catppuccin', 'catppuccin-latte', 'dark', 'dracula', 'everforest',
            'everforest-light', 'flexoki-light', 'github-dark', 'github-light', 'glacier', 'gruvbox',
            'gruvbox-light', 'hackerman', 'kanagawa', 'kanagawa-lotus', 'monokai-pro', 'neon', 'night-owl',
            'night-shift', 'nightfox', 'nord', 'one-dark', 'one-light', 'palenight', 'rose-pine',
            'solaris-dark', 'solaris-light', 'solarized-dark', 'solarized-light',
            'tokyo-night', 'tokyo-night-day', 'white',
        ]);
    });

    it('renames themes to ids that exist, from ids that no longer do', () => {
        for (const [from, to] of Object.entries(RENAMED_THEMES)) {
            expect(paletteById(from)).toBeNull();
            expect(paletteById(to)).not.toBeNull();
        }
    });

    it('fills missing colors like palette.awk', () => {
        const p = fillPalette({id: 'x', name: 'X', values: {background: '#000000', foreground: '#ffffff'}});
        expect(p.mode).toBe('dark');
        expect(p.colors.lighter_background).toBe(mix('#000000', '#ffffff', 0.08));
        expect(p.colors.accent).toBe('#61afef');
        expect(p.border).toEqual(['#61afef']);
    });

    it('makes ANSI black readable text on light themes', () => {
        // htop's Light Terminal scheme draws its process list in ANSI black.
        for (const id of ['rose-pine', 'solaris-light', 'catppuccin-latte', 'white', 'github-light', 'solarized-light', 'flexoki-light']) {
            const c = paletteById(id)!.colors;
            expect(c.color0, id).toBe(c.foreground);
        }
        expect(paletteById('solaris-dark')!.colors.color0).toBe(paletteById('solaris-dark')!.colors.background);
    });

    it('maps neon onto the menu template', () => {
        const c = menuColors(paletteById('neon')!);
        expect(c.background).toBe('#000000');
        expect(c.accent).toBe('#ba5aff');
        expect(c.selectionBackground).toBe('#2f2f2f');
        expect(c.border).toEqual(['#ba5aff', '#5ac8ff']);
    });

    it('parses Hyprland gradients', () => {
        expect(parseGradient('rgba(d563feee) rgba(21e4f8ee) 45deg')).toEqual(['#d563fe', '#21e4f8']);
        expect(parseGradient('#123456')).toEqual(['#123456']);
    });

    it('picks the nearest GNOME accent', () => {
        expect(nearestGnomeAccent('#ba5aff')).toBe('purple');
        expect(nearestGnomeAccent('#89b4fa')).toBe('blue');
        expect(nearestGnomeAccent('#8c8c8c')).toBe('slate');
    });
});

describe('key labels', () => {
    it('formats accelerators', () => {
        expect(formatAccel('<Super><Shift>f')).toBe('Super Shift F');
        expect(formatAccel('<Control><Super>Left')).toBe('Super Ctrl ←');
        expect(formatAccel('<Super>space')).toBe('Super Space');
        expect(formatAccels([])).toBe('');
    });
});
