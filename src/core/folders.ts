// Folder icons in the theme's accent. Adwaita draws its folders with five fixed
// blues; Ondara copies those icons into a small icon theme of its own with each
// blue moved to the accent's hue, keeping how light and how saturated each
// shade is next to the others.

import {fromHsl, hsl, parseHex} from './menu/palette.js';

/** The blue Adwaita's folders are built around. */
const BASE = '#62a0ea';

/** Every color Adwaita's folder icons use for the folder itself. */
export const ADWAITA_FOLDER_BLUES = ['#62a0ea', '#438de6', '#afd4ff', '#c0d5ea', '#a4caee'] as const;

/** Adwaita's icons that are a folder, by file name (without .svg). */
export const FOLDER_ICONS = [
    'folder', 'folder-documents', 'folder-download', 'folder-drag-accept', 'folder-music',
    'folder-pictures', 'folder-publicshare', 'folder-remote', 'folder-templates', 'folder-videos',
    'user-home', 'user-desktop',
] as const;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Each of Adwaita's folder blues -> its counterpart for `accent`. */
export function folderColors(accent: string): Record<string, string> {
    const base = hsl(BASE);
    const a = hsl(parseHex(accent) ? accent : BASE);
    // Keep folders readable on both light and dark backgrounds, even for a
    // near-white or near-black accent.
    const lightness = clamp(a.l, 0.4, 0.7);
    const out: Record<string, string> = {};
    for (const blue of ADWAITA_FOLDER_BLUES) {
        const c = hsl(blue);
        out[blue] = fromHsl(a.h, clamp(c.s * (a.s / base.s), 0, 1), clamp(c.l + lightness - base.l, 0.05, 0.95));
    }
    return out;
}

/** An Adwaita folder SVG with its blues swapped for `colors`. */
export function recolorSvg(svg: string, colors: Record<string, string>): string {
    return svg.replace(/#[0-9a-f]{6}\b/gi, m => colors[m.toLowerCase()] ?? m);
}

/** The icon theme's folder name for `accent`: a new name per color, so apps notice the change. */
export function folderThemeName(accent: string): string {
    const c = parseHex(accent) ? accent : BASE;
    return `Ondara-Folders-${c.replace(/^#/, '').slice(0, 6).toLowerCase()}`;
}

export const FOLDER_THEME_PREFIX = 'Ondara-Folders-';

/** index.theme for the generated theme; everything but the folders comes from Adwaita. */
export function folderIndexTheme(): string {
    return [
        '[Icon Theme]',
        'Name=Ondara Folders',
        'Comment=Adwaita with folders in the Ondara theme\'s accent',
        'Inherits=Adwaita,AdwaitaLegacy,hicolor',
        'Hidden=true',
        'Directories=scalable/places',
        '',
        '[scalable/places]',
        'Context=Places',
        'Size=128',
        'MinSize=8',
        'MaxSize=512',
        'Type=Scalable',
        '',
    ].join('\n');
}
