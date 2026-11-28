// What the Super menu lists: Kadomo Menu's structure on GNOME. Home holds
// Apps, Appearance (Kadomo Themes), Windows (Ondara's actions), Keybinds,
// About, and System (with GNOME Settings panels).

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Config from 'resource:///org/gnome/shell/misc/config.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Volume from 'resource:///org/gnome/shell/ui/status/volume.js';

import {formatAccels} from '../core/menu/keys.js';
import {Categories, ROOT, type MenuItem} from '../core/menu/model.js';
import {allPalettes} from '../core/menu/palette.js';
import type {Action} from './keybindings.js';
import type {SettingsAdapter} from './settings.js';
import type {ThemeService} from './theme.js';

export interface MenuContext {
    settings: SettingsAdapter;
    theme: ThemeService;
    actions: Record<Action, () => void>;
    openPreferences(): void;
    version: string;
    /** Rebuild the menu's catalog (Reload). */
    reload(): void;
}

const category = (id: string, title: string, icon: string, order: number, parent = ROOT, keywords: string[] = []): MenuItem =>
    ({id, title, kind: 'category', parent, icon, order, keywords});

function home(): MenuItem[] {
    return [
        category(Categories.apps, 'Apps', 'view-app-grid-symbolic', 0, ROOT, ['programs', 'applications']),
        category(Categories.appearance, 'Appearance', 'preferences-desktop-appearance-symbolic', 1, ROOT, ['theme', 'look', 'wallpaper']),
        category(Categories.themes, 'Kadomo Themes', 'applications-graphics-symbolic', 0, Categories.appearance, ['theme', 'colors']),
        category(Categories.windows, 'Windows', 'view-grid-symbolic', 2, ROOT, ['tiling', 'columns', 'ondara']),
        category(Categories.keybinds, 'Keybinds', 'input-keyboard-symbolic', 3, ROOT, ['shortcuts', 'keys', 'help']),
        category(Categories.about, 'About', 'help-about-symbolic', 5, ROOT, ['ondara', 'menu', 'preferences', 'reload']),
        category(Categories.system, 'System', 'system-shutdown-symbolic', 6, ROOT, ['power', 'shutdown', 'sound']),
        category(Categories.settings, 'Settings', 'emblem-system-symbolic', 100, Categories.system, ['preferences', 'gnome settings', 'control center']),
    ];
}

// ---------------------------------------------------------------- apps

function apps(): MenuItem[] {
    const appSys = Shell.AppSystem.get_default();
    const running = new Set(appSys.get_running().map(a => a.get_id()));
    const items: MenuItem[] = [];
    for (const info of appSys.get_installed()) {
        try {
            if (!info.should_show())
                continue;
            const id = info.get_id();
            if (!id)
                continue;
            const app = appSys.lookup_app(id);
            if (!app)
                continue;
            // Gio.DesktopAppInfo (GioUnix in newer GLib); not every AppInfo is one.
            const desktop = info as unknown as {get_keywords?(): string[]; get_generic_name?(): string | null};
            const keywords = typeof desktop.get_keywords === 'function' ? desktop.get_keywords() : [];
            const generic = typeof desktop.get_generic_name === 'function' ? desktop.get_generic_name() : null;
            const exe = info.get_executable()?.split('/').pop();
            const isRunning = running.has(id);
            const actions: MenuItem['actions'] = [];
            if (app.can_open_new_window())
                actions.push({id: 'new-window', title: 'New Window', icon: 'window-new-symbolic', run: () => app.open_new_window(-1)});
            if (isRunning)
                actions.push({id: 'quit', title: 'Quit', icon: 'window-close-symbolic', run: () => app.request_quit()});
            items.push({
                id: `app:${id}`,
                title: app.get_name(),
                subtitle: generic ?? info.get_description() ?? '',
                kind: 'app',
                parent: Categories.apps,
                gicon: app.get_icon(),
                keywords: [...(keywords ?? []), ...(generic ? [generic] : [])],
                aliases: exe ? [exe] : [],
                current: isRunning,
                actions,
                run: () => app.activate(),
            });
        } catch (e) {
            logError(e as Error, '[Ondara] menu app');
        }
    }
    return items;
}

// ---------------------------------------------------------------- appearance

