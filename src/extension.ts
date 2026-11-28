// Ondara: scrollable-tiling window manager for GNOME Shell.
// enable()/disable() own the whole lifecycle; nothing is created at import time (§12.12).

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {SettingsAdapter} from './adapters/settings.js';
import {TilingManager} from './tiling.js';

export default class OndaraExtension extends Extension {
    private _settings: SettingsAdapter | null = null;
    private _manager: TilingManager | null = null;

    enable(): void {
        this._settings = new SettingsAdapter(this.getSettings());
        this._manager = new TilingManager(this._settings, {
            version: String(this.metadata['version-name'] ?? this.metadata.version ?? ''),
            openPreferences: () => this.openPreferences(),
            path: this.path,
        });
        try {
            this._manager.enable();
        } catch (e) {
            logError(e as Error, '[Ondara] enable failed');
            this.disable();
            throw e;
        }
    }

    // `unlock-dialog` is declared in metadata.json so locking the screen
    // doesn't tear down and rebuild every strip (§12.3). While locked,
    // Ondara's keybindings are inactive (they only run in NORMAL/OVERVIEW
    // action modes) and the focus border is hidden.
    disable(): void {
        try {
            this._manager?.disable();
        } finally {
            this._manager = null;
            this._settings?.destroy();
            this._settings = null;
        }
    }
}
