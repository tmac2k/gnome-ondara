// The menu's catalog and navigation state (pure). The UI feeds keys in and gets rows
// and effects back; nothing here touches GNOME.

import {SearchIndex, type Searchable} from './search.js';
import type {Palette} from './palette.js';
import {boost, isFavorite, recordRun, toggleFavorite, type UsageData} from './usage.js';

export const ROOT = 'root';

/** Built-in categories. Providers attach items under these ids. */
export const Categories = {
    apps: 'apps',
    appearance: 'appearance',
    themes: 'appearance/themes',
    backgrounds: 'appearance/backgrounds',
    dock: 'appearance/dock',
    dockIcons: 'appearance/dock-icons',
    importThemes: 'appearance/import',
    importOfficial: 'appearance/import/official',
    importCommunity: 'appearance/import/community',
    uninstallThemes: 'appearance/uninstall',
    windows: 'windows',
    keybinds: 'keybinds',
    about: 'about',
    system: 'system',
    settings: 'system/settings',
} as const;

export interface SecondaryAction {
    id: string;
    title: string;
    icon?: string;
    hint?: string;
    /** Ask before running ("Quit Firefox?"). */
    confirm?: string;
    keepOpen?: boolean;
    run: () => void;
}

export interface MenuItem extends Searchable {
    id: string;
    /** The category this row lives in (ROOT for home). */
    parent: string;
    order?: number;
    /** A symbolic icon name. */
    icon?: string;
    /** A Gio.Icon for app rows; opaque here. */
    gicon?: unknown;
    /** Right-aligned text: a shortcut, a state. */
    hint?: string;
    /** False keeps the row out of search (generated rows, headings). */
    searchable?: boolean;
    /** A section label; never selectable. */
    heading?: boolean;
    run?: () => void;
    /** Ask before running, with this question. */
    confirm?: string;
    keepOpen?: boolean;
    actions?: SecondaryAction[];
    /** The ● marker: the current theme, a running app. */
    current?: boolean;
    /** Show this category's rows as a key reference (key column, action column). */
    layout?: 'keys';
    /** Colors drawn as a small swatch in place of an icon (theme rows). */
    swatch?: string[];
    /** Palette shown on the menu while this theme row is selected. */
    previewPalette?: Palette;
}

export type Row =
    | {type: 'item'; item: MenuItem; favorite: boolean}
    | {type: 'action'; action: SecondaryAction; favoriteToggle?: boolean}
    | {type: 'confirm'; yes: boolean; label: string};

export type Effect =
    | {kind: 'none'}
    | {kind: 'close'}
    | {kind: 'run'; id: string; run: () => void; close: boolean};

type Mode =
    | {kind: 'list'}
    | {kind: 'actions'; id: string}
    | {kind: 'confirm'; id: string; action: SecondaryAction | null; from: 'list' | 'actions'};

const SEARCH_LIMIT = 60;
const NONE: Effect = {kind: 'none'};

/** An immutable snapshot of every item, the category tree, and the search index. */
export class Catalog {
    readonly items: MenuItem[];
    readonly index: SearchIndex;
    /**
     * Rows made from what was typed, shown above the search results (a pasted
     * GitHub URL offers to install that theme). They aren't in the catalog, so
     * they can't ask for confirmation or have actions.
     */
    readonly queryItems: ((text: string) => MenuItem[]) | null;
    private _byId = new Map<string, number>();
    private _children = new Map<string, number[]>();

    constructor(input: MenuItem[], queryItems: ((text: string) => MenuItem[]) | null = null) {
        this.queryItems = queryItems;
        // Earlier items win when two share an id.
        const unique: MenuItem[] = [];
        const seen = new Set<string>();
        for (const item of input) {
            if (seen.has(item.id))
                continue;
            seen.add(item.id);
            unique.push(item);
        }

        // Drop categories with nothing (but headings) inside, deepest first.
        let items = unique;
        for (let changed = true; changed;) {
            changed = false;
            const parents = new Set(items.filter(i => !i.heading).map(i => i.parent));
            const kept = items.filter(i => i.kind !== 'category' || parents.has(i.id));
            if (kept.length !== items.length) {
                changed = true;
                const ids = new Set(kept.map(i => i.id));
                items = kept.filter(i => i.parent === ROOT || ids.has(i.parent));
            }
        }

        this.items = items;
        items.forEach((item, i) => {
            this._byId.set(item.id, i);
            const list = this._children.get(item.parent) ?? [];
            list.push(i);
            this._children.set(item.parent, list);
        });
        for (const list of this._children.values()) {
            list.sort((a, b) => {
                const x = items[a], y = items[b];
                const ox = x.order ?? 50, oy = y.order ?? 50;
                if (ox !== oy)
                    return ox - oy;
                const c = x.title.localeCompare(y.title);
                return c !== 0 ? c : x.id.localeCompare(y.id);
            });
        }
        this.index = new SearchIndex(items);
    }