function appearance(ctx: MenuContext): MenuItem[] {
    const chosen = ctx.theme.chosen?.id;
    const items: MenuItem[] = allPalettes().map((p, i) => ({
        id: `theme:${p.id}`,
        title: p.name,
        subtitle: p.mode === 'dark' ? 'Dark theme' : 'Light theme',
        kind: 'action',
        parent: Categories.themes,
        order: i,
        keywords: ['theme', p.mode, p.id],
        swatch: p.border.length > 1 ? p.border : [p.colors.accent, p.colors.background],
        current: p.id === chosen,
        preview: p.id,
        run: () => ctx.theme.apply(p.id),
    }));

    const backgrounds = ctx.theme.backgrounds();
    if (backgrounds.length > 1) {
        const at = ctx.settings.gsettings.get_int('theme-background-index') % backgrounds.length;
        items.push({
            id: 'look:next-background',
            title: 'Next Background',
            subtitle: `The ${ctx.theme.current.name} theme's next wallpaper`,
            kind: 'action',
            parent: Categories.appearance,
            order: 1,
            icon: 'preferences-desktop-wallpaper-symbolic',
            keywords: ['wallpaper', 'background', 'desktop'],
            hint: `${at + 1}/${backgrounds.length}`,
            keepOpen: true,
            run: () => ctx.theme.nextBackground(),
        });
    }
    items.push({
        id: 'look:dark-mode',
        title: 'Toggle Dark Mode',
        subtitle: 'Switch GNOME between light and dark',
        kind: 'action',
        parent: Categories.appearance,
        order: 2,
        icon: 'weather-clear-night-symbolic',
        keywords: ['dark', 'light', 'night', 'style'],
        hint: ctx.theme.darkMode ? 'On' : 'Off',
        keepOpen: true,
        run: () => ctx.theme.toggleDarkMode(),
    });
    const desktop = ctx.settings.gsettings.get_boolean('theme-applies-desktop');
    items.push({
        id: 'look:applies-desktop',
        title: 'Themes Style GNOME',
        subtitle: "Picking a theme also sets GNOME's style, accent, and wallpaper",
        kind: 'action',
        parent: Categories.appearance,
        order: 3,
        icon: 'preferences-desktop-display-symbolic',
        keywords: ['wallpaper', 'accent', 'desktop'],
        hint: desktop ? 'On' : 'Off',
        keepOpen: true,
        run: () => ctx.settings.gsettings.set_boolean('theme-applies-desktop', !desktop),
    });
    return items;
}

// ---------------------------------------------------------------- windows

const WINDOW_ACTIONS: [Action, string, string, string[]][] = [
    ['center-column', 'Center Column', 'format-justify-center-symbolic', ['middle']],
    ['maximize-column', 'Maximize Column', 'view-fullscreen-symbolic', ['full width', 'zoom']],
    ['fullscreen', 'Toggle Fullscreen', 'view-fullscreen-symbolic', []],
    ['toggle-float', 'Toggle Floating', 'window-restore-symbolic', ['float', 'tile']],
    ['cycle-width', 'Cycle Width', 'view-dual-symbolic', ['resize', 'preset']],
    ['grow', 'Make Column Wider', 'list-add-symbolic', ['resize', 'grow']],
    ['shrink', 'Make Column Narrower', 'list-remove-symbolic', ['resize', 'shrink']],
    ['reset-size', 'Reset Size', 'view-refresh-symbolic', ['width', 'height']],
    ['focus-first', 'Focus First Column', 'go-first-symbolic', ['home']],
    ['focus-last', 'Focus Last Column', 'go-last-symbolic', ['end']],
    ['move-monitor-left', 'Move to Monitor on the Left', 'go-previous-symbolic', ['display', 'screen']],
    ['move-monitor-right', 'Move to Monitor on the Right', 'go-next-symbolic', ['display', 'screen']],
];

