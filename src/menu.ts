// The Super menu's controller: owns the panel, its usage history, and the
// signals that make the catalog stale (apps installed, apps started, settings).

import Shell from 'gi://Shell';

import {Catalog} from './core/menu/model.js';
import {sanitizeUsage, type UsageData} from './core/menu/usage.js';
import {DOCK_DEFAULT_OPACITY, DockService} from './adapters/dock.js';
import type {Action} from './adapters/keybindings.js';
import {buildMenuItems, queryMenuItems, type MenuContext} from './adapters/menu-items.js';
import type {SettingsAdapter} from './adapters/settings.js';
import type {ThemeService} from './adapters/theme.js';
import {SuperMenu} from './ui/menu.js';

export interface MenuHostInfo {
    version: string;
    openPreferences(): void;
}

export class MenuController {
    private _settings: SettingsAdapter;
    private _theme: ThemeService;
    private _info: MenuHostInfo;
    private _actions: Record<Action, () => void> | null = null;
    private _menu: SuperMenu | null = null;
    private _dock: DockService | null = null;
    private _usage: UsageData;
    private _signals: [{disconnect(id: number): void}, number][] = [];
    private _unwatchThemes: (() => void) | null = null;

    constructor(settings: SettingsAdapter, theme: ThemeService, info: MenuHostInfo) {
        this._settings = settings;
        this._theme = theme;
        this._info = info;
        this._usage = sanitizeUsage(settings.getJson<unknown>('menu-usage', null));
    }

    enable(actions: Record<Action, () => void>): void {
        this._actions = actions;
        this._dock = new DockService();
        // Once only, so a later "Theme Default" (or a reset) sticks. Not
        // marked until a dock exists, so one installed later gets it too.
        const gs = this._settings.gsettings;
        if (!gs.get_boolean('dock-default-applied') && this._dock.applyDefault(DOCK_DEFAULT_OPACITY))
            gs.set_boolean('dock-default-applied', true);
        const ctx: MenuContext = {
            settings: this._settings,
            theme: this._theme,
            dock: this._dock,
            actions,
            version: this._info.version,
            openPreferences: () => this._info.openPreferences(),
            reload: () => this._menu?.invalidate(),
        };
        this._menu = new SuperMenu({
            buildCatalog: () => new Catalog(buildMenuItems(ctx), text => queryMenuItems(ctx, text)),
            usage: this._usage,
            saveUsage: () => this._settings.setJson('menu-usage', this._usage),
            palette: () => this._theme.current,
            openPreferences: () => this._info.openPreferences(),
        });

        const appSys = Shell.AppSystem.get_default();
        const stale = () => this._menu?.invalidate();
        this._connect(appSys, 'installed-changed', stale);
        this._connect(appSys, 'app-state-changed', stale);
        this._connect(global.workspace_manager, 'notify::n-workspaces', stale);
        this._dock.onChanged(stale);
        // Themes imported or uninstalled, or the Omarchy theme list arrived.
        this._unwatchThemes = this._theme.onThemesChanged(stale);
    }

    /** A setting changed: keybindings, workspace keys, and theme all show in the menu. */
    settingChanged(): void {
        this._menu?.invalidate();
    }

    toggle(): void {
        this._menu?.toggle();
    }

    disable(): void {
        for (const [obj, id] of this._signals)
            obj.disconnect(id);
        this._signals = [];
        this._unwatchThemes?.();
        this._unwatchThemes = null;
        this._menu?.destroy();
        this._menu = null;
        this._dock?.destroy();
        this._dock = null;
        this._actions = null;
    }

    private _connect(obj: object, signal: string, cb: () => void): void {
        const o = obj as {connect(s: string, cb: () => void): number; disconnect(id: number): void};
        this._signals.push([o, o.connect(signal, cb)]);
    }
}
