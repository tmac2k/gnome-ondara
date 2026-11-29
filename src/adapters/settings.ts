// Typed GSettings wrapper (§8).

import Gio from 'gi://Gio';

import type {ScrollPolicy} from '../core/layout.js';
import type {NewWindowPosition} from '../core/ops.js';
import {DEFAULT_FLOAT_RULES, parsePresets, parseRules, parseWidth, type FloatRule} from '../core/rules.js';

export type MoveMode = 'tuck' | 'swap';
export type WindowMode = 'scrolling' | 'floating';

export interface Config {
    windowMode: WindowMode;
    gap: number;
    outerMargin: number;
    widthPresets: number[];
    defaultColumnWidth: number;
    scrollPolicy: ScrollPolicy;
    centerSingleColumn: boolean;
    newWindowPosition: NewWindowPosition;
    moveMode: MoveMode;
    consumeAtSameRow: boolean;
    focusWrap: boolean;
    overflowToWorkspace: boolean;
    keepMinimizedSlot: boolean;
    animationDuration: number;
    resizeStep: number;
    borderWidth: number;
    borderColor: string;
    borderRadius: number;
    borderInactiveOpacity: number;
    borderOnFloating: boolean;
    borderOnMaximizedColumn: boolean;
    manageWorkspaceKeys: boolean;
    disableEdgeTiling: boolean;
    showIndicator: boolean;
    numberedIndicator: boolean;
    alwaysShownWorkspaces: number;
    numberedWorkspaceKeys: boolean;
    fixedWorkspaces: boolean;
    workspaceCount: number;
    hideWorkspacePopup: boolean;
    lockBlankDelay: number;
    floatRules: FloatRule[];
}

export class SettingsAdapter {
    readonly gsettings: Gio.Settings;
    config!: Config;
    private _handlerId: number;
    private _listeners: ((key: string) => void)[] = [];

    constructor(gsettings: Gio.Settings) {
        this.gsettings = gsettings;
        this.reload();
        this._handlerId = gsettings.connect('changed', (_s: Gio.Settings, key: string) => {
            if (isInternalKey(key))
                return;
            this.reload();
            for (const l of this._listeners) {
                try {
                    l(key);
                } catch (e) {
                    logError(e as Error, '[Ondara] settings listener');
                }
            }
        });
    }

    onChanged(listener: (key: string) => void): void {
        this._listeners.push(listener);
    }

    reload(): void {
        const s = this.gsettings;
        const rulesJson = s.get_string('float-rules');
        const gap = s.get_int('gap');
        this.config = {
            windowMode: s.get_string('window-mode') as WindowMode,
            gap,
            outerMargin: s.get_int('outer-margin'),
            widthPresets: parsePresets(s.get_strv('width-presets')),
            defaultColumnWidth: parseWidth(s.get_string('default-column-width'), 0) ?? 0.5,
            scrollPolicy: s.get_string('scroll-policy') as ScrollPolicy,
            centerSingleColumn: s.get_boolean('center-single-column'),
            newWindowPosition: s.get_string('new-window-position') as NewWindowPosition,
            moveMode: s.get_string('move-mode') as MoveMode,
            consumeAtSameRow: s.get_boolean('consume-at-same-row'),
            focusWrap: s.get_boolean('focus-wrap'),
            overflowToWorkspace: s.get_boolean('overflow-to-workspace'),
            keepMinimizedSlot: s.get_boolean('keep-minimized-slot'),
            animationDuration: s.get_int('animation-duration-ms'),
            resizeStep: s.get_double('resize-step'),
            borderWidth: s.get_int('border-width'),
            borderColor: s.get_string('border-color'),
            borderRadius: s.get_int('border-radius'),
            borderInactiveOpacity: s.get_double('border-inactive-opacity'),
            borderOnFloating: s.get_boolean('border-on-floating'),
            borderOnMaximizedColumn: s.get_boolean('border-on-maximized-column'),
            manageWorkspaceKeys: s.get_boolean('manage-workspace-keys'),
            disableEdgeTiling: s.get_boolean('disable-edge-tiling'),
            showIndicator: s.get_boolean('show-indicator'),
            numberedIndicator: s.get_boolean('numbered-workspace-indicator'),
            alwaysShownWorkspaces: s.get_int('always-shown-workspaces'),
            numberedWorkspaceKeys: s.get_boolean('numbered-workspace-keys'),
            fixedWorkspaces: s.get_boolean('fixed-workspaces'),
            workspaceCount: s.get_int('workspace-count'),
            hideWorkspacePopup: s.get_boolean('hide-workspace-popup'),
            lockBlankDelay: s.get_int('lock-blank-delay'),
            floatRules: rulesJson.trim() ? parseRules(rulesJson) : DEFAULT_FLOAT_RULES,
        };
    }

    getJson<T>(key: string, fallback: T): T {
        const raw = this.gsettings.get_string(key);
        if (!raw)
            return fallback;
        try {
            return JSON.parse(raw) as T;
        } catch {
            return fallback;
        }
    }

    setJson(key: string, value: unknown): void {
        this.gsettings.set_string(key, value === null ? '' : JSON.stringify(value));
    }

    destroy(): void {
        this.gsettings.disconnect(this._handlerId);
        this._listeners = [];
    }
}

const INTERNAL_KEYS = new Set([
    'saved-state', 'keybinding-backup', 'added-workspace-keys', 'edge-tiling-backup', 'workspace-prefs-backup',
    'menu-usage', 'dock-default-applied',
]);

function isInternalKey(key: string): boolean {
    return INTERNAL_KEYS.has(key);
}