function windows(ctx: MenuContext): MenuItem[] {
    const s = ctx.settings.gsettings;
    const items: MenuItem[] = WINDOW_ACTIONS.map(([action, title, icon, keywords], i) => ({
        id: `win:${action}`,
        title,
        kind: 'action',
        parent: Categories.windows,
        order: i,
        icon,
        keywords: ['window', ...keywords],
        hint: formatAccels(s.get_strv(`keybinding-${action}`)),
        run: ctx.actions[action],
    }));
    items.push({
        id: 'win:close',
        title: 'Close Window',
        kind: 'action',
        parent: Categories.windows,
        order: 90,
        icon: 'window-close-symbolic',
        keywords: ['window', 'quit'],
        run: () => global.display.focus_window?.delete(global.get_current_time()),
    });

    const moveTo = 'windows/move-to-workspace';
    items.push(category(moveTo, 'Move to Workspace', 'go-jump-symbolic', 80, Categories.windows, ['workspace', 'send']));
    const wm = global.workspace_manager;
    for (let i = 0; i < wm.get_n_workspaces(); i++) {
        items.push({
            id: `win:to-workspace-${i + 1}`,
            title: `Workspace ${i + 1}`,
            kind: 'action',
            parent: moveTo,
            order: i,
            icon: 'go-jump-symbolic',
            searchable: false,
            hint: i < 9 && ctx.settings.config.numberedWorkspaceKeys ? `Super Shift ${i + 1}` : undefined,
            run: () => {
                const win = global.display.focus_window;
                const ws = global.workspace_manager.get_workspace_by_index(i);
                if (!win || !ws)
                    return;
                win.change_workspace(ws);
                ws.activate_with_focus(win, global.get_current_time());
            },
        });
    }
    return items;
}

// ---------------------------------------------------------------- keybinds

const KEY_SECTIONS: [string, [string, string][]][] = [
    ['Focus', [
        ['focus-left', 'Previous column'], ['focus-right', 'Next column'],
        ['focus-up', 'Tile above'], ['focus-down', 'Tile below'],
        ['focus-first', 'First column'], ['focus-last', 'Last column'],
        ['focus-monitor-left', 'Monitor on the left'], ['focus-monitor-right', 'Monitor on the right'],
    ]],
    ['Move', [
        ['move-left', 'Window left (tuck)'], ['move-right', 'Window right (tuck)'],
        ['move-up', 'Window up in column'], ['move-down', 'Window down in column'],
        ['move-monitor-left', 'To monitor on the left'], ['move-monitor-right', 'To monitor on the right'],
    ]],
    ['Size', [
        ['grow', 'Column wider'], ['shrink', 'Column narrower'],
        ['grow-height', 'Tile taller'], ['shrink-height', 'Tile shorter'],
        ['cycle-width', 'Cycle width presets'], ['maximize-column', 'Maximize column'],
        ['fullscreen', 'Fullscreen'], ['center-column', 'Center column'],
        ['toggle-float', 'Toggle floating'], ['reset-size', 'Reset size'],
    ]],
];

const MENU_KEYS: [string, string][] = [
    ['↑ ↓ · Ctrl P/N', 'Move'],
    ['Ctrl ↑ ↓ · PgUp PgDn', 'First, last, page'],
    ['Enter', 'Run, or open the category'],
    ['Ctrl Enter', 'Alternate action'],
    ['→', 'Open category'],
    ['← · Backspace', 'Back (with an empty search)'],
    ['Tab · Ctrl K', 'Actions for the selected row'],
    ['Ctrl D', 'Add or remove a favorite'],
    ['Ctrl Backspace', 'Clear the search'],
    ['Ctrl R', 'Reload'],
    ['Ctrl ,', 'Ondara preferences'],
    ['Esc', 'Cancel, back, close'],
    ['@…', 'Search apps only'],
    ['!…', 'Search System only'],
];

function keybinds(ctx: MenuContext): MenuItem[] {
    const s = ctx.settings.gsettings;
    const items: MenuItem[] = [];
    let order = 0;
    const heading = (title: string) => items.push({
        id: `key:heading-${title}`, title, kind: 'info', parent: Categories.keybinds, heading: true, searchable: false, order: order++,
    });
    const row = (id: string, key: string, title: string) => {
        if (!key)
            return;
        items.push({id: `key:${id}`, title, kind: 'info', parent: Categories.keybinds, hint: key, order: order++, keywords: [key]});
    };

    heading('Menu');
    row('open-menu', formatAccels(s.get_strv('keybinding-open-menu')), 'Open this menu');
    for (const [section, actions] of KEY_SECTIONS) {
        heading(section);
        for (const [action, title] of actions)
            row(action, formatAccels(s.get_strv(`keybinding-${action}`)), title);
    }
    heading('Workspaces');
    if (ctx.settings.config.numberedWorkspaceKeys) {
        row('ws-switch', 'Super 1…9', 'Switch to workspace N');
        row('ws-move', 'Super Shift 1…9', 'Move the window to workspace N');
    }
    if (ctx.settings.config.manageWorkspaceKeys) {
        row('ws-prev-next', 'Super Ctrl ← →', 'Previous / next workspace');
        row('ws-move-prev-next', 'Super Ctrl Shift ← →', 'Move the window there');
    }
    heading('In the menu');
    MENU_KEYS.forEach(([key, title], i) => row(`menu-${i}`, key, title));
    return items;
}