    item(id: string): MenuItem | null {
        const i = this._byId.get(id);
        return i === undefined ? null : this.items[i];
    }

    position(id: string): number | null {
        return this._byId.get(id) ?? null;
    }

    children(id: string): MenuItem[] {
        return (this._children.get(id) ?? []).map(i => this.items[i]);
    }

    /** True when the item at `position` sits anywhere below category `ancestor`. */
    isInside(position: number, ancestor: string): boolean {
        if (ancestor === ROOT)
            return true;
        let current = this.items[position].parent;
        for (let depth = 0; depth < 16; depth++) {
            if (current === ancestor)
                return true;
            if (current === ROOT)
                return false;
            const parent = this.item(current);
            if (!parent)
                return false;
            current = parent.parent;
        }
        return false;
    }

    /** Category ids from home down to `id`, inclusive. */
    path(id: string): string[] {
        const path: string[] = [];
        let current = id;
        for (let guard = 0; current !== ROOT && guard < 16; guard++) {
            const item = this.item(current);
            if (!item)
                break;
            path.unshift(current);
            current = item.parent;
        }
        return path;
    }
}

/** Search prefixes that scope a query to one category ("@" and "!"). */
export const PREFIXES: Record<string, string> = {
    '@': Categories.apps,
    '!': Categories.system,
};

export class MenuModel {
    catalog: Catalog;
    usage: UsageData;
    path: string[] = [];
    query = '';
    selection = 0;
    rows: Row[] = [];
    /** Search inside a category found nothing, so these are global results. */
    globalFallback = false;
    /** Called after usage changes, to persist it. */
    onUsageChanged: (() => void) | null = null;
    private _mode: Mode = {kind: 'list'};
    private _now: () => number;

    constructor(catalog: Catalog, usage: UsageData, now: () => number = () => Date.now() / 1000) {
        this.catalog = catalog;
        this.usage = usage;
        this._now = now;
        this._rebuild();
    }

    get mode(): Mode['kind'] {
        return this._mode.kind;
    }

    get current(): string {
        return this.path[this.path.length - 1] ?? ROOT;
    }

    /** Titles from home down to the open category. */
    get breadcrumb(): string[] {
        return this.path.map(id => this.catalog.item(id)?.title ?? id);
    }

    /** The item whose actions or confirmation is showing. */
    get focusItem(): MenuItem | null {
        return this._mode.kind === 'list' ? null : this.catalog.item(this._mode.id);
    }

    get selectedRow(): Row | null {
        return this.rows[this.selection] ?? null;
    }

    get selectedItem(): MenuItem | null {
        const row = this.selectedRow;
        return row?.type === 'item' ? row.item : null;
    }

    /** The open list is the key reference (and not a search fallback or a prefix search). */
    get showsKeys(): boolean {
        if (this._mode.kind !== 'list' || this.globalFallback || this._prefixScope())
            return false;
        return this.catalog.item(this.current)?.layout === 'keys';
    }

    // ------------------------------------------------------------ input

    /** Reset to home, or open straight into a category. */
    reset(category: string | null = null): void {
        this._mode = {kind: 'list'};
        this.query = '';
        this.path = category && this.catalog.item(category) ? this.catalog.path(category) : [];
        this._rebuild();
    }

    /** Swap in a new catalog, keeping the open category if it still exists. */
    setCatalog(catalog: Catalog): void {
        const selectedId = this.selectedItem?.id;
        this.catalog = catalog;
        while (this.path.length > 0 && !catalog.item(this.current))
            this.path.pop();
        if (this._mode.kind !== 'list' && !catalog.item(this._mode.id))
            this._mode = {kind: 'list'};
        this._rebuild(selectedId);
    }

    setQuery(query: string): void {
        if (query === this.query)
            return;
        this.query = query;
        if (this._mode.kind !== 'list')
            this._mode = {kind: 'list'};
        this._rebuild();
    }

    /** Step `delta` selectable rows up or down, wrapping around at the ends. */
    move(delta: number): void {
        const len = this.rows.length;
        const dir = Math.sign(delta);
        if (len === 0 || dir === 0)
            return;
        for (let n = 0; n < Math.abs(delta); n++) {
            let i = this.selection;
            for (let tries = 0; tries < len; tries++) {
                i = (i + dir + len) % len;
                if (this._selectable(i))
                    break;
            }
            if (!this._selectable(i))
                break;
            this.selection = i;
        }
    }

