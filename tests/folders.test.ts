import {describe, expect, it} from 'vitest';

import {ADWAITA_FOLDER_BLUES, folderColors, folderThemeName, recolorSvg} from '../src/core/folders.js';
import {hsl} from '../src/core/menu/palette.js';

describe('folderColors', () => {
    it('leaves Adwaita\'s blue folders as they are for Adwaita\'s blue', () => {
        const colors = folderColors('#62a0ea');
        for (const blue of ADWAITA_FOLDER_BLUES)
            expect(Math.abs(parseInt(colors[blue].slice(1), 16) - parseInt(blue.slice(1), 16))).toBeLessThan(0x020202);
    });

    it('moves every shade to the accent\'s hue', () => {
        const colors = folderColors('#e62d42');
        for (const blue of ADWAITA_FOLDER_BLUES) {
            const h = hsl(colors[blue]).h;
            expect(Math.min(Math.abs(h - hsl('#e62d42').h), 360 - Math.abs(h - hsl('#e62d42').h))).toBeLessThan(3);
        }
    });

    it('keeps the shades\' order of lightness', () => {
        const colors = folderColors('#a6e3a1');
        const order = (cs: string[]) => [...cs].sort((a, b) => hsl(a).l - hsl(b).l);
        expect(order(ADWAITA_FOLDER_BLUES.map(b => colors[b]))).toEqual(order([...ADWAITA_FOLDER_BLUES]).map(b => colors[b]));
    });

    it('keeps near-white and near-black accents visible', () => {
        for (const accent of ['#ffffff', '#000000']) {
            const l = hsl(folderColors(accent)['#62a0ea']).l;
            expect(l).toBeGreaterThan(0.3);
            expect(l).toBeLessThan(0.8);
        }
    });
});

describe('recolorSvg', () => {
    it('swaps only the folder blues', () => {
        const svg = '<stop stop-color="#62A0EA"/><path fill="#77767b"/>';
        expect(recolorSvg(svg, {'#62a0ea': '#ff0000'})).toBe('<stop stop-color="#ff0000"/><path fill="#77767b"/>');
    });
});

describe('folderThemeName', () => {
    it('names the theme after the accent', () => {
        expect(folderThemeName('#E62D42')).toBe('Ondara-Folders-e62d42');
    });
});