// ---------------------------------------------------------------- about

function about(ctx: MenuContext, count: () => number): MenuItem[] {
    const p = ctx.theme.current;
    return [
        {
            id: 'about:version', title: `Ondara ${ctx.version}`, subtitle: `Theme ${p.name}`, kind: 'info',
            parent: Categories.about, order: 0, icon: 'help-about-symbolic', hint: p.name, keywords: ['version'],
        },
        {
            id: 'about:reload', title: 'Reload Menu', subtitle: 'Re-read apps, themes, and keybindings', kind: 'action',
            parent: Categories.about, order: 1, icon: 'view-refresh-symbolic', keywords: ['refresh'], keepOpen: true,
            run: () => ctx.reload(),
        },
        {
            id: 'about:preferences', title: 'Ondara Preferences', kind: 'action', parent: Categories.about, order: 2,
            icon: 'preferences-other-symbolic', keywords: ['settings', 'configure', 'options'], hint: 'Ctrl ,',
            run: () => ctx.openPreferences(),
        },
        {
            id: 'about:diagnostics', title: 'Copy Diagnostics', subtitle: 'Version, theme, and shell to the clipboard',
            kind: 'action', parent: Categories.about, order: 3, icon: 'edit-copy-symbolic', keywords: ['debug', 'bug report'],
            run: () => {
                const text = [
                    `Ondara ${ctx.version}`,
                    `GNOME Shell ${Config.PACKAGE_VERSION}`,
                    `Session ${GLib.getenv('XDG_SESSION_TYPE') ?? 'unknown'}`,
                    `Theme ${p.id} (${ctx.theme.chosen ? 'chosen' : 'default'})`,
                    `Menu items ${count()}`,
                ].join('\n');
                St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, text);
                Main.notify('Ondara', 'Diagnostics copied to the clipboard');
            },
        },
    ];
}

// ---------------------------------------------------------------- system

function sessionCall(method: string, args: GLib.Variant | null): void {
    Gio.DBus.session.call('org.gnome.SessionManager', '/org/gnome/SessionManager', 'org.gnome.SessionManager',
        method, args, null, Gio.DBusCallFlags.NONE, -1, null, (_c, res) => {
            try {
                Gio.DBus.session.call_finish(res);
            } catch (e) {
                logError(e as Error, `[Ondara] ${method}`);
            }
        });
}

function suspend(): void {
    Gio.DBus.system.call('org.freedesktop.login1', '/org/freedesktop/login1', 'org.freedesktop.login1.Manager',
        'Suspend', new GLib.Variant('(b)', [true]), null, Gio.DBusCallFlags.NONE, -1, null, (_c, res) => {
            try {
                Gio.DBus.system.call_finish(res);
            } catch (e) {
                logError(e as Error, '[Ondara] Suspend');
                Main.notify('Ondara', "Couldn't suspend");
            }
        });
}

function sink() {
    const control = Volume.getMixerControl();
    return {control, stream: control.get_default_sink()};
}

function volumePercent(): string {
    try {
        const {control, stream} = sink();
        if (!stream)
            return '';
        if (stream.is_muted)
            return 'Muted';
        return `${Math.round(100 * stream.volume / control.get_vol_max_norm())}%`;
    } catch {
        return '';
    }
}

function changeVolume(step: number): void {
    const {control, stream} = sink();
    if (!stream)
        return;
    const max = control.get_vol_max_norm();
    stream.volume = Math.max(0, Math.min(max, stream.volume + step * max));
    if (stream.is_muted && step > 0)
        stream.change_is_muted(false);
    stream.push_volume();
}

