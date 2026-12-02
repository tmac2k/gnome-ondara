// Kadomo palettes (pure). Fills in the colors a theme leaves out the same way
// Kadomo's theme manager does (kadomo-theme-manager/lib/palette.awk), and maps
// a palette onto the menu, the focus border, and GNOME's own settings.

import {KADOMO_THEMES, type RawTheme} from './themes-data.js';
import {ONDARA_THEMES} from './ondara-themes.js';

export type Mode = 'dark' | 'light';

export interface Palette {
    id: string;
    name: string;
    mode: Mode;
    /** Every color key, filled in. */
    colors: Record<string, string>;
    /** The active window border: one color, or a two-stop gradient. */
    border: string[];
}

/** The menu's color slots (Kadomo's themed/kadomo-menu.toml.tpl). */
export interface MenuColors {
    background: string;
    foreground: string;
    muted: string;
    accent: string;
    selectionBackground: string;
    selectionForeground: string;
    border: string[];
    separator: string;
    placeholder: string;
    caret: string;
    breadcrumb: string;
    hint: string;
    error: string;
    warning: string;
}

export const DEFAULT_THEME = 'tmac2k';

/** Theme ids that were renamed: old id -> new id. A saved setting with an old id moves to the new one. */
export const RENAMED_THEMES: Readonly<Record<string, string>> = {'mr-robot': 'night-shift', 'solaris': 'solaris-dark', 'sora': 'glacier'};

// ---------------------------------------------------------------- color math

interface RGB {r: number; g: number; b: number}

/** "#rgb", "#rrggbb", "#rrggbbaa" (alpha dropped). Null when it isn't one. */
export function parseHex(value: string): RGB | null {
    let h = value.trim().replace(/^#/, '');
    if (/^[0-9a-f]{3}$/i.test(h))
        h = h.split('').map(c => c + c).join('');
    if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(h))
        return null;
    return {
        r: parseInt(h.slice(0, 2), 16),
        g: parseInt(h.slice(2, 4), 16),
        b: parseInt(h.slice(4, 6), 16),
    };
}

function toHex({r, g, b}: RGB): string {
    const c = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0');
    return `#${c(r)}${c(g)}${c(b)}`;
}

/** `a` moved `t` of the way toward `b` (palette.awk's mix). */
export function mix(a: string, b: string, t: number): string {
    const x = parseHex(a), y = parseHex(b);
    if (!x || !y)
        return a;
    return toHex({r: x.r + (y.r - x.r) * t, g: x.g + (y.g - x.g) * t, b: x.b + (y.b - x.b) * t});
}

/** Relative luminance, 0..1. */
export function luminance(color: string): number {
    const c = parseHex(color);
    if (!c)
        return 0;
    const lin = (v: number) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
}

/** "#rrggbb" with an alpha, as CSS rgba(). */
export function withAlpha(color: string, alpha: number): string {
    const c = parseHex(color);
    if (!c)
        return color;
    return `rgba(${c.r}, ${c.g}, ${c.b}, ${alpha})`;
}

/**
 * The colors of a Hyprland-style gradient ("rgba(ba5affff) rgba(5ac8ffff) 45deg")
 * as #rrggbb, angle dropped. Plain colors come back as one stop.
 */
export function parseGradient(value: string | undefined): string[] {
    if (!value)
        return [];
    const stops: string[] = [];
    for (const token of value.trim().split(/\s+/)) {
        let m = token.match(/^rgba?\(([0-9a-f]{6})([0-9a-f]{2})?\)$/i);
        if (m) {
            stops.push(`#${m[1].toLowerCase()}`);
            continue;
        }
        m = token.match(/^0x[0-9a-f]{2}([0-9a-f]{6})$/i);
        if (m) {
            stops.push(`#${m[1].toLowerCase()}`);
            continue;
        }
        const hex = parseHex(token);
        if (hex)
            stops.push(toHex(hex));
    }
    return stops;
}

// ---------------------------------------------------------------- palettes