    /** Move by a page (or by `delta` rows), stopping at the ends. */
    moveBy(delta: number): void {
        const target = Math.min(this.rows.length - 1, Math.max(0, this.selection + delta));
        this.selection = this._nearestSelectable(target, Math.sign(delta) || 1);
    }

    first(): void {
        this.selection = this._nearestSelectable(0, 1);
    }

    last(): void {
        this.selection = this._nearestSelectable(this.rows.length - 1, -1);
    }

    select(index: number): void {
        if (this._selectable(index))
            this.selection = index;
    }

    /** Enter: run the selection, open a category, or answer a confirmation. */
    activate(alternate = false): Effect {
        const row = this.selectedRow;
        if (!row)
            return NONE;
        const mode = this._mode;
        if (row.type === 'confirm') {
            if (mode.kind !== 'confirm')
                return NONE;
            if (!row.yes)
                return this.escape();
            const item = this.catalog.item(mode.id);
            if (!item)
                return NONE;
            return mode.action ? this._runAction(item, mode.action) : this._runItem(item);
        }
        if (row.type === 'action') {
            const item = this.focusItem;
            if (!item)
                return NONE;
            if (row.favoriteToggle) {
                this.toggleFavorite(item.id);
                this._mode = {kind: 'list'};
                this._rebuild(item.id);
                return NONE;
            }
            return this._maybeConfirmAction(item, row.action, 'actions');
        }
        const item = row.item;
        if (item.kind === 'category' && !alternate) {
            this._enter(item);
            return NONE;
        }
        if (alternate && item.actions?.length)
            return this._maybeConfirmAction(item, item.actions[0], 'list');
        if (item.confirm && this.catalog.item(item.id)) {
            this._mode = {kind: 'confirm', id: item.id, action: null, from: 'list'};
            this._rebuild();
            return NONE;
        }
        return this._runItem(item);
    }

    /** →: open the selected category. False when it isn't one. */
    openSelected(): boolean {
        const item = this.selectedItem;
        if (this._mode.kind !== 'list' || item?.kind !== 'category')
            return false;
        this._enter(item);
        return true;
    }

    /** ← or Backspace on an empty search: leave actions, or go up a category. */
    back(): boolean {
        if (this._mode.kind !== 'list') {
            this.escape();
            return true;
        }
        if (this.path.length === 0)
            return false;
        const left = this.path.pop()!;
        this.query = '';
        this._rebuild(left);
        return true;
    }

    /** Tab: show (or hide) the selected row's actions. */
    toggleActions(): void {
        if (this._mode.kind === 'actions') {
            const id = this._mode.id;
            this._mode = {kind: 'list'};
            this._rebuild(id);
            return;
        }
        const item = this.selectedItem;
        if (this._mode.kind !== 'list' || !item || item.heading || item.kind === 'info' || !this.catalog.item(item.id))
            return;
        this._mode = {kind: 'actions', id: item.id};
        this._rebuild();
    }

    toggleFavorite(id: string | null = this.selectedItem?.id ?? null): void {
        const item = id ? this.catalog.item(id) : null;
        if (!item || item.heading || item.kind === 'info')
            return;
        toggleFavorite(this.usage, item.id);
        this.onUsageChanged?.();
        if (this._mode.kind === 'list')
            this._rebuild(item.id);
    }

    /** Esc: cancel a confirmation, close actions, clear the search, go back, then close. */
    escape(): Effect {
        const mode = this._mode;
        if (mode.kind === 'confirm') {
            this._mode = mode.from === 'actions' ? {kind: 'actions', id: mode.id} : {kind: 'list'};
            this._rebuild(mode.id);
            return NONE;
        }
        if (mode.kind === 'actions') {
            this._mode = {kind: 'list'};
            this._rebuild(mode.id);
            return NONE;
        }
        if (this.query) {
            this.query = '';
            this._rebuild();
            return NONE;
        }
        if (this.back())
            return NONE;
        return {kind: 'close'};
    }

    // ------------------------------------------------------------ internals

    private _enter(item: MenuItem): void {
        this.path = this.catalog.path(item.id);
        this.query = '';
        this._rebuild();
    }

    private _maybeConfirmAction(item: MenuItem, action: SecondaryAction, from: 'list' | 'actions'): Effect {
        if (action.confirm) {
            this._mode = {kind: 'confirm', id: item.id, action, from};
            this._rebuild();
            return NONE;
        }
        return this._runAction(item, action);
    }

