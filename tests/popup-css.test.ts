import {describe, expect, it} from 'vitest';

import {allPalettes, paletteById} from '../src/core/menu/palette.js';
import {panelCss, popupCss} from '../src/core/menu/popup-css.js';

describe('popupCss', () => {
    it('uses the theme background and accent, not GNOME\'s', () => {
        const p = paletteById('hackerman')!;
        const css = popupCss(p);
        expect(css).toContain(`background-color: ${p.colors.background} !important`);
        expect(css).toContain(`background-color: ${p.colors.accent} !important`);
        expect(css).toContain(`-barlevel-active-background-color: ${p.colors.accent}`);
        expect(css).not.toContain('-st-accent-color');
    });

    it('scopes every rule to Ondara\'s popups', () => {
        for (const p of allPalettes()) {
            const css = popupCss(p).replace(/\/\*[\s\S]*?\*\//g, '');
            for (const block of css.split('}').map(b => b.trim()).filter(Boolean)) {
                const selectors = block.split('{')[0].split(',').map(x => x.trim());
                for (const sel of selectors)
                    expect(sel.startsWith('.ondara-popup ')).toBe(true);
            }
            expect(css).not.toMatch(/undefined|NaN/);
        }
    });

    it('puts dark text on a light accent', () => {
        const p = paletteById('hackerman')!;
        expect(popupCss(p)).toContain(`color: ${p.colors.background} !important;\n  background-color: ${p.colors.accent}`);
    });
});

describe('panelCss', () => {
    it('gives a light theme\'s top bar the theme background', () => {
        const p = paletteById('rose-pine')!;
        expect(panelCss(p)).toBe(`#panel.ondara-light-panel {\n  background-color: ${p.colors.background};\n}\n`);
    });

    it('leaves a dark theme\'s top bar to GNOME', () => {
        for (const p of allPalettes().filter(x => x.mode !== 'light'))
            expect(panelCss(p)).toBe('');
    });
});
