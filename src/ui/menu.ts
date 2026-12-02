// The Super menu panel (Super+Space): a keyboard-first launcher and command
// menu after Kadomo Menu. Type to search everything, or walk the categories
// with the arrow keys. Geometry follows Kadomo's "kadomo" theme (Kadomo Dark's
// layout with square corners); colors come from the current Kadomo theme.

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {Catalog, MenuModel, type Effect, type MenuItem, type Row} from '../core/menu/model.js';
import {menuColors, withAlpha, type MenuColors, type Palette} from '../core/menu/palette.js';
import type {UsageData} from '../core/menu/usage.js';

/** Kadomo Dark's [geometry] and [font], with the kadomo template's square corners. */
const G = {
    width: 420,
    keysWidth: 600,
    maxRows: 10,
    rowHeight: 48,
    rowSpacing: 4,
    padding: 18,
    searchHeight: 44,
    gap: 10,
    cornerRadius: 0,
    rowRadius: 8,
    border: 2,
    icon: 18,
    inset: 20,
    fontSize: 17,
    searchSize: 18,
    hintSize: 13,
    subtitleSize: 12,
    backgroundOpacity: 0.97,
};

// St's CSS parser rejects a list of quoted names ("Couldn't parse family in font property"),
// so the families are bare words, which it joins and passes to Pango as a fallback list.
const FONT = 'JetBrainsMono Nerd Font, JetBrainsMono NF, JetBrains Mono, monospace';

export interface MenuHost {
    buildCatalog(): Catalog;
    usage: UsageData;
    saveUsage(): void;
    /** The current theme. */
    palette(): Palette;
    openPreferences(): void;
}

function vbox(params: Partial<St.BoxLayout.ConstructorProps> = {}): St.BoxLayout {
    const box = new St.BoxLayout(params);
    if ('orientation' in box)
        box.orientation = Clutter.Orientation.VERTICAL;
    else
        (box as St.BoxLayout).vertical = true;
    return box;
}

function label(text: string, style: string, expand = false): St.Label {
    const l = new St.Label({text, style, y_align: Clutter.ActorAlign.CENTER, x_expand: expand});
    l.clutter_text.ellipsize = Pango.EllipsizeMode.END;
    return l;
}

export class SuperMenu {
    private _host: MenuHost;
    private _model: MenuModel | null = null;
    private _dirty = true;

    private _backdrop: St.Widget | null = null;
    private _grab: Clutter.Grab | null = null;
    private _frame: St.BoxLayout | null = null;
    private _inner: St.BoxLayout | null = null;
    private _entry: St.Entry | null = null;
    private _hint: St.Label | null = null;
    private _crumb: St.Label | null = null;
    private _list: St.BoxLayout | null = null;
    private _scroll: St.ScrollView | null = null;
    private _footer: St.Label | null = null;
    private _rows: St.Widget[] = [];
    private _syncingText = false;
    private _rendering = false;
    private _renderAgain = false;
    private _message: {text: string; error: boolean} | null = null;
    private _sessionId = 0;
    /** Where the pointer last was, to tell real motion from rows moving under it. */
    private _pointer: [number, number] = [-1, -1];

    constructor(host: MenuHost) {
        this._host = host;
    }

    get isOpen(): boolean {
        return this._backdrop !== null;
    }

    /** Rebuild the catalog on next use (apps installed, settings changed, …). */
    invalidate(): void {
        this._dirty = true;
        if (this.isOpen)
            this._refreshCatalog();
    }

    toggle(category: string | null = null): void {
        if (this.isOpen)
            this.close();
        else
            this.open(category);
    }

    open(category: string | null = null): void {
        if (this.isOpen) {
            this._model?.reset(category);
            this._syncEntry();
            this._render();
            return;
        }
        if (Main.sessionMode.isLocked)
            return;
        try {
            this._ensureModel();
            this._model!.reset(category);
            this._message = null;
            this._build();
            this._render();
        } catch (e) {
            logError(e as Error, '[Ondara] opening the menu');
            this.close();
        }
    }

    close(): void {
        if (this._sessionId) {
            Main.sessionMode.disconnect(this._sessionId);
            this._sessionId = 0;
        }
        if (this._grab) {
            Main.popModal(this._grab);
            this._grab = null;
        }
        this._backdrop?.destroy();
        this._backdrop = null;
        this._frame = this._inner = this._list = null;
        this._entry = null;
        this._hint = this._crumb = this._footer = null;
        this._scroll = null;
        this._rows = [];
    }

