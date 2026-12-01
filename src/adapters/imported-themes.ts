// Themes imported from Omarchy (app-themes/omarchy.py writes them), shared by
// the shell and the preferences window (no Shell imports here). Each one is
// ~/.local/share/ondara/themes/<id>/theme.json: {id, name, source, values}.
// The list of themes that can be imported is cached in
// ~/.cache/ondara/omarchy-catalog.json.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {setImportedThemes} from '../core/menu/palette.js';
import type {RawTheme} from '../core/menu/themes-data.js';

const ID = /^omarchy-[a-z0-9][a-z0-9-]{0,80}$/;
const decoder = new TextDecoder();

export interface CatalogEntry {
    id: string;
    name: string;
    /** Official themes: the folder name in basecamp/omarchy's themes/. */
    slug?: string;
    /** Community themes: the GitHub repository. */
    url?: string;
}

export interface OmarchyCatalog {
    fetched: number;
    official: CatalogEntry[];
    community: CatalogEntry[];
    errors: string[];
}

export function importedThemesDir(): string {
    return GLib.build_filenamev([GLib.get_user_data_dir(), 'ondara', 'themes']);
}

function readJson(path: string): unknown {
    try {
        const [ok, bytes] = GLib.file_get_contents(path);
        return ok ? JSON.parse(decoder.decode(bytes)) : null;
    } catch {
        return null;
    }
}

function strings(value: unknown): Record<string, string> {
    const out: Record<string, string> = {};
    if (value && typeof value === 'object') {
        for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
            if (typeof v === 'string' && /^[a-z0-9_]+$/.test(k))
                out[k] = v;
        }
    }
    return out;
}

/** Every imported theme on disk. A broken file is skipped. */
export function readImportedThemes(): RawTheme[] {
    const dir = Gio.File.new_for_path(importedThemesDir());
    const themes: RawTheme[] = [];
    try {
        const e = dir.enumerate_children('standard::name,standard::type', Gio.FileQueryInfoFlags.NONE, null);
        let info: Gio.FileInfo | null;
        while ((info = e.next_file(null)) !== null) {
            const id = info.get_name();
            if (info.get_file_type() !== Gio.FileType.DIRECTORY || !ID.test(id))
                continue;
            const data = readJson(GLib.build_filenamev([importedThemesDir(), id, 'theme.json'])) as
                {id?: unknown; name?: unknown; values?: unknown} | null;
            if (!data || data.id !== id || typeof data.name !== 'string')
                continue;
            themes.push({id, name: data.name.slice(0, 80), values: strings(data.values)});
        }
        e.close(null);
    } catch {
        // No themes imported yet.
    }
    return themes;
}

/** Re-read the imported themes into the palette list. */
export function loadImportedThemes(): void {
    setImportedThemes(readImportedThemes());
}

export function catalogPath(): string {
    return GLib.build_filenamev([GLib.get_user_cache_dir(), 'ondara', 'omarchy-catalog.json']);
}

function entries(value: unknown): CatalogEntry[] {
    if (!Array.isArray(value))
        return [];
    return value.filter((e): e is CatalogEntry =>
        !!e && typeof e === 'object' && typeof e.id === 'string' && ID.test(e.id) && typeof e.name === 'string');
}

/** The cached list of importable themes, or null when it was never fetched. */
export function readCatalog(): OmarchyCatalog | null {
    const data = readJson(catalogPath()) as Partial<OmarchyCatalog> | null;
    if (!data)
        return null;
    return {
        fetched: typeof data.fetched === 'number' ? data.fetched : 0,
        official: entries(data.official),
        community: entries(data.community),
        errors: Array.isArray(data.errors) ? data.errors.filter(e => typeof e === 'string') : [],
    };
}
