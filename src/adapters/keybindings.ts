// Keybinding registration and conflict handling (§4, §5.1, §12.2).

import Gio from 'gi://Gio';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {appendMissing, removeAdded, withoutAccels} from '../core/accel.js';
import type {SettingsAdapter} from './settings.js';

export const ACTIONS = [
    'focus-left', 'focus-right', 'focus-up', 'focus-down',
    'move-left', 'move-right', 'move-up', 'move-down',
    'grow', 'shrink', 'grow-height', 'shrink-height',
    'cycle-width', 'maximize-column', 'fullscreen', 'center-column',
    'toggle-float', 'reset-size', 'focus-first', 'focus-last',
    'focus-monitor-right', 'focus-monitor-left',
    'move-monitor-right', 'move-monitor-left',
    'open-menu', 'open-terminal', 'open-browser',
] as const;

export type Action = typeof ACTIONS[number];

/** Actions that stay bound in floating mode; the rest drive the tiling. */
const GLOBAL_ACTIONS: readonly Action[] = ['open-menu', 'open-terminal', 'open-browser'];

/** Schemas scanned for accelerators that collide with ours. */
const CONFLICT_SCHEMAS = [
    'org.gnome.desktop.wm.keybindings',
    'org.gnome.mutter.keybindings',
    'org.gnome.mutter.wayland.keybindings',
    'org.gnome.shell.keybindings',
    'org.gnome.settings-daemon.plugins.media-keys',
    'org.gnome.shell.extensions.dash-to-dock',
    'org.gnome.shell.extensions.tiling-assistant',
];

const WM_SCHEMA = 'org.gnome.desktop.wm.keybindings';

/** GNOME workspace keys that Ondara appends to rather than clearing (§5.1). */
const DIRECTIONAL_WORKSPACE_KEYS: Record<string, string[]> = {
    'switch-to-workspace-right': ['<Control><Super>Right'],
    'switch-to-workspace-left': ['<Control><Super>Left'],
    'move-to-workspace-right': ['<Control><Shift><Super>Right'],
    'move-to-workspace-left': ['<Control><Shift><Super>Left'],
};

/** Highest workspace reachable with Super+N (Super+0 is reset-size). */
export const MAX_NUMBERED_WORKSPACE = 9;

/** Super+N / Super+Shift+N on GNOME's switch-to-workspace-N / move-to-workspace-N (§5.2). */
function numberedWorkspaceKeys(): Record<string, string[]> {
    const keys: Record<string, string[]> = {};
    for (let n = 1; n <= MAX_NUMBERED_WORKSPACE; n++) {
        keys[`switch-to-workspace-${n}`] = [`<Super>${n}`];
        keys[`move-to-workspace-${n}`] = [`<Shift><Super>${n}`];
    }
    return keys;
}

type Backup = Record<string, Record<string, string[]>>;

function lookupSettings(schemaId: string): Gio.Settings | null {
    const source = Gio.SettingsSchemaSource.get_default();
    const schema = source?.lookup(schemaId, true);
    if (!schema)
        return null;
    return new Gio.Settings({settings_schema: schema});
}

function strvKeys(settings: Gio.Settings): string[] {
    const schema = settings.settings_schema;
    return schema.list_keys().filter(k => schema.get_key(k).get_value_type().dup_string() === 'as');
}

export class KeybindingManager {
    private _settings: SettingsAdapter;
    private _registered: string[] = [];
    private _handlers: Record<Action, () => void> | null = null;
    /** Tiling keys are bound and GNOME's conflicting ones cleared (scrolling mode). */
    private _tiling = true;
    private _gsettingsCache = new Map<string, Gio.Settings | null>();

    constructor(settings: SettingsAdapter) {
        this._settings = settings;
    }

    private _schema(id: string): Gio.Settings | null {
        if (!this._gsettingsCache.has(id))
            this._gsettingsCache.set(id, lookupSettings(id));
        return this._gsettingsCache.get(id) ?? null;
    }

    /** The GNOME workspace keys Ondara currently wants to append to. */
    private _workspaceKeys(): Record<string, string[]> {
        const cfg = this._settings.config;
        return {
            ...(cfg.manageWorkspaceKeys ? DIRECTIONAL_WORKSPACE_KEYS : {}),
            ...(cfg.numberedWorkspaceKeys ? numberedWorkspaceKeys() : {}),
        };
    }

    /** Accelerators other owners must give up: our actions plus the workspace keys we add. */
    ourAccelerators(): string[] {
        const s = this._settings.gsettings;
        return [
            ...this._activeActions().flatMap(a => s.get_strv(`keybinding-${a}`)),
            ...Object.values(this._workspaceKeys()).flat(),
        ];
    }

    private _activeActions(): readonly Action[] {
        return this._tiling ? ACTIONS : GLOBAL_ACTIONS;
    }

    enable(handlers: Record<Action, () => void>, tiling: boolean): void {
        this._handlers = handlers;
        this._tiling = tiling;
        // A leftover backup means we crashed last time: restore it first.
        this.restoreConflicts();
        this.clearConflicts();
        this.addWorkspaceKeys();
        if (tiling)
            this.disableEdgeTiling();
        else
            this.restoreEdgeTiling();
        this._register();
    }