/** A theme's colors with everything it leaves out filled in (palette.awk's END block). */
export function fillPalette(raw: RawTheme): Palette {
    const v = raw.values;
    const P: Record<string, string> = {};
    const fill = (key: string, value: string) => {
        if (!(key in P))
            P[key] = value;
    };

    let bg = v.background ?? v.bg ?? '';
    let fg = v.foreground ?? v.fg ?? '';
    let mode = v.mode as Mode | undefined;
    if (mode !== 'dark' && mode !== 'light')
        mode = bg && luminance(bg) > 0.5 ? 'light' : 'dark';
    if (!bg)
        bg = mode === 'light' ? '#f5f5f5' : '#1a1a1a';
    if (!fg)
        fg = mode === 'light' ? '#303030' : '#d0d0d0';
    const toward = mode === 'light' ? '#000000' : '#ffffff';

    P.background = bg;
    P.foreground = fg;
    for (const [k, value] of Object.entries(v)) {
        if (k !== 'mode' && k !== 'hyprland_active_border' && k !== 'hyprland_inactive_border' && parseHex(value))
            P[k] = value.toLowerCase().slice(0, 7);
    }

    fill('dark_background', mix(bg, '#000000', 0.2));
    fill('darker_background', mix(bg, '#000000', 0.4));
    fill('lighter_background', mix(bg, fg, 0.08));
    fill('dark_foreground', mix(fg, bg, 0.4));
    fill('light_foreground', mix(fg, toward, 0.15));
    fill('bright_foreground', mix(fg, toward, 0.3));

    const ansi = ['red', 'green', 'yellow', 'blue', 'magenta', 'cyan'];
    const defaults = ['#e06c75', '#98c379', '#e5c07b', '#61afef', '#c678dd', '#56b6c2'];
    ansi.forEach((key, i) => {
        fill(key, P[`color${i + 1}`] ?? defaults[i]);
        fill(`bright_${key}`, P[`color${i + 9}`] ?? mix(P[key], toward, 0.15));
    });
    fill('orange', mix(P.red, P.yellow, 0.5));
    fill('accent', P.blue);
    // Semantic colors (the Starship prompt): success, failure, and changes.
    fill('success', P.green);
    fill('error', P.red);
    fill('warning', P.yellow);
    fill('selection', mix(bg, fg, 0.2));
    fill('muted', mix(bg, fg, 0.35));
    fill('inactive_border', P.lighter_background);
    fill('cursor', P.bright_foreground);
    fill('selection_background', P.selection);
    fill('selection_foreground', P.foreground);
    fill('comment', mix(bg, fg, 0.4));
    fill('shade', mix(bg, fg, 0.06));
    fill('dim_background', mix(bg, fg, 0.04));
    fill('line_highlight_border', mix(bg, fg, 0.3));
    fill('diff_background', mix(bg, P.blue, 0.1));
    // ANSI black is the background on dark themes, but light terminals treat it as
    // dark text (htop's Light Terminal scheme draws most of its text in it), so
    // there it is the foreground.
    const slots = [mode === 'light' ? 'foreground' : 'background', ...ansi, 'foreground', 'muted', ...ansi.map(k => `bright_${k}`), 'bright_foreground'];
    slots.forEach((key, i) => fill(`color${i}`, P[key]));

    const border = parseGradient(v.hyprland_active_border);
    return {
        id: raw.id,
        name: raw.name,
        mode,
        colors: P,
        border: border.length > 0 ? border.slice(0, 2) : [P.accent],
    };
}

const BUNDLED = new Map([...KADOMO_THEMES, ...ONDARA_THEMES].map(t => [t.id, fillPalette(t)]));
/** Themes imported at runtime (Omarchy's), by id. Never shadow a bundled theme. */
let IMPORTED = new Map<string, Palette>();

/** Replace the imported themes (adapters/imported-themes.ts reads them from disk). */
export function setImportedThemes(raws: RawTheme[]): void {
    IMPORTED = new Map(raws.filter(t => !BUNDLED.has(t.id)).map(t => [t.id, fillPalette(t)]));
}

/** The themes that ship with Ondara, in name order. */
export function bundledPalettes(): Palette[] {
    return [...BUNDLED.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Imported themes, in name order. */
export function importedPalettes(): Palette[] {
    return [...IMPORTED.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function isImported(id: string): boolean {
    return IMPORTED.has(id);
}

/** Every theme, bundled and imported, in name order. */
export function allPalettes(): Palette[] {
    return [...BUNDLED.values(), ...IMPORTED.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function paletteById(id: string): Palette | null {
    return BUNDLED.get(id) ?? IMPORTED.get(id) ?? null;
}

/** The menu's colors for a palette (themed/kadomo-menu.toml.tpl). */
export function menuColors(p: Palette): MenuColors {
    const c = p.colors;
    return {
        background: c.background,
        foreground: c.foreground,
        muted: c.dark_foreground,
        accent: c.accent,
        selectionBackground: c.selection_background,
        selectionForeground: c.bright_foreground,
        border: p.border,
        separator: c.lighter_background,
        placeholder: c.dark_foreground,
        caret: c.cursor,
        breadcrumb: c.accent,
        hint: c.dark_foreground,
        error: c.red,
        warning: c.yellow,
    };
}

// ---------------------------------------------------------------- GNOME

/** GNOME 47+'s named accent colors (org.gnome.desktop.interface accent-color). */
const GNOME_ACCENTS: Record<string, string> = {
    blue: '#3584e4',
    teal: '#2190a4',
    green: '#3a944a',
    yellow: '#c88800',
    orange: '#ed5b00',
    red: '#e62d42',
    pink: '#d56199',
    purple: '#9141ac',
    slate: '#6f8396',
};

/** Hue (0..360), saturation and lightness (0..1). */
export function hsl(color: string): {h: number; s: number; l: number} {
    const c = parseHex(color) ?? {r: 0, g: 0, b: 0};
    const r = c.r / 255, g = c.g / 255, b = c.b / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const l = (max + min) / 2;
    const d = max - min;
    if (d === 0)
        return {h: 0, s: 0, l};
    const s = d / (1 - Math.abs(2 * l - 1));
    let h: number;
    if (max === r)
        h = ((g - b) / d) % 6;
    else if (max === g)
        h = (b - r) / d + 2;
    else
        h = (r - g) / d + 4;
    return {h: (h * 60 + 360) % 360, s, l};
}

/** "#rrggbb" for a hue (0..360), saturation and lightness (0..1). */
export function fromHsl(h: number, s: number, l: number): string {
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x]
        : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    return toHex({r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255});
}

/** The GNOME accent closest in hue to `color`; slate for grays. */
export function nearestGnomeAccent(color: string): string {
    const target = hsl(color);
    if (target.s < 0.2)
        return 'slate';
    let best = 'blue';
    let bestDistance = Infinity;
    for (const [name, value] of Object.entries(GNOME_ACCENTS)) {
        if (name === 'slate')
            continue;
        const h = hsl(value).h;
        const dh = Math.min(Math.abs(h - target.h), 360 - Math.abs(h - target.h));
        if (dh < bestDistance) {
            bestDistance = dh;
            best = name;
        }
    }
    return best;
}
