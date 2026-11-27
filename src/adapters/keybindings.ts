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
] as const;

export type Action = typeof ACTIONS[number];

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

/** GNOME workspace keys that Scanline appends to rather than clearing (§5.1). */
const WORKSPACE_KEYS: Record<string, string[]> = {
    'switch-to-workspace-right': ['<Control><Super>Right'],
    'switch-to-workspace-left': ['<Control><Super>Left'],
    'move-to-workspace-right': ['<Control><Shift><Super>Right'],
    'move-to-workspace-left': ['<Control><Shift><Super>Left'],
};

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
    private _gsettingsCache = new Map<string, Gio.Settings | null>();

    constructor(settings: SettingsAdapter) {
        this._settings = settings;
    }

    private _schema(id: string): Gio.Settings | null {
        if (!this._gsettingsCache.has(id))
            this._gsettingsCache.set(id, lookupSettings(id));
        return this._gsettingsCache.get(id) ?? null;
    }

    ourAccelerators(): string[] {
        const s = this._settings.gsettings;
        return ACTIONS.flatMap(a => s.get_strv(`keybinding-${a}`));
    }

    enable(handlers: Record<Action, () => void>): void {
        // A leftover backup means we crashed last time: restore it first.
        this.restoreConflicts();
        this.clearConflicts();
        this.addWorkspaceKeys();
        this.disableEdgeTiling();

        const modes = Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW;
        for (const action of ACTIONS) {
            const name = `keybinding-${action}`;
            const result = Main.wm.addKeybinding(
                name, this._settings.gsettings, Meta.KeyBindingFlags.NONE, modes, handlers[action]);
            if (result !== Meta.KeyBindingAction.NONE)
                this._registered.push(name);
            else
                log(`[Scanline] could not register keybinding ${name}`);
        }
    }

    disable(): void {
        for (const name of this._registered)
            Main.wm.removeKeybinding(name);
        this._registered = [];
        this.restoreConflicts();
        this.removeWorkspaceKeys();
        this.restoreEdgeTiling();
        this._gsettingsCache.clear();
    }

    /** Re-run conflict clearing after the user rebinds one of our keys. */
    refresh(): void {
        this.restoreConflicts();
        this.clearConflicts();
    }

    clearConflicts(): void {
        const ours = this.ourAccelerators();
        const backup: Backup = {};
        const changes: [Gio.Settings, string, string[]][] = [];
        for (const id of CONFLICT_SCHEMAS) {
            const settings = this._schema(id);
            if (!settings)
                continue;
            for (const key of strvKeys(settings)) {
                if (id === WM_SCHEMA && key in WORKSPACE_KEYS)
                    continue;
                const values = settings.get_strv(key);
                const filtered = withoutAccels(values, ours);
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
                    logError(e as Error, `[Scanline] restoring ${id} ${key}`);
                }
            }
        }
        this._settings.setJson('keybinding-backup', null);
    }

    addWorkspaceKeys(): void {
        if (!this._settings.config.manageWorkspaceKeys)
            return;
        const wm = this._schema(WM_SCHEMA);
        if (!wm)
            return;
        const added = this._settings.getJson<Record<string, string[]>>('added-workspace-keys', {});
        for (const [key, wanted] of Object.entries(WORKSPACE_KEYS)) {
            const result = appendMissing(wm.get_strv(key), wanted);
            if (result.added.length === 0)
                continue;
            added[key] = [...(added[key] ?? []), ...result.added];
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
        if (!this._settings.config.disableEdgeTiling)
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