    /**
     * Switch between scrolling (all keys, GNOME's conflicting keys cleared,
     * edge tiling off) and floating (only the global keys; GNOME's own
     * Super+arrow keys and edge tiling come back). No relogin needed.
     */
    setTiling(tiling: boolean): void {
        if (!this._handlers || tiling === this._tiling)
            return;
        this._unregister();
        this._tiling = tiling;
        this.refresh();
        if (tiling)
            this.disableEdgeTiling();
        else
            this.restoreEdgeTiling();
        this._register();
    }

    private _register(): void {
        const handlers = this._handlers!;
        const modes = Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW;
        for (const action of this._activeActions()) {
            const name = `keybinding-${action}`;
            // The menu's key also works while the menu (a POPUP grab) is open, to close it.
            const actionModes = action === 'open-menu' ? modes | Shell.ActionMode.POPUP : modes;
            const result = Main.wm.addKeybinding(
                name, this._settings.gsettings, Meta.KeyBindingFlags.NONE, actionModes, handlers[action]);
            if (result !== Meta.KeyBindingAction.NONE)
                this._registered.push(name);
            else
                log(`[Ondara] could not register keybinding ${name}`);
        }
    }

    private _unregister(): void {
        for (const name of this._registered)
            Main.wm.removeKeybinding(name);
        this._registered = [];
    }

    disable(): void {
        this._unregister();
        this._handlers = null;
        this.restoreConflicts();
        this.removeWorkspaceKeys();
        this.restoreEdgeTiling();
        this._gsettingsCache.clear();
    }

    /**
     * Re-run conflict clearing after the user rebinds one of our keys or
     * toggles a workspace-key setting. Our appended workspace keys come off
     * first so restoring a backed-up GNOME key can't drop or duplicate them.
     */
    refresh(): void {
        this.removeWorkspaceKeys();
        this.restoreConflicts();
        this.clearConflicts();
        this.addWorkspaceKeys();
    }

    clearConflicts(): void {
        const ours = this.ourAccelerators();
        const workspaceKeys = this._workspaceKeys();
        const backup: Backup = {};
        const changes: [Gio.Settings, string, string[]][] = [];
        for (const id of CONFLICT_SCHEMAS) {
            const settings = this._schema(id);
            if (!settings)
                continue;
            for (const key of strvKeys(settings)) {
                // A GNOME workspace key keeps the accelerators we append to it.
                const own = id === WM_SCHEMA ? workspaceKeys[key] : undefined;
                const theirs = own ? withoutAccels(ours, own) ?? ours : ours;
                const values = settings.get_strv(key);
                const filtered = withoutAccels(values, theirs);
                if (!filtered)
                    continue;
                (backup[id] ??= {})[key] = values;
                changes.push([settings, key, filtered]);
            }
        }
        // Save the backup before touching anything so a crash can't lose bindings.
        this._settings.setJson('keybinding-backup', Object.keys(backup).length ? backup : null);
        for (const [settings, key, filtered] of changes)
            settings.set_strv(key, filtered);
    }

    restoreConflicts(): void {
        const backup = this._settings.getJson<Backup | null>('keybinding-backup', null);
        if (!backup)
            return;
        for (const [id, keys] of Object.entries(backup)) {
            const settings = this._schema(id);
            if (!settings)
                continue;
            for (const [key, values] of Object.entries(keys)) {
                try {
                    settings.set_strv(key, values);
                } catch (e) {
                    logError(e as Error, `[Ondara] restoring ${id} ${key}`);
                }
            }
        }
        this._settings.setJson('keybinding-backup', null);
    }

    addWorkspaceKeys(): void {
        const wm = this._schema(WM_SCHEMA);
        if (!wm)
            return;
        const added = this._settings.getJson<Record<string, string[]>>('added-workspace-keys', {});
        for (const [key, wanted] of Object.entries(this._workspaceKeys())) {
            const result = appendMissing(wm.get_strv(key), wanted);
            if (result.added.length === 0)
                continue;
            added[key] = [...new Set([...(added[key] ?? []), ...result.added])];
            this._settings.setJson('added-workspace-keys', added);
            wm.set_strv(key, result.values);
        }
    }

    removeWorkspaceKeys(): void {
        const added = this._settings.getJson<Record<string, string[]> | null>('added-workspace-keys', null);
        const wm = this._schema(WM_SCHEMA);
        if (!added || !wm)
            return;
        for (const [key, accels] of Object.entries(added))
            wm.set_strv(key, removeAdded(wm.get_strv(key), accels));
        this._settings.setJson('added-workspace-keys', null);
    }

    disableEdgeTiling(): void {
        if (!this._tiling || !this._settings.config.disableEdgeTiling)
            return;
        const mutter = this._schema('org.gnome.mutter');
        if (!mutter)
            return;
        if (!this._settings.gsettings.get_string('edge-tiling-backup'))
            this._settings.gsettings.set_string('edge-tiling-backup', String(mutter.get_boolean('edge-tiling')));
        mutter.set_boolean('edge-tiling', false);
    }

    restoreEdgeTiling(): void {
        const saved = this._settings.gsettings.get_string('edge-tiling-backup');
        if (!saved)
            return;
        this._schema('org.gnome.mutter')?.set_boolean('edge-tiling', saved === 'true');
        this._settings.gsettings.set_string('edge-tiling-backup', '');
    }
}
