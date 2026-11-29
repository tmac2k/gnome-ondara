// TilingManager: owns the model and wires Mutter events and keybindings to it.
//
// Data flow (§11.3): Mutter event or keybinding -> core/ops mutates the model
// -> core/layout computes target geometry -> adapters/apply moves windows.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {
    computeLayout, dropTargetAt, pixelsToFraction, type LayoutResult,
} from './core/layout.js';
import {
    allWindows, deserializeStrip, findWindow, focusedWindow, serializeStrip,
    type SerializedStrip, type Strip,
} from './core/model.js';
import * as ops from './core/ops.js';
import {parseWidth} from './core/rules.js';
import {WindowPlacer} from './adapters/apply.js';
import {isAnyMaximized, isClickFocus, releaseCompat, unmaximize} from './adapters/compat.js';
import {KeybindingManager, type Action} from './adapters/keybindings.js';
import {openBrowser, openTerminal} from './adapters/launch.js';
import {LockScreenDelay} from './adapters/lock-screen.js';
import {ShellPatches, ShellState, WorkspacePopupPatch} from './adapters/overview.js';
import type {SettingsAdapter} from './adapters/settings.js';
import {classify, guard, isIgnorable, WindowTracker} from './adapters/windows.js';
import {ThemeService} from './adapters/theme.js';
import {PanelStyle} from './ui/panel-style.js';
import {WorkspacePrefs} from './adapters/workspace-prefs.js';
import {
    monitorInfo, neighborMonitor, StripRegistry, workAreaFor, type StripRef,
} from './adapters/workspaces.js';
import {MenuController, type MenuHostInfo} from './menu.js';
import {FocusBorder} from './ui/border.js';
import {Minimap} from './ui/indicator.js';
import {WorkspaceBar} from './ui/workspace-bar.js';
import {Logo} from './ui/logo.js';

interface WinRec {
    win: Meta.Window;
    id: number;
    /** The strip this window is tiled in, or null when floating. */
    ref: StripRef | null;
    /** Floating because the user toggled it (Super+T). */
    userFloat: boolean;
    /** Where a minimized window was, to put it back (§3). */
    minimizedSlot: {ref: StripRef; col: number; row: number; width: number; anchor: number | null} | null;
    dragFrom: {width: number} | null;
    resizing: boolean;
}

interface SavedState {
    version: 1;
    strips: {workspace: number | null; monitor: number; strip: SerializedStrip}[];
    userFloat: number[];
}

/** Ignore pointer-driven focus changes for this long after we scroll (§12.9). */
const SLOPPY_FOCUS_GRACE_MS = 350;

const CONFLICTING_EXTENSIONS: Record<string, string> = {
    'tiling-assistant@ubuntu.com': 'Tiling Assistant',
    'tiling-assistant@leleat-on-github': 'Tiling Assistant',
    'forge@jmmaranan.com': 'Forge',
    'pop-shell@system76.com': 'Pop Shell',
    'tilingshell@ferrarodomenico.com': 'Tiling Shell',
    'gTile@vibou': 'gTile',
};

const PAPERWM_UUIDS = ['paperwm@paperwm.github.com', 'paperwm@hedning:matrix.org'];

function now(): number {
    return GLib.get_monotonic_time() / 1000;
}

export class TilingManager {
    private _settings: SettingsAdapter;
    private _registry = new StripRegistry();
    private _placer = new WindowPlacer();
    private _keybindings: KeybindingManager;
    private _patches = new ShellPatches();
    private _workspacePopup = new WorkspacePopupPatch();
    private _lockScreen = new LockScreenDelay();
    private _shell = new ShellState();
    private _minimap = new Minimap();
    private _workspaceBar: WorkspaceBar;
    private _logo: Logo;
    private _workspacePrefs: WorkspacePrefs;
    private _theme: ThemeService;
    private _panelStyle: PanelStyle;
    private _menu: MenuController;
    private _tracker: WindowTracker;
    private _recs = new Map<Meta.Window, WinRec>();
    private _byId = new Map<number, WinRec>();
    private _borders: FocusBorder[] = [];
    private _layouts = new Map<Strip, LayoutResult>();
    private _signals: [{disconnect(id: number): void}, number][] = [];
    private _sources = new Set<number>();
    private _mutterSettings: Gio.Settings | null = null;

    private _intendedFocus: Meta.Window | null = null;
    private _ignoreFocusUntil = 0;
    /** After closing the focused tile, focus its neighbor (§3), not GNOME's MRU pick. */
    private _closeFocus: {win: Meta.Window; ref: StripRef; until: number} | null = null;
    private _pendingMaximize = new Set<Meta.Window>();
    private _focusMonitor = 0;
    private _enabled = false;
    /** Scrolling mode is running (strips, tracker, borders). */
    private _tiling = false;
    private _restoring = false;

    constructor(settings: SettingsAdapter, info: MenuHostInfo & {path: string}) {
        this._settings = settings;
        this._keybindings = new KeybindingManager(settings);
        this._workspacePrefs = new WorkspacePrefs(settings);
        this._theme = new ThemeService(settings);
        this._panelStyle = new PanelStyle(() => this._theme.chosen);
        this._menu = new MenuController(settings, this._theme, info);
        this._logo = new Logo(info.path, () => this._menu.toggle());
        this._workspaceBar = new WorkspaceBar(() => settings.config.alwaysShownWorkspaces, () => this._theme.accent);
        this._tracker = new WindowTracker({
            ready: w => this._onReady(w),
            unmanaging: w => this._onUnmanaging(w),
            workspaceChanged: w => this._onWorkspaceChanged(w),
            minimizedChanged: w => this._onMinimizedChanged(w),
            fullscreenChanged: w => this._onFullscreenChanged(w),
            maximizedChanged: w => this._onMaximizedChanged(w),
            sizeChanged: w => this._onGeometryChanged(w, true),
            positionChanged: w => this._onGeometryChanged(w, false),
            stateChanged: w => this._reclassify(w),
            titleChanged: w => this._reclassify(w),
            shown: w => this._placer.reassertVisibility(w),
        }, w => this._unmanageOnError(w));
    }