/** GNOME Settings panels (gnome-control-center <panel>). */
const PANELS: [string, string, string, string[]][] = [
    ['Wi-Fi', 'wifi', 'network-wireless-symbolic', ['wireless', 'internet']],
    ['Network', 'network', 'network-wired-symbolic', ['ethernet', 'vpn', 'proxy']],
    ['Bluetooth', 'bluetooth', 'bluetooth-active-symbolic', []],
    ['Displays', 'display', 'video-display-symbolic', ['monitor', 'resolution', 'night light']],
    ['Sound', 'sound', 'audio-speakers-symbolic', ['audio', 'volume', 'microphone']],
    ['Power', 'power', 'battery-symbolic', ['battery', 'sleep']],
    ['Multitasking', 'multitasking', 'view-grid-symbolic', ['workspaces', 'hot corner']],
    ['Appearance', 'background', 'preferences-desktop-wallpaper-symbolic', ['wallpaper', 'dark', 'accent']],
    ['Notifications', 'notifications', 'preferences-system-notifications-symbolic', ['do not disturb']],
    ['Search', 'search', 'system-search-symbolic', []],
    ['Apps', 'applications', 'view-app-grid-symbolic', ['default apps', 'permissions']],
    ['Privacy & Security', 'privacy', 'preferences-system-privacy-symbolic', ['location', 'camera', 'screen lock']],
    ['Online Accounts', 'online-accounts', 'goa-panel-symbolic', ['google', 'nextcloud']],
    ['Sharing', 'sharing', 'preferences-system-sharing-symbolic', ['remote desktop', 'file sharing']],
    ['Mouse & Touchpad', 'mouse', 'input-mouse-symbolic', ['pointer', 'scroll']],
    ['Keyboard', 'keyboard', 'input-keyboard-symbolic', ['shortcuts', 'input source', 'layout']],
    ['Printers', 'printers', 'printer-symbolic', []],
    ['Accessibility', 'universal-access', 'preferences-desktop-accessibility-symbolic', ['a11y', 'zoom']],
    ['System', 'system', 'emblem-system-symbolic', ['about', 'users', 'date', 'time', 'region', 'language']],
];

function system(): MenuItem[] {
    const p = Categories.system;
    const action = (id: string, title: string, icon: string, order: number, run: () => void, extra: Partial<MenuItem> = {}): MenuItem =>
        ({id: `sys:${id}`, title, kind: 'action', parent: p, order, icon, run, ...extra});
    const items: MenuItem[] = [
        action('lock', 'Lock Screen', 'system-lock-screen-symbolic', 0, () => Main.screenShield?.lock(true), {keywords: ['lock']}),
        action('suspend', 'Suspend', 'weather-clear-night-symbolic', 1, suspend, {keywords: ['sleep']}),
        action('mute', 'Mute / Unmute', 'audio-volume-muted-symbolic', 2, () => {
            const {stream} = sink();
            stream?.change_is_muted(!stream.is_muted);
        }, {keywords: ['sound', 'silence', 'audio'], keepOpen: true, hint: volumePercent()}),
        action('volume-up', 'Volume Up', 'audio-volume-high-symbolic', 3, () => changeVolume(0.05),
            {keywords: ['sound', 'louder', 'audio'], keepOpen: true}),
        action('volume-down', 'Volume Down', 'audio-volume-low-symbolic', 4, () => changeVolume(-0.05),
            {keywords: ['sound', 'quieter', 'audio'], keepOpen: true}),
        action('logout', 'Log Out…', 'system-log-out-symbolic', 5, () => sessionCall('Logout', new GLib.Variant('(u)', [0])),
            {subtitle: "Shows GNOME's log out dialog", keywords: ['sign out', 'exit']}),
        action('restart', 'Restart…', 'system-reboot-symbolic', 6, () => sessionCall('Reboot', null),
            {subtitle: "Shows GNOME's restart dialog", keywords: ['reboot']}),
        action('shutdown', 'Shut Down…', 'system-shutdown-symbolic', 7, () => sessionCall('Shutdown', null),
            {subtitle: "Shows GNOME's power off dialog", keywords: ['power off', 'turn off']}),
    ];

    if (GLib.find_program_in_path('gnome-control-center')) {
        PANELS.forEach(([title, panel, icon, keywords], i) => items.push({
            id: `set:${panel}`,
            title,
            subtitle: 'GNOME Settings',
            kind: 'action',
            parent: Categories.settings,
            order: i,
            icon,
            keywords: ['settings', ...keywords],
            run: () => {
                Gio.Subprocess.new(['gnome-control-center', panel], Gio.SubprocessFlags.NONE);
            },
        }));
    }
    return items;
}

// ---------------------------------------------------------------- all

export function buildMenuItems(ctx: MenuContext): MenuItem[] {
    const items: MenuItem[] = [];
    const add = (name: string, build: () => MenuItem[]) => {
        try {
            items.push(...build());
        } catch (e) {
            logError(e as Error, `[Ondara] menu ${name}`);
        }
    };
    add('home', home);
    add('apps', apps);
    add('appearance', () => appearance(ctx));
    add('windows', () => windows(ctx));
    add('keybinds', () => keybinds(ctx));
    add('system', system);
    add('about', () => about(ctx, () => items.length));
    return items;
}
