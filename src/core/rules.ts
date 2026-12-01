// Float rules (§3) and window-type filtering. Pure.

export type RuleAction = 'float' | 'tile';

export interface FloatRule {
    /** Regex matched against WM_CLASS, WM_CLASS instance, GTK app id or sandboxed app id. */
    app?: string;
    /** Regex matched against the window title. */
    title?: string;
    action?: RuleAction;
    /** Default column width for tiled matches: a fraction ("0.5") or pixels ("800px"). */
    width?: string;
}

export interface WindowInfo {
    appIds: string[];
    title: string;
}

export interface RuleMatch {
    action: RuleAction | null;
    width: string | null;
}

export const DEFAULT_FLOAT_RULES: FloatRule[] = [
    {app: '^(org\\.gnome\\.Calculator|gnome-calculator)$', action: 'float'},
    {title: '^Picture[- ]in[- ][Pp]icture$', action: 'float'},
    {app: '^(gcr-prompter|org\\.gnome\\.keyring.*|pinentry.*|polkit-gnome-authentication-agent-1|org\\.kde\\.polkit-kde-authentication-agent-1)$', action: 'float'},
    {app: '^(org\\.gnome\\.Shell\\.Extensions|org\\.gnome\\.Extensions)$', title: '.*Preferences|Ondara', action: 'float'},
    {app: '^(com\\.rastersoft\\.ding|ding)$', action: 'float'},
];

/**
 * wl-copy and wl-paste on compositors without a data-control protocol (GNOME)
 * map a tiny window for a moment to get focus and own the clipboard. Tiling it
 * would open a column and push the other windows aside on every copy, so these
 * windows are never touched, not even as floating.
 */
export function isClipboardHelper(appIds: string[]): boolean {
    return appIds.includes('wl-clipboard');
}

const regexCache = new Map<string, RegExp | null>();

function compile(src: string): RegExp | null {
    if (!regexCache.has(src)) {
        let re: RegExp | null = null;
        try {
            re = new RegExp(src);
        } catch {
            re = null;
        }
        regexCache.set(src, re);
    }
    return regexCache.get(src) ?? null;
}

export function ruleMatches(rule: FloatRule, info: WindowInfo): boolean {
    if (!rule.app && !rule.title)
        return false;
    if (rule.app) {
        const re = compile(rule.app);
        if (!re || !info.appIds.some(id => id && re.test(id)))
            return false;
    }
    if (rule.title) {
        const re = compile(rule.title);
        if (!re || !re.test(info.title ?? ''))
            return false;
    }
    return true;
}

/** First matching rule wins. */
export function matchRules(rules: FloatRule[], info: WindowInfo): RuleMatch {
    for (const rule of rules) {
        if (ruleMatches(rule, info))
            return {action: rule.action ?? 'float', width: rule.width ?? null};
    }
    return {action: null, width: null};
}

export function parseRules(json: string): FloatRule[] {
    try {
        const data = JSON.parse(json);
        if (!Array.isArray(data))
            return DEFAULT_FLOAT_RULES;
        return data.filter(r => r && typeof r === 'object').map(r => ({
            app: typeof r.app === 'string' && r.app ? r.app : undefined,
            title: typeof r.title === 'string' && r.title ? r.title : undefined,
            action: r.action === 'tile' ? 'tile' : 'float',
            width: typeof r.width === 'string' && r.width ? r.width : undefined,
        }));
    } catch {
        return DEFAULT_FLOAT_RULES;
    }
}

/**
 * Parse a width spec: "0.5", "50%", or "800px". Returns a fraction of the
 * usable width, or null if invalid.
 */
export function parseWidth(spec: string | null | undefined, usableWidth: number, gap = 0): number | null {
    if (!spec)
        return null;
    const s = spec.trim();
    let m = /^(\d+(?:\.\d+)?)px$/.exec(s);
    if (m) {
        const px = parseFloat(m[1]);
        if (usableWidth <= 0)
            return null;
        return Math.min(1, Math.max(0.05, (px + gap) / (usableWidth + gap)));
    }
    m = /^(\d+(?:\.\d+)?)%$/.exec(s);
    if (m)
        return clampFraction(parseFloat(m[1]) / 100);
    m = /^(\d*\.?\d+)$/.exec(s);
    if (m)
        return clampFraction(parseFloat(m[1]));
    return null;
}

function clampFraction(f: number): number | null {
    if (!Number.isFinite(f) || f <= 0)
        return null;
    return Math.min(1, Math.max(0.05, f));
}

export function parsePresets(values: string[]): number[] {
    const out = values
        .map(v => parseWidth(v, 0))
        .filter((v): v is number => v !== null);
    return out.length > 0 ? out : [1 / 3, 0.5, 2 / 3, 1];
}