    // ---------------------------------------------------------------- lifecycle

    enable(): void {
        if (PAPERWM_UUIDS.some(isExtensionActive)) {
            Main.notify('Ondara is inactive',
                'PaperWM is enabled. Ondara and PaperWM cannot run at the same time; disable PaperWM and re-enable Ondara.');
            return;
        }
        this._enabled = true;
        const tiling = this._settings.config.windowMode === 'scrolling';

        // Always on, in either window mode: keys for the menu, terminal and
        // browser, the Super menu, themes, and the workspace settings.
        const handlers = this._actionHandlers();
        this._keybindings.enable(handlers, tiling);
        this._menu.enable(handlers);
        this._settings.onChanged(key => this._onSettingChanged(key));
        this._theme.syncApps();
        this._panelStyle.enable();
        this._logo.enable();
        if (this._settings.config.numberedIndicator)
            this._workspaceBar.enable();
        this._workspacePrefs.sync();
        if (this._settings.config.hideWorkspacePopup)
            this._workspacePopup.enable();
        this._lockScreen.enable(this._settings.config.lockBlankDelay);

        if (tiling)
            this._startTiling();
    }

    disable(): void {
        if (!this._enabled)
            return;
        this._enabled = false;
        this._stopTiling();

        this._menu.disable();
        this._keybindings.disable();
        this._workspaceBar.disable();
        this._logo.disable();
        this._panelStyle.disable();
        this._workspacePrefs.restore();
        this._workspacePopup.disable();
        this._lockScreen.disable();
        this._theme.destroy();
    }

    /** Switch between scrolling and floating at runtime (the window-mode setting). */
    private _setWindowMode(tiling: boolean): void {
        if (tiling === this._tiling)
            return;
        if (tiling) {
            this._keybindings.setTiling(true);
            this._startTiling();
        } else {
            // Saves the layout, so switching back to scrolling restores it.
            this._stopTiling();
            this._keybindings.setTiling(false);
        }
    }

    /** Take over window placement: Scrolling mode. */
    private _startTiling(): void {
        if (this._tiling)
            return;
        this._tiling = true;
        this._warnAboutConflicts();

        this._patches.enable(w => this._placer.isOffscreen(w));
        this._shell.onChange = guard('shell-state', () => this._updateBorders());
        this._shell.enable();

        this._connect(global.display, 'notify::focus-window', () => this._onFocusChanged());
        this._connect(global.display, 'grab-op-begin', (_d: Meta.Display, win: Meta.Window, op: Meta.GrabOp) => this._onGrabBegin(win, op));
        this._connect(global.display, 'grab-op-end', (_d: Meta.Display, win: Meta.Window, op: Meta.GrabOp) => this._onGrabEnd(win, op));
        this._connect(global.display, 'restacked', () => this._syncBorders());
        this._connect(global.display, 'workareas-changed', () => this._relayoutAll(false));
        this._connect(global.workspace_manager, 'workspace-switched', () => this._onWorkspaceSwitched());
        this._connect(global.workspace_manager, 'workspace-removed', () => this._pruneWorkspaces());
        this._connect(Main.layoutManager, 'monitors-changed', () => this._onMonitorsChanged());
        this._connect(St.Settings.get(), 'notify::accent-color', () => this._borders.forEach(b => b.refreshStyle()));

        this._mutterSettings = new Gio.Settings({schema_id: 'org.gnome.mutter'});
        this._connect(this._mutterSettings, 'changed::workspaces-only-on-primary', () => this._rebuildAll());

        if (this._settings.config.showIndicator)
            this._minimap.enable();

        this._createBorders();

        // Adopt existing windows, restoring the saved layout when possible (§7).
        this._restoring = true;
        const existing = this._tracker.enable();
        this._restoring = false;
        this._adoptExisting(existing);
    }

    /** Hand every window back to GNOME as a normal floating window. */
    private _stopTiling(): void {
        if (!this._tiling)
            return;
        this._tiling = false;
        this._saveState();

        this._tracker.disable();
        for (const [obj, id] of this._signals)
            obj.disconnect(id);
        this._signals = [];
        for (const id of this._sources)
            GLib.source_remove(id);
        this._sources.clear();

        this._patches.disable();
        this._shell.disable();
        this._minimap.disable();
        this._borders.forEach(b => b.destroy());
        this._borders = [];

        // Put every window somewhere sensible on-screen (§9 "Clean disable").
        for (const rec of this._recs.values()) {
            if (!this._placer.isManaged(rec.win))
                continue;
            const ref = rec.ref ?? this._registry.active(Math.max(0, rec.win.get_monitor()));
            this._placer.release(rec.win, {workArea: ref ? workAreaFor(ref) : undefined});
        }
        this._recs.clear();
        this._byId.clear();
        this._registry.clear();
        this._layouts.clear();
        this._mutterSettings = null;
        this._intendedFocus = null;
        this._closeFocus = null;
        this._pendingMaximize.clear();
        releaseCompat();
    }

    private _connect(obj: object, signal: string, cb: (...args: never[]) => void): void {
        const o = obj as {connect(s: string, cb: (...a: never[]) => void): number; disconnect(id: number): void};
        this._signals.push([o, o.connect(signal, guard(signal, cb as (...a: unknown[]) => void))]);
    }