    destroy(): void {
        this.close();
        this._model = null;
    }

    // ------------------------------------------------------------ building

    private _ensureModel(): void {
        if (!this._model) {
            this._model = new MenuModel(this._host.buildCatalog(), this._host.usage);
            this._model.onUsageChanged = () => this._host.saveUsage();
            this._dirty = false;
        } else if (this._dirty) {
            this._refreshCatalog();
        }
    }

    private _refreshCatalog(): void {
        if (!this._model)
            return;
        this._model.usage = this._host.usage;
        this._model.setCatalog(this._host.buildCatalog());
        this._dirty = false;
        if (this.isOpen)
            this._render();
    }

    private _build(): void {
        const stage = global.stage;
        const [px, py] = global.get_pointer();
        this._pointer = [px, py];
        this._backdrop = new St.Widget({
            name: 'ondara-menu-backdrop',
            reactive: true,
            x: 0, y: 0,
            width: stage.width, height: stage.height,
        });
        // A press that reaches the backdrop landed outside the panel (the panel
        // swallows its own, below): on the desktop, a window, or the top bar,
        // logo included. All of those close the menu.
        const dismiss = () => {
            this.close();
            return Clutter.EVENT_STOP;
        };
        // Actors have no 'touch-begin-event' signal: touches all arrive on
        // 'touch-event', and only the one that starts a touch counts as a press.
        const onTouch = (handler: () => boolean) => (_actor: Clutter.Actor, event: Clutter.Event) =>
            event.type() === Clutter.EventType.TOUCH_BEGIN ? handler() : Clutter.EVENT_PROPAGATE;
        this._backdrop.connect('button-press-event', dismiss);
        this._backdrop.connect('touch-event', onTouch(dismiss));
        Main.layoutManager.uiGroup.add_child(this._backdrop);

        this._frame = vbox({name: 'ondara-menu', style_class: 'ondara-menu', reactive: true});
        this._frame.connect('button-press-event', () => Clutter.EVENT_STOP);
        this._frame.connect('touch-event', onTouch(() => Clutter.EVENT_STOP));
        this._inner = vbox({style_class: 'ondara-menu-inner', x_expand: true});
        this._frame.add_child(this._inner);
        this._backdrop.add_child(this._frame);

        const header = new St.BoxLayout({style_class: 'ondara-menu-header', x_expand: true});
        this._hint = new St.Label({text: 'Go…', y_align: Clutter.ActorAlign.CENTER});
        this._entry = new St.Entry({
            style_class: 'ondara-menu-entry',
            can_focus: true,
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
            hint_actor: this._hint,
        });
        this._crumb = new St.Label({style_class: 'ondara-menu-crumb', y_align: Clutter.ActorAlign.CENTER});
        this._crumb.clutter_text.ellipsize = Pango.EllipsizeMode.START;
        header.add_child(this._entry);
        header.add_child(this._crumb);
        this._inner.add_child(header);

        this._list = vbox({style_class: 'ondara-menu-list', x_expand: true});
        this._scroll = new St.ScrollView({
            style_class: 'ondara-menu-scroll',
            hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.EXTERNAL,
            overlay_scrollbars: true,
            x_expand: true,
        });
        this._scroll.set_child(this._list);
        this._inner.add_child(this._scroll);

        this._footer = label('', '');
        this._footer.visible = false;
        this._inner.add_child(this._footer);

        const text = this._entry.clutter_text;
        text.connect('text-changed', () => {
            if (this._syncingText || !this._model)
                return;
            this._message = null;
            this._model.setQuery(this._entry!.get_text());
            this._render();
        });
        text.connect('key-press-event', (_a: Clutter.Actor, event: Clutter.Event) => this._onKey(event));

        this._grab = Main.pushModal(this._backdrop, {actionMode: Shell.ActionMode.POPUP});
        this._entry.grab_key_focus();

        // The extension keeps running in unlock-dialog mode, so a menu left open
        // would sit over the lock screen with its grab buried under the shield's,
        // drawn but deaf to the keyboard. Close it as soon as the session locks.
        this._sessionId = Main.sessionMode.connect('updated', () => {
            if (Main.sessionMode.isLocked)
                this.close();
        });
    }

    // ------------------------------------------------------------ keys