    private _runItem(item: MenuItem): Effect {
        if (!item.run)
            return NONE;
        // Rows made from the query (queryItems) aren't remembered.
        if (this.catalog.item(item.id))
            this._record(item.id);
        return {kind: 'run', id: item.id, run: item.run, close: !item.keepOpen};
    }

    private _runAction(item: MenuItem, action: SecondaryAction): Effect {
        this._record(item.id);
        if (this._mode.kind !== 'list') {
            this._mode = {kind: 'list'};
            this._rebuild(item.id);
        }
        return {kind: 'run', id: `${item.id}#${action.id}`, run: action.run, close: !action.keepOpen};
    }

    private _record(id: string): void {
        recordRun(this.usage, id, this._prefixScope()?.rest ?? this.query, this._now());
        this.onUsageChanged?.();
    }

    private _prefixScope(): {category: string; rest: string} | null {
        const first = this.query[0];
        if (first && PREFIXES[first])
            return {category: PREFIXES[first], rest: this.query.slice(1)};
        return null;
    }

    private _selectable(i: number): boolean {
        const row = this.rows[i];
        return !!row && !(row.type === 'item' && row.item.heading);
    }

    private _nearestSelectable(start: number, dir: number): number {
        for (let i = start; i >= 0 && i < this.rows.length; i += dir) {
            if (this._selectable(i))
                return i;
        }
        for (let i = start; i >= 0 && i < this.rows.length; i -= dir) {
            if (this._selectable(i))
                return i;
        }
        return 0;
    }

    private _itemRow(item: MenuItem): Row {
        return {type: 'item', item, favorite: isFavorite(this.usage, item.id)};
    }

    private _rebuild(keepId?: string): void {
        this.globalFallback = false;
        const mode = this._mode;
        if (mode.kind === 'confirm') {
            const item = this.catalog.item(mode.id);
            const question = mode.action?.confirm ?? item?.confirm ?? 'Are you sure?';
            this.rows = [
                {type: 'confirm', yes: true, label: question},
                {type: 'confirm', yes: false, label: 'Cancel'},
            ];
            this.selection = 0;
            return;
        }
        if (mode.kind === 'actions') {
            const item = this.catalog.item(mode.id);
            const actions: Row[] = (item?.actions ?? []).map(action => ({type: 'action', action}));
            if (item) {
                const fav = isFavorite(this.usage, item.id);
                actions.push({
                    type: 'action',
                    favoriteToggle: true,
                    action: {id: 'favorite', title: fav ? 'Remove from Favorites' : 'Add to Favorites', icon: fav ? 'starred-symbolic' : 'non-starred-symbolic', hint: 'Ctrl+D', run: () => {}},
                });
            }
            this.rows = actions;
            this.selection = 0;
            return;
        }

        const scope = this._prefixScope();
        const text = scope ? scope.rest : this.query;
        if (!text.trim()) {
            if (scope)
                this.rows = this.catalog.children(scope.category).map(i => this._itemRow(i));
            else
                this.rows = this._browseRows();
        } else {
            const within = scope?.category ?? this.current;
            this.rows = this._search(text, within);
            if (this.rows.length === 0 && within !== ROOT && !scope) {
                this.rows = this._search(text, ROOT);
                this.globalFallback = this.rows.length > 0;
            }
            const typed = this.catalog.queryItems?.(text) ?? [];
            if (typed.length > 0) {
                this.globalFallback = false;
                this.rows = [...typed.map(i => this._itemRow(i)), ...this.rows];
            }
        }

        const keep = keepId ? this.rows.findIndex(r => r.type === 'item' && r.item.id === keepId) : -1;
        this.selection = keep >= 0 ? keep : this._nearestSelectable(0, 1);
    }

    private _browseRows(): Row[] {
        const children = this.catalog.children(this.current);
        if (this.current !== ROOT)
            return children.map(i => this._itemRow(i));
        // Home: favorites on top, then the categories.
        const favorites = this.usage.favorites
            .map(id => this.catalog.item(id))
            .filter((i): i is MenuItem => !!i && i.parent !== ROOT);
        return [...favorites, ...children].map(i => this._itemRow(i));
    }

    private _search(text: string, within: string): Row[] {
        const c = this.catalog;
        const now = this._now();
        const hits = c.index.search(text, {
            limit: SEARCH_LIMIT,
            include: i => {
                const item = c.items[i];
                return item.searchable !== false && !item.heading && c.isInside(i, within);
            },
            boost: i => boost(this.usage, c.items[i].id, text, now),
        });
        return hits.map(h => this._itemRow(c.items[h.index]));
    }
}
