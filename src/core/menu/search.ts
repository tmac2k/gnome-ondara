// Menu search (pure), ported from Kadomo Menu's Search.swift. Ranking puts
// exact names first, then prefixes, word starts ("code" -> Visual Studio Code),
// initials ("vsc"), keywords and aliases, substrings, and fuzzy matches. Usage
// boosts reorder results inside a kind of match, never across kinds.

export type ItemKind = 'app' | 'category' | 'action' | 'info';

export interface Searchable {
    title: string;
    subtitle?: string;
    keywords?: string[];
    aliases?: string[];
    kind: ItemKind;
}

export enum Tier {
    Fuzzy, Subtitle, EachWord, Substring, KeywordPrefix, Keyword, AllWords,
    Acronym, WordPrefix, AliasPrefix, Prefix, Alias, Exact,
}

export interface Hit {
    index: number;
    score: number;
    tier: Tier;
}

/** Case- and accent-insensitive lowercase text. */
export function fold(s: string): string {
    return s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

const SEPARATORS = new Set([' ', '-', '_', '.', '/', '(', '[', ':']);

const isUpper = (c: string) => c !== c.toLowerCase() && c === c.toUpperCase();
const isLower = (c: string) => c !== c.toUpperCase() && c === c.toLowerCase();
const isDigit = (c: string) => c >= '0' && c <= '9';
const isLetter = (c: string) => c.toLowerCase() !== c.toUpperCase();

/**
 * Folded text plus the offsets where words start: the beginning, after a
 * separator, a lower->upper case change ("gitHub"), the last capital before a
 * lowercase run ("VSCode": the C starts "Code"), and a letter<->digit change.
 */
export function words(s: string): {text: string; starts: number[]} {
    const original = [...s];
    const folded = [...fold(s)];
    const aligned = original.length === folded.length;
    const starts: number[] = [];
    let previous: string | null = null;
    for (let i = 0; i < folded.length; i++) {
        const ch = folded[i];
        const source = aligned ? original[i] : ch;
        if (!SEPARATORS.has(ch)) {
            let boundary = previous === null;
            if (previous !== null) {
                const p = previous;
                const next = aligned && i + 1 < original.length ? original[i + 1] : null;
                boundary = SEPARATORS.has(p) ||
                    (isLower(p) && isUpper(source)) ||
                    (isUpper(p) && isUpper(source) && next !== null && isLower(next)) ||
                    (isLetter(p) && isDigit(source)) || (isDigit(p) && isLetter(source));
            }
            if (boundary)
                starts.push(i);
        }
        previous = source;
    }
    return {text: folded.join(''), starts};
}

interface Entry {
    title: string;
    starts: number[];
    acronym: string;
    aliases: string[];
    keywords: string[];
    subtitle: string;
    subtitleStarts: number[];
    titleLength: number;
    bias: number;
}

interface Query {
    text: string;
    tokens: string[];
    compact: string;
}

const KIND_BIAS: Record<ItemKind, number> = {app: 4, category: 2, action: 0, info: -10};

function entry(item: Searchable): Entry {
    const {text, starts} = words(item.title);
    const sub = words(item.subtitle ?? '');
    return {
        title: text,
        starts,
        acronym: starts.map(s => text[s]).join(''),
        aliases: (item.aliases ?? []).map(fold),
        keywords: (item.keywords ?? []).map(fold),
        subtitle: sub.text,
        subtitleStarts: sub.starts,
        titleLength: [...item.title].length,
        bias: KIND_BIAS[item.kind],
    };
}

function query(text: string): Query {
    const folded = fold(text.trim());
    return {
        text: folded,
        tokens: folded.split(' ').filter(t => t.length > 0),
        compact: folded.replace(/ /g, ''),
    };
}

/** Subsequence match: rewards word starts and runs, penalizes gaps. The first letter must start a word. */
function fuzzy(q: string, t: string, starts: number[]): number | null {
    if (q.length < 2 || q.length > t.length)
        return null;
    const startSet = new Set(starts);
    let best: number | null = null;
    for (const s of starts) {
        if (t[s] !== q[0])
            continue;
        let ti = s + 1, qi = 1;
        let score = 300 + 12 - Math.min(s, 12);
        let previous = s;
        let gaps = 0;
        while (qi < q.length && ti < t.length) {
            if (t[ti] === q[qi]) {
                if (ti === previous + 1)
                    score += 8;
                else if (startSet.has(ti))
                    score += 10;
                else
                    score += 1;
                gaps += ti - previous - 1;
                previous = ti;
                qi++;
            }
            ti++;
        }
        if (qi !== q.length || gaps > q.length * 4 + 4)
            continue;
        score -= gaps * 3;
        best = Math.max(best ?? 0, Math.min(Math.max(score, 100), 450));
    }
    return best;
}

function score(q: Query, e: Entry, includeSubtitles: boolean): [number, Tier] | null {
    const t = e.title;
    const qb = q.text;
    if (t === qb)
        return [1000, Tier.Exact];
    if (e.aliases.includes(qb))
        return [980, Tier.Alias];
    if (t.startsWith(qb))
        return [890 - Math.min(t.length - qb.length, 30), Tier.Prefix];
    if (e.aliases.some(a => a.startsWith(qb)))
        return [850, Tier.AliasPrefix];
    if (q.tokens.length === 1) {
        for (let n = 1; n < e.starts.length; n++) {
            if (t.startsWith(qb, e.starts[n]))
                return [800 - Math.min(n, 10), Tier.WordPrefix];
        }
    }
    if (qb.length >= 2 && e.acronym.startsWith(q.compact))
        return [780, Tier.Acronym];
    if (q.tokens.length > 1 && q.tokens.every(tok => e.starts.some(s => t.startsWith(tok, s))))
        return [760, Tier.AllWords];
    if (e.keywords.includes(qb))
        return [720, Tier.Keyword];
    if (e.keywords.some(k => k.startsWith(qb)))
        return [680, Tier.KeywordPrefix];
    const at = t.indexOf(qb);
    if (at >= 0)
        return [600 - Math.min(at, 40), Tier.Substring];
    if (q.tokens.length > 1 && q.tokens.every(tok =>
        t.includes(tok) || e.keywords.some(k => k.includes(tok)) || e.aliases.some(a => a.includes(tok))))
        return [550, Tier.EachWord];
    if (includeSubtitles && e.subtitle) {
        if (q.tokens.length === 1 && e.subtitleStarts.some(s => e.subtitle.startsWith(qb, s)))
            return [450, Tier.Subtitle];
        if (qb.length >= 3 && e.subtitle.includes(qb))
            return [350, Tier.Subtitle];
    }
    const f = fuzzy(q.compact, t, e.starts);
    return f === null ? null : [f, Tier.Fuzzy];
}

export interface SearchOptions {
    limit?: number;
    includeSubtitles?: boolean;
    include?: (index: number) => boolean;
    /** Usage weight, clamped to 0..99. */
    boost?: (index: number) => number;
}

/** An index built once per catalog. */
export class SearchIndex {
    private _entries: Entry[];

    constructor(items: Searchable[]) {
        this._entries = items.map(entry);
    }

    get size(): number {
        return this._entries.length;
    }

    /** Best first; ties go to the shorter title, then catalog order. */
    search(text: string, opts: SearchOptions = {}): Hit[] {
        const q = query(text);
        if (!q.text)
            return [];
        const hits: Hit[] = [];
        for (let i = 0; i < this._entries.length; i++) {
            if (opts.include && !opts.include(i))
                continue;
            const e = this._entries[i];
            const result = score(q, e, opts.includeSubtitles ?? true);
            if (!result)
                continue;
            const boost = Math.min(Math.max(opts.boost?.(i) ?? 0, 0), 99);
            hits.push({index: i, score: result[0] + e.bias + boost, tier: result[1]});
        }
        hits.sort((a, b) => {
            if (a.score !== b.score)
                return b.score - a.score;
            const la = this._entries[a.index].titleLength, lb = this._entries[b.index].titleLength;
            if (la !== lb)
                return la - lb;
            return a.index - b.index;
        });
        return opts.limit !== undefined ? hits.slice(0, opts.limit) : hits;
    }
}