    private _onKey(event: Clutter.Event): boolean {
        const m = this._model;
        if (!m)
            return Clutter.EVENT_PROPAGATE;
        const key = event.get_key_symbol();
        const state = event.get_state();
        const ctrl = (state & Clutter.ModifierType.CONTROL_MASK) !== 0;
        const text = this._entry?.get_text() ?? '';
        const caretAtEnd = () => {
            const ct = this._entry!.clutter_text;
            const pos = ct.get_cursor_position();
            return pos < 0 || pos >= text.length;
        };
        let handled = true;
        let effect: Effect | null = null;

        switch (key) {
        case Clutter.KEY_Up:
        case Clutter.KEY_KP_Up:
            if (ctrl)
                m.first();
            else
                m.move(-1);
            break;
        case Clutter.KEY_Down:
        case Clutter.KEY_KP_Down:
            if (ctrl)
                m.last();
            else
                m.move(1);
            break;
        case Clutter.KEY_Page_Up:
            m.moveBy(-G.maxRows);
            break;
        case Clutter.KEY_Page_Down:
            m.moveBy(G.maxRows);
            break;
        case Clutter.KEY_Return:
        case Clutter.KEY_KP_Enter:
        case Clutter.KEY_ISO_Enter:
            effect = m.activate(ctrl);
            break;
        case Clutter.KEY_Right:
            handled = caretAtEnd() && m.openSelected();
            break;
        case Clutter.KEY_Left:
            handled = text === '' && m.back();
            break;
        case Clutter.KEY_BackSpace:
            if (ctrl && text) {
                m.setQuery('');
            } else {
                handled = text === '' && m.back();
            }
            break;
        case Clutter.KEY_Tab:
        case Clutter.KEY_ISO_Left_Tab:
            m.toggleActions();
            break;
        case Clutter.KEY_Escape:
            effect = m.escape();
            break;
        default:
            handled = false;
        }

        if (!handled && ctrl) {
            handled = true;
            switch (key) {
            case Clutter.KEY_p:
                m.move(-1);
                break;
            case Clutter.KEY_n:
                m.move(1);
                break;
            case Clutter.KEY_k:
                m.toggleActions();
                break;
            case Clutter.KEY_d:
                m.toggleFavorite();
                break;
            case Clutter.KEY_r:
                this._message = {text: 'Reloaded', error: false};
                this.invalidate();
                break;
            case Clutter.KEY_comma:
                this.close();
                this._host.openPreferences();
                return Clutter.EVENT_STOP;
            default:
                handled = false;
            }
        }
        if (!handled)
            return Clutter.EVENT_PROPAGATE;
        if (effect)
            this._apply(effect);
        if (this.isOpen) {
            this._syncEntry();
            this._render();
        }
        return Clutter.EVENT_STOP;
    }

