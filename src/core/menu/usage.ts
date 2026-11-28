// Menu usage history (pure), as in Kadomo Menu's Usage.swift: how often and
// how recently each item ran, which item was picked for a query, and favorites.

import {fold} from './search.js';

export interface UsageRecord {
    count: number;
    /** Unix seconds. */
    last: number;
}

export interface UsageData {
    records: Record<string, UsageRecord>;
    /** Folded query -> the item id picked for it last. */
    picks: Record<string, string>;
    favorites: string[];
}

const MAX_RECORDS = 400;
const MAX_PICKS = 200;

export function emptyUsage(): UsageData {
    return {records: {}, picks: {}, favorites: []};
}

/** Accepts anything (a corrupt setting) and returns valid usage data. */
export function sanitizeUsage(value: unknown): UsageData {
    const out = emptyUsage();
    if (!value || typeof value !== 'object')
        return out;
    const v = value as Partial<UsageData>;
    if (v.records && typeof v.records === 'object') {
        for (const [id, r] of Object.entries(v.records)) {
            if (r && typeof r.count === 'number' && typeof r.last === 'number')
                out.records[id] = {count: r.count, last: r.last};
        }
    }
    if (v.picks && typeof v.picks === 'object') {
        for (const [q, id] of Object.entries(v.picks)) {
            if (typeof id === 'string')
                out.picks[q] = id;
        }
    }
    if (Array.isArray(v.favorites))
        out.favorites = v.favorites.filter((f): f is string => typeof f === 'string');
    return out;
}

export function recordRun(u: UsageData, id: string, query: string, now: number): void {
    const r = u.records[id] ?? {count: 0, last: now};
    r.count += 1;
    r.last = now;
    u.records[id] = r;
    const q = fold(query.trim());
    if (q)
        u.picks[q] = id;
    trim(u);
}

export function toggleFavorite(u: UsageData, id: string): void {
    const i = u.favorites.indexOf(id);
    if (i >= 0)
        u.favorites.splice(i, 1);
    else
        u.favorites.push(id);
}

export function isFavorite(u: UsageData, id: string): boolean {
    return u.favorites.includes(id);
}

/** 0..50: logarithmic in count, halving after about two weeks unused. */
export function frecency(u: UsageData, id: string, now: number): number {
    const r = u.records[id];
    if (!r)
        return 0;
    const ageDays = Math.max(0, now - r.last) / 86400;
    const decay = 1 / (1 + ageDays / 14);
    return Math.min(50, Math.round(Math.log2(r.count + 1) * 12 * decay));
}

/** Frecency, plus 30 for the learned pick of this query and 20 for a favorite; at most 99. */
export function boost(u: UsageData, id: string, query: string, now: number): number {
    let b = frecency(u, id, now);
    const q = fold(query.trim());
    if (q && u.picks[q] === id)
        b += 30;
    if (u.favorites.includes(id))
        b += 20;
    return Math.min(b, 99);
}

function trim(u: UsageData): void {
    const ids = Object.keys(u.records);
    if (ids.length > MAX_RECORDS) {
        const keep = new Set(ids.sort((a, b) => u.records[b].last - u.records[a].last).slice(0, MAX_RECORDS));
        for (const id of ids) {
            if (!keep.has(id))
                delete u.records[id];
        }
    }
    const picks = Object.keys(u.picks);
    if (picks.length > MAX_PICKS) {
        for (const q of picks.slice(0, picks.length - MAX_PICKS))
            delete u.picks[q];
    }
}