    private _idle(fn: () => void): void {
        const id = GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
            this._sources.delete(id);
            guard('idle', fn)();
            return GLib.SOURCE_REMOVE;
        });
        this._sources.add(id);
    }

    private _warnAboutConflicts(): void {
        const active = Object.entries(CONFLICTING_EXTENSIONS)
            .filter(([uuid]) => isExtensionActive(uuid))
            .map(([, name]) => name);
        if (active.length > 0) {
            Main.notify('Ondara: conflicting extension enabled',
                `${[...new Set(active)].join(', ')} also manages window tiling and keyboard shortcuts. ` +
                'Disable it for Ondara to work reliably.');
        }
    }

    // ---------------------------------------------------------------- persistence

    private _saveState(): void {
        const strips: SavedState['strips'] = [];
        for (const ref of this._registry.all()) {
            if (ref.strip.columns.length === 0)
                continue;
            strips.push({
                workspace: ref.workspace ? ref.workspace.index() : null,
                monitor: ref.monitor,
                strip: serializeStrip(ref.strip),
            });
        }
        const userFloat = [...this._recs.values()].filter(r => r.userFloat).map(r => r.id);
        const state: SavedState = {version: 1, strips, userFloat};
        this._settings.setJson('saved-state', state);
    }

    private _adoptExisting(windows: Meta.Window[]): void {
        const saved = this._settings.getJson<SavedState | null>('saved-state', null);
        this._settings.setJson('saved-state', null);
        const byId = new Map<number, Meta.Window>();
        for (const w of windows)
            byId.set(w.get_stable_sequence(), w);

        const userFloat = new Set(saved?.userFloat ?? []);
        for (const w of windows)
            this._ensureRec(w).userFloat = userFloat.has(w.get_stable_sequence());

        const tileable = (w: Meta.Window) => {
            const rec = this._recs.get(w);
            return !!rec && !rec.userFloat && !w.minimized && classify(w, this._settings.config.floatRules).tile;
        };

        if (saved?.version === 1) {
            const nMonitors = Main.layoutManager.monitors.length;
            for (const s of saved.strips) {
                if (s.monitor >= nMonitors)
                    continue;
                const ws = s.workspace === null ? null : global.workspace_manager.get_workspace_by_index(s.workspace);
                const ref = this._registry.get(ws, s.monitor);
                if (!ref || ref.strip.columns.length > 0)
                    continue;
                const strip = deserializeStrip(s.strip, id => {
                    const w = byId.get(id);
                    if (!w || !tileable(w) || this._recs.get(w)!.ref)
                        return false;
                    return ref.workspace === null || w.located_on_workspace(ref.workspace);
                });
                ref.strip = strip;
                for (const id of allWindows(strip))
                    this._recs.get(byId.get(id)!)!.ref = ref;
            }
        }

        // Everything not restored: add per strip in on-screen x order.
        const rest = windows
            .filter(w => tileable(w) && !this._recs.get(w)!.ref)
            .sort((a, b) => a.get_frame_rect().x - b.get_frame_rect().x);
        const width = this._settings.config.defaultColumnWidth;
        for (const w of rest) {
            const ref = this._refForWindow(w);
            if (!ref)
                continue;
            const rec = this._recs.get(w)!;
            ops.insertColumnAt(ref.strip, rec.id, this._ruleWidth(w, ref) ?? width, ref.strip.columns.length, false);
            rec.ref = ref;
        }

        // Sync model focus with GNOME's focus window.
        const fw = global.display.focus_window;
        const frec = fw ? this._recs.get(fw) : null;
        if (frec?.ref) {
            ops.focusWindow(frec.ref.strip, frec.id);
            this._focusMonitor = frec.ref.monitor;
        }
        this._relayoutAll(false);
    }

    // ---------------------------------------------------------------- records

    private _ensureRec(win: Meta.Window): WinRec {
        let rec = this._recs.get(win);
        if (!rec) {
            rec = {
                win, id: win.get_stable_sequence(), ref: null, userFloat: false,
                minimizedSlot: null, dragFrom: null, resizing: false,
            };
            this._recs.set(win, rec);
            this._byId.set(rec.id, rec);
        }
        return rec;
    }

    private _refForWindow(win: Meta.Window): StripRef | null {
        const monitor = Math.max(0, win.get_monitor());
        if (this._registry.isFixedMonitor(monitor))
            return this._registry.get(null, monitor);
        const ws = win.get_workspace();
        return ws ? this._registry.get(ws, monitor) : null;
    }

    private _ruleWidth(win: Meta.Window, ref: StripRef): number | null {
        const c = classify(win, this._settings.config.floatRules);
        if (!c.tile || !c.rule.width)
            return null;
        const usable = workAreaFor(ref).width - 2 * this._settings.config.outerMargin;
        return parseWidth(c.rule.width, usable, this._settings.config.gap);
    }

    /** Add a window to a strip as a new column (§3 "New normal window"). */
    private _tile(rec: WinRec, ref: StripRef | null = this._refForWindow(rec.win)): void {
        if (rec.ref || !ref)
            return;
        const cfg = this._settings.config;
        const strip = ref.strip;
        const ruleWidth = this._ruleWidth(rec.win, ref);
        // A window opening alone fills the viewport (minus the outer margin);
        // once a second window arrives, an auto-widened column goes back to
        // the default width so both fit side by side.
        const alone = strip.columns.length === 0;
        const width = ruleWidth ?? (alone ? 1 : cfg.defaultColumnWidth);
        if (!alone) {
            for (const c of strip.columns) {
                if (c.autoWidened && c.width >= 0.999 && !c.maximized)
                    c.width = cfg.defaultColumnWidth;
                c.autoWidened = false;
            }
        }
        const focused = global.display.focus_window === rec.win;
        if (focused) {
            ops.insertWindow(strip, rec.id, width, cfg.newWindowPosition);
        } else {
            // Didn't get focus (e.g. focus-stealing prevention): insert, but
            // don't move focus or scroll to it (§12.9).
            const index = cfg.newWindowPosition === 'end' || strip.focusedCol < 0
                ? strip.columns.length : strip.focusedCol + 1;
            ops.insertColumnAt(strip, rec.id, width, index, false);
        }
        if (alone && ruleWidth === null) {
            const pos = findWindow(strip, rec.id);
            if (pos)
                strip.columns[pos.col].autoWidened = true;
        }
        rec.ref = ref;
        if (focused)
            this._focusMonitor = ref.monitor;
        this._relayout(ref);
    }

    /** Remove a window from its strip and leave it floating. */
    private _untile(rec: WinRec, opts: {center?: boolean; relayout?: boolean} = {}): StripRef | null {
        const ref = rec.ref;
        if (!ref)
            return null;
        ops.removeWindow(ref.strip, rec.id);
        rec.ref = null;
        this._placer.release(rec.win, {center: opts.center, workArea: workAreaFor(ref)});
        if (opts.relayout !== false)
            this._relayout(ref);
        return ref;
    }

    private _unmanageOnError(win: Meta.Window): void {
        const rec = this._recs.get(win);
        if (!rec)
            return;
        log(`[Ondara] unmanaging window "${win.get_title()}" after an error`);
        rec.userFloat = true;
        try {
            this._untile(rec);
        } catch {
            this._placer.forget(win);
        }
    }

    // ---------------------------------------------------------------- layout

    private _relayout(ref: StripRef, opts: {animate?: boolean; center?: boolean} = {}): void {
        const cfg = this._settings.config;
        const layout = computeLayout(ref.strip, workAreaFor(ref), {
            gap: cfg.gap,
            outerMargin: cfg.outerMargin,
            scrollPolicy: cfg.scrollPolicy,
            centerSingleColumn: cfg.centerSingleColumn,
            centerFocused: opts.center,
            noEdgeClamp: opts.center,
        });
        ref.strip.scroll = layout.scroll;
        this._layouts.set(ref.strip, layout);

        const monitor = monitorInfo(ref.monitor);
        const animate = (opts.animate ?? true) && this._registry.isActive(ref) &&
            !this._shell.overviewVisible && cfg.animationDuration > 0;
        for (const t of layout.tiles) {
            const rec = this._byId.get(t.id);
            if (!rec) {
                ops.removeWindow(ref.strip, t.id); // stale; shouldn't happen
                continue;
            }
            const win = rec.win;
            if (win.fullscreen || win.minimized || rec.dragFrom)
                continue;
            this._placer.place(win, t.rect, monitor, animate, cfg.animationDuration);
        }
        this._updateBorders();
        if (ref.monitor === this._focusMonitor && this._registry.isActive(ref))
            this._minimap.update(ref.strip, layout);
    }

    private _relayoutAll(animate: boolean): void {
        for (const ref of this._registry.all())
            this._relayout(ref, {animate});
        this._updateBorders();
    }

    private _rebuildAll(): void {
        const tiled = [...this._recs.values()].filter(r => r.ref);
        const focus = global.display.focus_window;
        for (const r of tiled)
            r.ref = null;
        this._registry.clear();
        this._layouts.clear();
        tiled.sort((a, b) => this._placer.visualRect(a.win).x - this._placer.visualRect(b.win).x);
        for (const rec of tiled) {
            const ref = this._refForWindow(rec.win);
            if (!ref)
                continue;
            ops.insertColumnAt(ref.strip, rec.id, this._settings.config.defaultColumnWidth, ref.strip.columns.length, rec.win === focus);
            rec.ref = ref;
        }
        this._relayoutAll(false);
    }

    // ---------------------------------------------------------------- borders

    private _createBorders(): void {
        this._borders.forEach(b => b.destroy());
        this._borders = Main.layoutManager.monitors.map(() => new FocusBorder(this._settings.config, () => this._theme.accent));
    }

    private _syncBorders(): void {
        this._borders.forEach(b => b.sync());
    }

    private _updateBorders(): void {
        if (!this._tiling)
            return;
        const cfg = this._settings.config;
        const hidden = this._shell.overviewVisible || this._shell.locked || cfg.borderWidth <= 0;
        const fw = global.display.focus_window;
        const frec = fw ? this._recs.get(fw) : null;

        this._borders.forEach((border, monitor) => {
            if (hidden)
                return border.track(null);

            // Focus on a floating window on this monitor.
            if (fw && frec && !frec.ref && fw.get_monitor() === monitor) {
                if (cfg.borderOnFloating && !fw.fullscreen)
                    return border.track({win: fw, active: true});
            }

            const ref = this._registry.active(monitor);
            const id = ref ? focusedWindow(ref.strip) : null;
            const rec = id !== null ? this._byId.get(id) : null;
            if (!ref || !rec || rec.win.fullscreen || rec.win.minimized)
                return border.track(null);
            const col = ref.strip.columns[ref.strip.focusedCol];
            if (col?.maximized && !cfg.borderOnMaximizedColumn)
                return border.track(null);
            const active = !!fw && (fw === rec.win || rootTransient(fw) === rec.win);
            border.track({win: rec.win, active});
        });
    }

    // ---------------------------------------------------------------- window events

    private _onReady(win: Meta.Window): void {
        const rec = this._ensureRec(win);
        if (this._restoring)
            return; // adopted in bulk by _adoptExisting
        if (rec.userFloat || win.minimized)
            return;
        if (classify(win, this._settings.config.floatRules).tile)
            this._tile(rec);
        else
            this._updateBorders();
    }

    private _onUnmanaging(win: Meta.Window): void {
        const rec = this._recs.get(win);
        this._recs.delete(win);
        this._placer.forget(win);
        if (!rec)
            return;
        this._byId.delete(rec.id);
        if (this._intendedFocus === win)
            this._intendedFocus = null;
        if (this._closeFocus?.win === win)
            this._closeFocus = null;
        const ref = rec.ref;
        if (!ref)
            return;
        const wasFocused = focusedWindow(ref.strip) === rec.id;
        ops.removeWindow(ref.strip, rec.id);
        rec.ref = null;
        this._relayout(ref);
        // Focus the neighbor per §3, overriding GNOME's own (MRU) choice.
        const nextId = focusedWindow(ref.strip);
        const next = nextId !== null ? this._byId.get(nextId) : null;
        if (wasFocused && next && this._registry.isActive(ref)) {
            this._closeFocus = {win: next.win, ref, until: now() + SLOPPY_FOCUS_GRACE_MS};
            this._idle(() => {
                if (this._closeFocus?.win === next.win && this._recs.has(next.win))
                    this._activateFocused(ref);
            });
        }
    }

    private _onWorkspaceChanged(win: Meta.Window): void {
        const rec = this._recs.get(win);
        if (!rec?.ref || rec.ref.workspace === null)
            return;
        const ws = win.get_workspace();
        if (!ws) {
            this._untile(rec); // became sticky: float (§3)
            return;
        }
        if (ws === rec.ref.workspace)
            return;
        // Moved via GNOME UI: append after the destination's focused column (§3).
        const old = rec.ref;
        ops.removeWindow(old.strip, rec.id);
        rec.ref = null;
        this._relayout(old, {animate: false});
        this._tile(rec, this._registry.get(ws, old.monitor));
    }

    private _onMinimizedChanged(win: Meta.Window): void {
        const rec = this._recs.get(win);
        if (!rec)
            return;
        const keepSlot = this._settings.config.keepMinimizedSlot;
        if (win.minimized) {
            if (!rec.ref)
                return;
            if (keepSlot) {
                this._updateBorders();
                return;
            }
            const ref = rec.ref;
            const pos = findWindow(ref.strip, rec.id);
            const column = pos ? ref.strip.columns[pos.col] : null;
            // Remember a column-mate so a tucked window goes back into its column.
            const anchor = column?.tiles.find(t => t.id !== rec.id)?.id ?? null;
            rec.minimizedSlot = {
                ref,
                col: pos?.col ?? ref.strip.columns.length,
                row: pos?.row ?? 0,
                width: column?.width ?? this._settings.config.defaultColumnWidth,
                anchor,
            };
            ops.removeWindow(ref.strip, rec.id);
            rec.ref = null;
            this._placer.release(win);
            this._relayout(ref);
            return;
        }
        // Restored: put it back where it was.
        if (rec.ref) {
            this._relayout(rec.ref, {animate: false});
            return;
        }
        const slot = rec.minimizedSlot;
        rec.minimizedSlot = null;
        if (rec.userFloat || !classify(win, this._settings.config.floatRules).tile)
            return;
        if (slot && this._registry.all().includes(slot.ref)) {
            // Restoring a window focuses it (GNOME activates it right after).
            const anchorPos = slot.anchor !== null ? findWindow(slot.ref.strip, slot.anchor) : null;
            if (anchorPos)
                ops.insertTileAt(slot.ref.strip, rec.id, anchorPos.col, slot.row, true);
            else
                ops.insertColumnAt(slot.ref.strip, rec.id, slot.width, slot.col, true);
            rec.ref = slot.ref;
            this._relayout(slot.ref, {animate: false});
        } else {
            this._tile(rec);
        }
    }

    private _onFullscreenChanged(win: Meta.Window): void {
        const rec = this._recs.get(win);
        if (!rec?.ref)
            return;
        if (win.fullscreen) {
            // Leaves the strip visually; keeps its slot (§3).
            this._placer.release(win);
            this._updateBorders();
        } else {
            this._relayout(rec.ref, {animate: false});
        }
    }

    private _onMaximizedChanged(win: Meta.Window): void {
        const rec = this._recs.get(win);
        if (!rec?.ref || win.fullscreen || !isAnyMaximized(win) || this._pendingMaximize.has(win))
            return;
        // App/user asked to maximize: toggle "maximize column" instead (§3).
        // Mutter notifies horizontal and vertical separately; toggle once.
        this._pendingMaximize.add(win);
        this._idle(() => {
            this._pendingMaximize.delete(win);
            if (!rec.ref || !this._recs.has(win) || !isAnyMaximized(win))
                return;
            unmaximize(win);
            const pos = findWindow(rec.ref.strip, rec.id);
            if (!pos)
                return;
            const col = rec.ref.strip.columns[pos.col];
            ops.setColumnMaximized(rec.ref.strip, rec.id, !col.maximized);
            ops.focusWindow(rec.ref.strip, rec.id);
            this._relayout(rec.ref);
        });
    }

    private _onGeometryChanged(win: Meta.Window, sizeChanged: boolean): void {
        const rec = this._recs.get(win);
        if (!rec?.ref || rec.resizing || rec.dragFrom || win.fullscreen)
            return;
        this._placer.sync(win, sizeChanged);
    }

    private _reclassify(win: Meta.Window): void {
        const rec = this._recs.get(win);
        if (!rec || !this._tracker.isReady(win) || win.minimized || rec.userFloat)
            return;
        const tile = classify(win, this._settings.config.floatRules).tile;
        if (rec.ref && !tile)
            this._untile(rec, {center: true});
        else if (!rec.ref && tile && !rec.dragFrom)
            this._tile(rec);
    }

    private _onFocusChanged(): void {
        const win = global.display.focus_window;
        if (!win) {
            this._updateBorders();
            return;
        }
        const rec = this._recs.get(win);

        // GNOME picked a different tile of the same strip after a close.
        const cf = this._closeFocus;
        if (cf) {
            if (win === cf.win || now() > cf.until || !this._recs.has(cf.win)) {
                this._closeFocus = null;
            } else if (rec?.ref === cf.ref) {
                cf.win.activate(global.get_current_time());
                return;
            }
        }

        // Sloppy/mouse focus: a scroll moved windows under a still pointer.
        const intended = this._intendedFocus;
        if (intended && win !== intended && now() < this._ignoreFocusUntil && !isClickFocus() &&
            this._recs.has(intended) && rec?.ref) {
            intended.activate(global.get_current_time());
            return;
        }
        if (win === intended)
            this._intendedFocus = null;

        if (!rec?.ref) {
            this._focusMonitor = Math.max(0, win.get_monitor());
            this._updateBorders();
            return;
        }
        this._focusMonitor = rec.ref.monitor;
        // Alt+Tab, dock, notifications, overview: scroll to the window (§6).
        if (ops.focusWindow(rec.ref.strip, rec.id) || !this._isFullyVisible(rec))
            this._relayout(rec.ref);
        else
            this._updateBorders();
    }

    private _isFullyVisible(rec: WinRec): boolean {
        if (!rec.ref)
            return true;
        const layout = this._layouts.get(rec.ref.strip);
        if (!layout)
            return false;
        const pos = findWindow(rec.ref.strip, rec.id);
        const col = pos ? layout.columns[pos.col] : null;
        if (!col)
            return false;
        return col.x >= layout.scroll - 1 && col.x + col.width <= layout.scroll + layout.usable.width + 1;
    }

    private _onWorkspaceSwitched(): void {
        for (const ref of this._registry.all()) {
            if (this._registry.isActive(ref))
                this._relayout(ref, {animate: false});
        }
        this._updateBorders();
    }

    private _pruneWorkspaces(): void {
        const valid = new Set<Meta.Workspace>();
        for (let i = 0; i < global.workspace_manager.get_n_workspaces(); i++)
            valid.add(global.workspace_manager.get_workspace_by_index(i)!);
        for (const ref of this._registry.all()) {
            if (ref.workspace && !valid.has(ref.workspace)) {
                this._registry.dropWorkspace(ref.workspace);
                // Any window still there gets re-homed by workspace-changed.
                for (const id of allWindows(ref.strip)) {
                    const rec = this._byId.get(id);
                    if (rec?.ref === ref) {
                        rec.ref = null;
                        this._tile(rec);
                    }
                }
            }
        }
    }

    private _onMonitorsChanged(): void {
        const n = Main.layoutManager.monitors.length;
        const primary = global.display.get_primary_monitor();
        // Strips of removed monitors move onto the primary's strip (§5).
        for (const ref of this._registry.takeInvalid(n)) {
            const ws = ref.workspace ?? global.workspace_manager.get_active_workspace();
            const target = this._registry.get(ws, primary);
            if (!target)
                continue;
            for (const id of allWindows(ref.strip)) {
                const rec = this._byId.get(id);
                if (rec)
                    rec.ref = target;
            }
            ops.appendStrip(target.strip, ref.strip);
        }
        this._focusMonitor = Math.min(this._focusMonitor, n - 1);
        this._createBorders();
        this._relayoutAll(false);
    }

    // ---------------------------------------------------------------- mouse

    private _onGrabBegin(win: Meta.Window, op: Meta.GrabOp): void {
        const rec = win ? this._recs.get(win) : null;
        if (!rec?.ref)
            return;
        if (isMouseMove(op)) {
            // Floats while dragged (§3); dropping re-inserts it.
            const ref = rec.ref;
            const pos = findWindow(ref.strip, rec.id);
            rec.dragFrom = {width: pos ? ref.strip.columns[pos.col].width : this._settings.config.defaultColumnWidth};
            ops.removeWindow(ref.strip, rec.id);
            rec.ref = null;
            this._placer.release(win, {workArea: workAreaFor(ref)});
            this._relayout(ref);
        } else if (isResize(op)) {
            rec.resizing = true;
        }
    }

    private _onGrabEnd(win: Meta.Window, _op: Meta.GrabOp): void {
        const rec = win ? this._recs.get(win) : null;
        if (!rec)
            return;
        if (rec.dragFrom) {
            const width = rec.dragFrom.width;
            rec.dragFrom = null;
            const [px, py] = global.get_pointer();
            const monitor = global.display.get_current_monitor();
            const ref = this._registry.active(monitor);
            if (!ref || rec.userFloat || !classify(win, this._settings.config.floatRules).tile)
                return;
            const layout = this._layouts.get(ref.strip) ?? this._computeLayout(ref);
            const target = dropTargetAt(layout, px, py);
            if (target.kind === 'column')
                ops.insertColumnAt(ref.strip, rec.id, width, target.index, true);
            else
                ops.insertTileAt(ref.strip, rec.id, target.col, target.row, true);
            rec.ref = ref;
            this._focusMonitor = monitor;
            this._relayout(ref);
            this._activateFocused(ref);
            return;
        }
        if (rec.resizing) {
            rec.resizing = false;
            const ref = rec.ref;
            if (!ref)
                return;
            // A mouse resize sets the column width (and tile height share).
            const layout = this._layouts.get(ref.strip) ?? this._computeLayout(ref);
            const frame = win.get_frame_rect();
            const pos = findWindow(ref.strip, rec.id);
            if (pos) {
                const col = ref.strip.columns[pos.col];
                const cfg = this._settings.config;
                col.width = Math.min(1, pixelsToFraction(frame.width, layout.usable.width, cfg.gap));
                col.maximized = false;
                if (col.tiles.length > 1) {
                    const tile = layout.tiles.find(t => t.id === rec.id);
                    if (tile) {
                        const avail = layout.usable.height - cfg.gap * (col.tiles.length - 1);
                        ops.focusWindow(ref.strip, rec.id);
                        ops.resizeTileHeight(ref.strip, (frame.height - tile.rect.height) / avail);
                    }
                }
            }
            this._relayout(ref);
        }
    }

    private _computeLayout(ref: StripRef): LayoutResult {
        const cfg = this._settings.config;
        return computeLayout(ref.strip, workAreaFor(ref), {
            gap: cfg.gap, outerMargin: cfg.outerMargin, scrollPolicy: cfg.scrollPolicy,
            centerSingleColumn: cfg.centerSingleColumn,
        });
    }

    // ---------------------------------------------------------------- settings

    private _onSettingChanged(key: string): void {
        if (!this._enabled)
            return;
        const cfg = this._settings.config;
        // Keys, workspace settings and the theme all show up in the Super menu.
        this._menu.settingChanged();
        if (key.startsWith('keybinding-')) {
            this._keybindings.refresh();
            return;
        }
        // Settings that apply in either window mode.
        switch (key) {
        case 'window-mode':
            this._setWindowMode(cfg.windowMode === 'scrolling');
            return;
        case 'manage-workspace-keys':
        case 'numbered-workspace-keys':
            this._keybindings.refresh();
            return;
        case 'numbered-workspace-indicator':
            if (cfg.numberedIndicator)
                this._workspaceBar.enable();
            else
                this._workspaceBar.disable();
            return;
        case 'always-shown-workspaces':
            this._workspaceBar.refresh();
            return;
        case 'fixed-workspaces':
        case 'workspace-count':
            this._workspacePrefs.sync();
            return;
        case 'hide-workspace-popup':
            if (cfg.hideWorkspacePopup)
                this._workspacePopup.enable();
            else
                this._workspacePopup.disable();
            return;
        case 'lock-blank-delay':
            this._lockScreen.enable(cfg.lockBlankDelay);
            return;
        case 'disable-edge-tiling':
            if (cfg.disableEdgeTiling)
                this._keybindings.disableEdgeTiling();
            else
                this._keybindings.restoreEdgeTiling();
            return;
        case 'theme-backgrounds':
            this._theme.backgroundChanged();
            return;
        case 'theme':
            this._theme.themeChanged();
            this._borders.forEach(b => b.refreshStyle());
            this._workspaceBar.refresh();
            this._panelStyle.refresh();
            return;
        }
        // The rest only matter while windows are tiled.
        if (!this._tiling)
            return;
        switch (key) {
        case 'show-indicator':
            if (cfg.showIndicator)
                this._minimap.enable();
            else
                this._minimap.disable();
            this._relayoutAll(false);
            return;
        case 'float-rules':
            for (const rec of [...this._recs.values()])
                this._reclassify(rec.win);
            return;
        }
        if (key.startsWith('border-')) {
            this._borders.forEach(b => b.setConfig(cfg));
            this._updateBorders();
            return;
        }
        this._relayoutAll(true);
    }

    // ---------------------------------------------------------------- actions

    /** The strip keyboard actions apply to. */
    private _currentRef(): StripRef | null {
        const fw = global.display.focus_window;
        const rec = fw ? this._recs.get(fw) : null;
        if (rec?.ref)
            return rec.ref;
        const monitor = fw ? Math.max(0, fw.get_monitor()) : this._focusMonitor;
        return this._registry.active(monitor);
    }

    /** True when GNOME focus is on the strip's focused tile. */
    private _focusIsOnStrip(ref: StripRef): boolean {
        const fw = global.display.focus_window;
        const rec = fw ? this._recs.get(fw) : null;
        return rec?.ref === ref;
    }

    private _activateFocused(ref: StripRef): void {
        const id = focusedWindow(ref.strip);
        const rec = id !== null ? this._byId.get(id) : null;
        if (!rec)
            return;
        this._focusMonitor = ref.monitor;
        if (global.display.focus_window !== rec.win) {
            this._intendedFocus = rec.win;
            this._ignoreFocusUntil = now() + SLOPPY_FOCUS_GRACE_MS;
            rec.win.activate(global.get_current_time());
        }
        this._updateBorders();
    }

    /**
     * Run a model op on the current strip, then lay out and focus.
     * Returns whether the op changed anything, or null when it didn't run
     * (no strip, or focus was first brought back to the strip).
     */
    private _op(fn: (strip: Strip, ref: StripRef) => boolean, opts: {center?: boolean} = {}): boolean | null {
        const ref = this._currentRef();
        if (!ref)
            return null;
        // When focus is on a floating window, the first key press returns to the strip.
        if (!this._focusIsOnStrip(ref)) {
            if (ref.strip.columns.length > 0) {
                this._relayout(ref);
                this._activateFocused(ref);
            }
            return null;
        }
        const changed = fn(ref.strip, ref);
        if (changed || opts.center) {
            this._relayout(ref, {center: opts.center});
            this._activateFocused(ref);
        }
        return changed;
    }

    private _focusMonitorDir(dir: 'left' | 'right'): boolean {
        const from = this._currentRef()?.monitor ?? this._focusMonitor;
        const to = neighborMonitor(from, dir);
        if (to < 0)
            return false;
        const ref = this._registry.active(to);
        if (!ref)
            return false;
        this._focusMonitor = to;
        if (ref.strip.columns.length > 0) {
            this._relayout(ref);
            this._activateFocused(ref);
        } else {
            this._updateBorders();
        }
        return true;
    }

    private _moveToMonitor(dir: 'left' | 'right'): boolean {
        const fw = global.display.focus_window;
        const rec = fw ? this._recs.get(fw) : null;
        if (!rec?.ref)
            return false;
        const to = neighborMonitor(rec.ref.monitor, dir);
        if (to < 0)
            return false;
        const dest = this._registry.active(to);
        if (!dest)
            return false;
        const from = rec.ref;
        const pos = findWindow(from.strip, rec.id);
        const width = pos ? from.strip.columns[pos.col].width : this._settings.config.defaultColumnWidth;
        ops.removeWindow(from.strip, rec.id);
        rec.ref = null;
        this._relayout(from);
        // Enter from the side we came from.
        const index = dir === 'right' ? 0 : dest.strip.columns.length;
        ops.insertColumnAt(dest.strip, rec.id, width, index, true);
        rec.ref = dest;
        rec.win.move_to_monitor(to);
        this._focusMonitor = to;
        this._relayout(dest);
        this._activateFocused(dest);
        return true;
    }

    private _toggleFloat(): void {
        const fw = global.display.focus_window;
        if (!fw || isIgnorable(fw))
            return;
        const rec = this._ensureRec(fw);
        if (rec.ref) {
            rec.userFloat = true;
            this._untile(rec, {center: true});
            this._updateBorders();
        } else {
            rec.userFloat = false;
            const c = classify(fw, this._settings.config.floatRules);
            if (c.tile || ['rule', 'above', 'fixed-size'].includes(c.reason)) {
                const ref = this._refForWindow(fw);
                if (!ref)
                    return;
                const width = this._settings.config.defaultColumnWidth;
                ops.insertWindow(ref.strip, rec.id, width, 'after-focused');
                rec.ref = ref;
                this._relayout(ref);
                this._activateFocused(ref);
            }
        }
    }

    private _toggleFullscreen(): void {
        const fw = global.display.focus_window;
        if (!fw)
            return;
        if (fw.fullscreen)
            fw.unmake_fullscreen();
        else
            fw.make_fullscreen();
    }

    private _actionHandlers(): Record<Action, () => void> {
        const cfg = () => this._settings.config;
        const h: Record<Action, () => void> = {
            'focus-left': () => this._focusHorizontal('left'),
            'focus-right': () => this._focusHorizontal('right'),
            'focus-up': () => this._op(s => ops.focusTile(s, 'up', cfg().focusWrap)),
            'focus-down': () => this._op(s => ops.focusTile(s, 'down', cfg().focusWrap)),
            'move-left': () => this._moveHorizontal('left'),
            'move-right': () => this._moveHorizontal('right'),
            'move-up': () => this._op(s => ops.moveTile(s, 'up')),
            'move-down': () => this._op(s => ops.moveTile(s, 'down')),
            'grow': () => this._op(s => ops.resizeColumn(s, cfg().resizeStep)),
            'shrink': () => this._op(s => ops.resizeColumn(s, -cfg().resizeStep)),
            'grow-height': () => this._op(s => ops.resizeTileHeight(s, cfg().resizeStep)),
            'shrink-height': () => this._op(s => ops.resizeTileHeight(s, -cfg().resizeStep)),
            'cycle-width': () => this._op(s => ops.cycleWidthPreset(s, cfg().widthPresets)),
            'maximize-column': () => this._op(s => ops.toggleMaximizeColumn(s)),
            'fullscreen': () => this._toggleFullscreen(),
            'center-column': () => this._op(() => false, {center: true}),
            'toggle-float': () => this._toggleFloat(),
            'reset-size': () => this._op(s => ops.resetColumn(s, cfg().defaultColumnWidth)),
            'focus-first': () => this._op(s => ops.focusEdgeColumn(s, 'first')),
            'focus-last': () => this._op(s => ops.focusEdgeColumn(s, 'last')),
            'focus-monitor-right': () => this._focusMonitorDir('right'),
            'focus-monitor-left': () => this._focusMonitorDir('left'),
            'move-monitor-right': () => this._moveToMonitor('right'),
            'move-monitor-left': () => this._moveToMonitor('left'),
            'open-menu': () => this._menu.toggle(),
            'open-terminal': () => openTerminal(),
            'open-browser': () => openBrowser(),
        };
        for (const k of Object.keys(h) as Action[])
            h[k] = guard(`action ${k}`, h[k]);
        return h;
    }

    private _focusHorizontal(dir: 'left' | 'right'): void {
        const cfg = this._settings.config;
        const result = this._op(s => ops.focusColumn(s, dir, cfg.focusWrap));
        // At the strip's end: optionally continue onto the adjacent monitor.
        if (result === false && cfg.overflowToWorkspace)
            this._focusMonitorDir(dir);
    }

    private _moveHorizontal(dir: 'left' | 'right'): void {
        const cfg = this._settings.config;
        const result = this._op(s => cfg.moveMode === 'swap'
            ? ops.moveSwap(s, dir)
            : ops.moveTuck(s, dir, {consumeAtSameRow: cfg.consumeAtSameRow, expelWidth: cfg.defaultColumnWidth}));
        // At the strip's edge, move onto the neighboring monitor (§13 Q3).
        if (result === false)
            this._moveToMonitor(dir);
    }
}