    private _apply(effect: Effect): void {
        if (effect.kind === 'close') {
            this.close();
            return;
        }
        if (effect.kind !== 'run')
            return;
        if (effect.close) {
            this.close();
            // Run after the grab is gone, so focus is back on the window an action targets.
            GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                this._run(effect);
                return GLib.SOURCE_REMOVE;
            });
        } else {
            this._run(effect);
            this.invalidate();
        }
    }

    private _run(effect: Extract<Effect, {kind: 'run'}>): void {
        try {
            effect.run();
        } catch (e) {
            logError(e as Error, `[Ondara] menu: ${effect.id}`);
            if (this.isOpen)
                this._message = {text: String((e as Error).message ?? e), error: true};
            else
                Main.notify('Ondara', `Couldn't run that: ${(e as Error).message ?? e}`);
        }
    }

    private _syncEntry(): void {
        if (!this._entry || !this._model)
            return;
        if (this._entry.get_text() !== this._model.query) {
            this._syncingText = true;
            this._entry.set_text(this._model.query);
            this._syncingText = false;
        }
    }

    // ------------------------------------------------------------ rendering

    /**
     * Rebuild the panel from the model. Never re-entrant: destroying the row
     * under a pressed pointer makes Clutter repick at once and deliver events
     * to the rows that are still being torn down, and a nested
     * destroy_all_children() aborts the whole shell (and the session with it).
     */
    private _render(): void {
        if (this._rendering) {
            this._renderAgain = true;
            return;
        }
        this._rendering = true;
        try {
            do {
                this._renderAgain = false;
                this._renderOnce();
            } while (this._renderAgain && this.isOpen);
        } finally {
            this._rendering = false;
            this._renderAgain = false;
        }
    }

    private _renderOnce(): void {
        const m = this._model;
        if (!m || !this._frame || !this._list || !this._inner)
            return;
        const c = menuColors(this._host.palette());

        const keys = m.showsKeys;
        const width = keys ? G.keysWidth : G.width;
        const border = c.border.length > 1
            ? `background-gradient-direction: horizontal; background-gradient-start: ${c.border[0]}; background-gradient-end: ${c.border[1]};`
            : `background-color: ${c.border[0]};`;
        this._frame.set_style(
            `${border} padding: ${G.border}px; border-radius: ${G.cornerRadius}px;` +
            `box-shadow: none; font-family: ${FONT};`);
        this._inner.set_style(
            `background-color: ${withAlpha(c.background, G.backgroundOpacity)}; padding: ${G.padding}px;` +
            `spacing: ${G.gap}px; font-family: ${FONT}; font-size: ${G.fontSize}px; color: ${c.foreground};`);
        this._entry!.set_style(
            `font-family: ${FONT}; font-size: ${G.searchSize}px; color: ${c.foreground};` +
            `caret-color: ${c.caret}; selection-background-color: ${c.selectionBackground};` +
            `selected-color: ${c.selectionForeground}; background: none; border: none; box-shadow: none;` +
            `padding: 0 ${G.inset - G.border}px; min-height: ${G.searchHeight}px; height: ${G.searchHeight}px;`);
        this._hint!.set_style(`color: ${c.placeholder}; font-size: ${G.searchSize}px;`);

        const crumb = m.focusItem ? [...m.breadcrumb, m.focusItem.title] : m.breadcrumb;
        this._crumb!.text = m.globalFallback ? 'Everything' : crumb.join(' › ');
        this._crumb!.visible = this._crumb!.text !== '';
        this._crumb!.set_style(`color: ${c.breadcrumb}; font-size: ${G.hintSize}px; padding-right: 4px; max-width: ${Math.round(width * 0.45)}px;`);

        this._list.destroy_all_children();
        this._rows = [];
        this._list.set_style(`spacing: ${G.rowSpacing}px;`);
        if (m.rows.length === 0) {
            const empty = label(m.query ? 'No matches' : 'Nothing here', `color: ${c.muted}; padding: 0 ${G.inset}px; min-height: ${G.rowHeight}px;`);
            this._list.add_child(empty);
        }
        m.rows.forEach((row, i) => {
            const actor = this._rowActor(row, i, i === m.selection, keys, c);
            this._rows.push(actor);
            this._list!.add_child(actor);
        });

        const visible = Math.max(1, Math.min(G.maxRows, m.rows.length));
        const listHeight = visible * G.rowHeight + (visible - 1) * G.rowSpacing;
        this._scroll!.set_style(`height: ${listHeight}px;`);

        const msg = this._message ?? (m.globalFallback ? {text: `Nothing in ${m.breadcrumb.join(' › ')}; showing everything`, error: false} : null);
        this._footer!.visible = !!msg;
        if (msg) {
            this._footer!.text = msg.text;
            this._footer!.set_style(`color: ${msg.error ? c.error : c.hint}; font-size: ${G.hintSize}px; padding: 0 ${G.inset}px;`);
        }

        this._place(width);
        this._scrollToSelection();
    }

    private _place(width: number): void {
        const monitor = Main.layoutManager.currentMonitor ?? Main.layoutManager.primaryMonitor;
        if (!monitor || !this._frame)
            return;
        this._frame.width = Math.min(width, monitor.width - 32);
        // The top edge stays put while the list grows and shrinks: center the tallest panel.
        const tallest = 2 * G.border + 2 * G.padding + G.searchHeight + G.gap +
            G.maxRows * G.rowHeight + (G.maxRows - 1) * G.rowSpacing;
        this._frame.set_position(
            Math.round(monitor.x + (monitor.width - this._frame.width) / 2),
            Math.round(monitor.y + Math.max(32, (monitor.height - tallest) / 2)));
    }

    private _scrollToSelection(): void {
        const adj = this._list?.vadjustment;
        const m = this._model;
        if (!adj || !m)
            return;
        const step = G.rowHeight + G.rowSpacing;
        const top = m.selection * step;
        const page = G.maxRows * step - G.rowSpacing;
        let value = adj.value;
        if (top < value)
            value = top;
        else if (top + G.rowHeight > value + page)
            value = top + G.rowHeight - page;
        adj.value = Math.max(0, value);
    }

    private _rowActor(row: Row, index: number, selected: boolean, keys: boolean, c: MenuColors): St.Widget {
        const fg = selected ? c.selectionForeground : c.foreground;
        const quiet = c.hint;
        const box = new St.BoxLayout({
            style_class: 'ondara-menu-row',
            reactive: true,
            track_hover: true,
            x_expand: true,
            style: `min-height: ${G.rowHeight}px; height: ${G.rowHeight}px; padding: 0 ${G.inset}px;` +
                `spacing: ${Math.max(14, Math.round(G.icon * 0.8))}px; border-radius: ${G.rowRadius}px; color: ${fg};` +
                (selected ? `background-color: ${c.selectionBackground};` : ''),
        });

        if (row.type === 'item' && row.item.heading) {
            box.reactive = false;
            box.add_child(new St.Label({
                text: row.item.title,
                y_align: Clutter.ActorAlign.END,
                style: `color: ${c.accent}; font-size: ${G.subtitleSize}px; padding-bottom: 4px;`,
            }));
            return box;
        }

        // Follow the pointer only when it really moves. Every render rebuilds the
        // rows, so a resting pointer "enters" the new row under it each time;
        // selecting on enter would snatch the selection back from the keyboard.
        box.connect('motion-event', (_a: Clutter.Actor, event: Clutter.Event) => {
            const [x, y] = event.get_coords();
            const moved = x !== this._pointer[0] || y !== this._pointer[1];
            this._pointer = [x, y];
            // Rows being torn down mid-render still get events; they are stale.
            if (!moved || this._rendering)
                return Clutter.EVENT_PROPAGATE;
            if (this._model && this._model.selection !== index) {
                this._model.select(index);
                this._render();
            }
            return Clutter.EVENT_PROPAGATE;
        });
        box.connect('button-release-event', () => {
            if (!this._model || this._rendering)
                return Clutter.EVENT_STOP;
            this._model.select(index);
            const effect = this._model.activate();
            this._apply(effect);
            if (this.isOpen) {
                this._syncEntry();
                this._render();
            }
            return Clutter.EVENT_STOP;
        });

        if (row.type === 'confirm') {
            box.add_child(this._icon(row.yes ? 'dialog-warning-symbolic' : 'go-previous-symbolic', row.yes ? c.warning : fg));
            box.add_child(label(row.label, `color: ${fg};`, true));
            return box;
        }
        if (row.type === 'action') {
            box.add_child(this._icon(row.action.icon ?? 'go-next-symbolic', fg));
            box.add_child(label(row.action.title, `color: ${fg};`, true));
            if (row.action.hint)
                box.add_child(label(row.action.hint, `color: ${quiet}; font-size: ${G.hintSize}px;`));
            return box;
        }

        const item = row.item;
        if (keys && item.kind === 'info') {
            // KEY  → Action, like a cheat sheet.
            box.add_child(label(item.hint ?? '', `color: ${selected ? fg : c.accent}; min-width: 210px; width: 210px;`));
            box.add_child(label('→', `color: ${quiet};`));
            box.add_child(label(item.title, `color: ${fg};`, true));
            return box;
        }

        box.add_child(this._itemIcon(item, fg));
        box.add_child(label(item.title, `color: ${fg};${item.kind === 'info' ? ' opacity: 0.85;' : ''}`, true));
        if (row.favorite || item.current)
            box.add_child(label(item.current ? '●' : '★', `color: ${selected ? fg : c.accent}; font-size: ${G.hintSize}px;`));
        if (item.hint)
            box.add_child(label(item.hint, `color: ${quiet}; font-size: ${G.hintSize}px;`));
        if (item.kind === 'category')
            box.add_child(label('›', `color: ${selected ? fg : quiet};`));
        return box;
    }

    private _icon(name: string, color: string): St.Icon {
        return new St.Icon({icon_name: name, icon_size: G.icon, style: `color: ${color};`, y_align: Clutter.ActorAlign.CENTER});
    }

    private _itemIcon(item: MenuItem, color: string): St.Widget {
        if (item.swatch && item.swatch.length > 0) {
            const [a, b] = item.swatch;
            const fill = b
                ? `background-gradient-direction: horizontal; background-gradient-start: ${a}; background-gradient-end: ${b};`
                : `background-color: ${a};`;
            return new St.Widget({
                style: `${fill} width: ${G.icon}px; height: ${G.icon}px; border-radius: 4px;`,
                y_align: Clutter.ActorAlign.CENTER,
            });
        }
        if (item.gicon)
            return new St.Icon({gicon: item.gicon as never, icon_size: G.icon, y_align: Clutter.ActorAlign.CENTER});
        return this._icon(item.icon ?? 'go-next-symbolic', color);
    }
}