// ---------------------------------------------------------------- helpers

function isExtensionActive(uuid: string): boolean {
    const ext = Main.extensionManager.lookup(uuid);
    // ExtensionState.ACTIVE === 1 (named ENABLED before GNOME 46).
    return !!ext && ext.state === 1;
}

function rootTransient(win: Meta.Window): Meta.Window {
    let w = win;
    for (let i = 0; i < 16; i++) {
        const parent = w.get_transient_for();
        if (!parent)
            break;
        w = parent;
    }
    return w;
}

function isMouseMove(op: Meta.GrabOp): boolean {
    return op === Meta.GrabOp.MOVING || op === Meta.GrabOp.MOVING_UNCONSTRAINED;
}

function isResize(op: Meta.GrabOp): boolean {
    return [
        Meta.GrabOp.RESIZING_N, Meta.GrabOp.RESIZING_NE, Meta.GrabOp.RESIZING_E, Meta.GrabOp.RESIZING_SE,
        Meta.GrabOp.RESIZING_S, Meta.GrabOp.RESIZING_SW, Meta.GrabOp.RESIZING_W, Meta.GrabOp.RESIZING_NW,
        Meta.GrabOp.KEYBOARD_RESIZING_UNKNOWN,
        Meta.GrabOp.KEYBOARD_RESIZING_N, Meta.GrabOp.KEYBOARD_RESIZING_NE, Meta.GrabOp.KEYBOARD_RESIZING_E,
        Meta.GrabOp.KEYBOARD_RESIZING_SE, Meta.GrabOp.KEYBOARD_RESIZING_S, Meta.GrabOp.KEYBOARD_RESIZING_SW,
        Meta.GrabOp.KEYBOARD_RESIZING_W, Meta.GrabOp.KEYBOARD_RESIZING_NW,
    ].includes(op);
}
