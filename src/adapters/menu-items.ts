// What the Super menu lists. Home holds
// Apps, Appearance (Themes, Backgrounds), Windows (Scrolling or Floating mode), Keybinds,
// About, and System (with GNOME Settings panels).

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Config from 'resource:///org/gnome/shell/misc/config.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Volume from 'resource:///org/gnome/shell/ui/status/volume.js';

import {githubRepoUrl, repoLabel} from '../core/github.js';
import {formatAccels} from '../core/menu/keys.js';
import {Categories, ROOT, type MenuItem} from '../core/menu/model.js';
import {allPalettes, paletteById} from '../core/menu/palette.js';
import {backgroundLabel} from './backgrounds.js';
import {DOCK_CHOICES, DOCK_EXTENSION_UUIDS, DOCK_ICON_SIZES, dockTransparencyLabel, type DockService, type DockTransparency} from './dock.js';
import type {Action} from './keybindings.js';
import type {SettingsAdapter, WindowMode} from './settings.js';
import type {OmarchyKind, ThemeService} from './theme.js';

export interface MenuContext {
    settings: SettingsAdapter;
    theme: ThemeService;
    dock: DockService;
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
        category(Categories.themes, 'Themes', 'applications-graphics-symbolic', 0, Categories.appearance, ['theme', 'colors']),
        category(Categories.backgrounds, 'Backgrounds', 'preferences-desktop-wallpaper-symbolic', 1, Categories.appearance, ['wallpaper', 'background', 'desktop']),
        category(Categories.windows, 'Windows', 'view-grid-symbolic', 2, ROOT, ['tiling', 'floating', 'mode', 'columns', 'ondara']),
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
        previewPalette: p,
        current: p.id === chosen,
        run: () => ctx.theme.apply(p.id),
    }));

    items.push(...backgroundItems(ctx));
    items.push({
        id: 'look:dark-mode',
        title: 'Toggle Dark Mode',
        subtitle: 'Switch GNOME between light and dark',
        kind: 'action',
        parent: Categories.appearance,
        order: 3,
        icon: 'weather-clear-night-symbolic',
        keywords: ['dark', 'light', 'night', 'style'],
        hint: ctx.theme.darkMode ? 'On' : 'Off',
        keepOpen: true,
        run: () => ctx.theme.toggleDarkMode(),
    });
    items.push(...dockItems(ctx));
    items.push(...importItems(ctx), ...uninstallItems(ctx));
    return items;
}

/** Appearance › Import Omarchy Themes: everything at once, or one theme at a time. */
function importItems(ctx: MenuContext): MenuItem[] {
    const t = ctx.theme;
    const catalog = t.catalog;
    if (!catalog)
        t.ensureCatalog();
    const installed = new Set(t.imported.map(p => p.id));
    const busy = t.busy;
    const items: MenuItem[] = [
        category(Categories.importThemes, 'Import Omarchy Themes', 'folder-download-symbolic', 6, Categories.appearance,
            ['omarchy', 'import', 'download', 'install', 'themes', 'community']),
        category(Categories.importOfficial, 'Official Themes', 'starred-symbolic', 3, Categories.importThemes,
            ['omarchy', 'official']),
        category(Categories.importCommunity, 'Community Themes', 'system-users-symbolic', 4, Categories.importThemes,
            ['omarchy', 'community', 'extra']),
    ];
    if (busy)
        items[0].hint = 'Working…';
    const official = catalog?.official ?? [];
    const community = catalog?.community ?? [];
    const row = (id: string, title: string, subtitle: string, order: number, icon: string, run: () => void,
        extra: Partial<MenuItem> = {}): MenuItem =>
        ({id, title, subtitle, kind: 'action', parent: Categories.importThemes, order, icon, run,
            keywords: ['omarchy', 'import', 'themes'], ...extra});
    if (official.length > 0) {
        items.push(row('import:all-official', 'Import All Official Themes',
            `${official.length} themes from Omarchy itself, with their wallpapers`, 0, 'folder-download-symbolic',
            () => t.importThemes('official', ['--all'], 'every official Omarchy theme'),
            {confirm: `Download all ${official.length} official Omarchy themes?`}));
    }
    if (community.length > 0) {
        items.push(row('import:all-community', 'Import All Community Themes',
            `${community.length} themes from the Omarchy manual's list; this can take a few minutes`, 1, 'folder-download-symbolic',
            () => t.importThemes('community', ['--all'], 'every community Omarchy theme'),
            {confirm: `Download all ${community.length} community Omarchy themes?`}));
    }
    items.push(row('import:url', 'Install from GitHub URL…',
        "Paste a theme repository's URL into the search, or copy it and press Enter", 2, 'insert-link-symbolic',
        () => installFromClipboard(t), {keywords: ['omarchy', 'import', 'install', 'github', 'url', 'link', 'repository', 'custom']}));
    items.push(row('import:refresh', catalog ? 'Refresh Theme List' : 'Download Theme List',
        catalog ? 'Check Omarchy for new themes' : 'Fetch the list of Omarchy themes', 3, 'view-refresh-symbolic',
        () => t.refreshCatalog(), {keepOpen: true}));
    const entry = (e: {id: string; name: string}, parent: string, kind: OmarchyKind, key: string, i: number): MenuItem => ({
        id: `import:${e.id}`,
        title: e.name,
        subtitle: installed.has(e.id) ? 'Installed · Enter to update it' : (kind === 'official' ? 'Official Omarchy theme' : 'Community Omarchy theme'),
        kind: 'action',
        parent,
        order: i,
        icon: installed.has(e.id) ? 'object-select-symbolic' : 'folder-download-symbolic',
        keywords: ['omarchy', 'import', kind],
        current: installed.has(e.id),
        previewPalette: paletteById(e.id) ?? undefined,
        run: () => t.importThemes(kind, [key], e.name),
    });
    official.forEach((e, i) => e.slug && items.push(entry(e, Categories.importOfficial, 'official', e.slug, i)));
    community.forEach((e, i) => e.url && items.push(entry(e, Categories.importCommunity, 'community', e.url, i)));
    return items;
}

/** Install the theme whose GitHub URL is on the clipboard. */
function installFromClipboard(t: ThemeService): void {
    St.Clipboard.get_default().get_text(St.ClipboardType.CLIPBOARD, (_clipboard, text) => {
        if (!t.importFromUrl(text ?? ''))
            Main.notify('Ondara', "Copy an Omarchy theme's GitHub URL first, or paste it into the Super menu's search.");
    });
}

/**
 * Rows made from what's typed in the Super menu: a GitHub repository URL
 * offers to install that repository as an Omarchy theme.
 */
export function queryMenuItems(ctx: MenuContext, text: string): MenuItem[] {
    const url = githubRepoUrl(text);
    if (!url)
        return [];
    return [{
        id: 'import:typed-url',
        title: `Install Theme from ${repoLabel(url)}`,
        subtitle: 'Download this Omarchy theme from GitHub (or update it)',
        kind: 'action',
        parent: Categories.importThemes,
        icon: 'folder-download-symbolic',
        searchable: false,
        run: () => ctx.theme.importFromUrl(url),
    }];
}

/** Appearance › Uninstall Themes: imported themes, one at a time or all together. */
function uninstallItems(ctx: MenuContext): MenuItem[] {
    const imported = ctx.theme.imported;
    if (imported.length === 0)
        return [];
    const items: MenuItem[] = [
        category(Categories.uninstallThemes, 'Uninstall Themes', 'user-trash-symbolic', 7, Categories.appearance,
            ['uninstall', 'remove', 'delete', 'omarchy', 'themes']),
        {
            id: 'uninstall:all',
            title: 'Uninstall All Themes',
            subtitle: `Remove all ${imported.length} imported themes and their wallpapers`,
            kind: 'action',
            parent: Categories.uninstallThemes,
            order: 0,
            icon: 'user-trash-symbolic',
            keywords: ['uninstall', 'remove', 'delete', 'all'],
            confirm: `Uninstall all ${imported.length} imported themes?`,
            run: () => ctx.theme.uninstallThemes('--all', 'all imported themes'),
        },
    ];
    imported.forEach((p, i) => items.push({
        id: `uninstall:${p.id}`,
        title: p.name,
        subtitle: 'Remove this theme and its wallpapers',
        kind: 'action',
        parent: Categories.uninstallThemes,
        order: i + 1,
        swatch: p.border.length > 1 ? p.border : [p.colors.accent, p.colors.background],
        keywords: ['uninstall', 'remove', 'delete', p.id],
        confirm: `Uninstall ${p.name}?`,
        run: () => ctx.theme.uninstallThemes([p.id], p.name),
    }));
    return items;
}

/**
 * A dock is running, not just installed: Dash to Dock can be installed but
 * off (common on Fedora). Ubuntu Dock is turned on by Ubuntu's session mode,
 * not `enabled-extensions`, so ask the extension manager.
 */
function dockRunning(): boolean {
    const ACTIVE = 1; // ExtensionState.ENABLED / ACTIVE, the same value on every GNOME version
    return DOCK_EXTENSION_UUIDS.some(uuid => Main.extensionManager.lookup(uuid)?.state === ACTIVE);
}

function dockSubtitle(value: DockTransparency): string {
    if (value === 'default')
        return "The shell theme's dock";
    if (value === 'dynamic')
        return 'See-through until a window touches the dock';
    return `${Math.round(value * 100)}% opaque`;
}

/** Appearance › Dock Transparency: the dock's modes and fixed opacities. */
function dockItems(ctx: MenuContext): MenuItem[] {
    if (!dockRunning() || !ctx.dock.available)
        return [];
    const now = ctx.dock.transparency;
    const choices: [DockTransparency, string][] = DOCK_CHOICES.map(v => [v, dockSubtitle(v)]);
    const items: MenuItem[] = [
        category(Categories.dock, 'Dock Transparency', 'view-reveal-symbolic', 4, Categories.appearance,
            ['dock', 'transparency', 'opacity', 'translucent', 'dash']),
    ];
    // The category row shows the current setting.
    items[0].hint = dockTransparencyLabel(now);
    choices.forEach(([value, subtitle], i) => items.push({
        id: `dock:${value}`,
        title: dockTransparencyLabel(value),
        subtitle,
        kind: 'action',
        parent: Categories.dock,
        order: i,
        icon: 'view-reveal-symbolic',
        keywords: ['dock', 'transparency', 'opacity'],
        current: value === now,
        keepOpen: true,
        run: () => ctx.dock.setTransparency(value),
    }));
    items.push(...dockIconItems(ctx));
    return items;
}

/** Appearance › Dock Icon Size: the icons' size in pixels. */
function dockIconItems(ctx: MenuContext): MenuItem[] {
    const now = ctx.dock.iconSize;
    const items: MenuItem[] = [
        category(Categories.dockIcons, 'Dock Icon Size', 'zoom-in-symbolic', 5, Categories.appearance,
            ['dock', 'icon', 'size', 'scale', 'big', 'small', 'dash']),
    ];
    items[0].hint = `${now} px`;
    DOCK_ICON_SIZES.forEach((px, i) => items.push({
        id: `dock-icons:${px}`,
        title: `${px} px`,
        subtitle: px === 48 ? 'The dock\'s default size' : px < 48 ? 'Smaller than the default' : 'Larger than the default',
        kind: 'action',
        parent: Categories.dockIcons,
        order: i,
        icon: 'zoom-in-symbolic',
        keywords: ['dock', 'icon', 'size'],
        current: px === now,
        keepOpen: true,
        run: () => ctx.dock.setIconSize(px),
    }));
    return items;
}

/** Appearance › Backgrounds: Next Background, then the current theme's wallpapers, its solid color, and its folder. */
function backgroundItems(ctx: MenuContext): MenuItem[] {
    const p = ctx.theme.current;
    const list = ctx.theme.backgrounds();
    const showing = ctx.theme.background;
    const items: MenuItem[] = list.map((path, i) => ({
        id: `background:${GLib.path_get_basename(path)}`,
        title: backgroundLabel(path),
        subtitle: `${p.name} wallpaper`,
        kind: 'action',
        parent: Categories.backgrounds,
        order: i,
        icon: 'image-x-generic-symbolic',
        keywords: ['wallpaper', 'background', p.id],
        current: path === showing,
        keepOpen: true,
        run: () => ctx.theme.setBackground(path),
    }));
    if (list.length > 1) {
        const at = list.indexOf(showing ?? '');
        items.push({
            id: 'look:next-background',
            title: 'Next Background',
            subtitle: `The ${p.name} theme's next wallpaper`,
            kind: 'action',
            parent: Categories.backgrounds,
            order: -1,
            icon: 'preferences-desktop-wallpaper-symbolic',
            keywords: ['wallpaper', 'background', 'desktop'],
            hint: at >= 0 ? `${at + 1}/${list.length}` : `–/${list.length}`,
            keepOpen: true,
            run: () => ctx.theme.nextBackground(),
        });
    }
    items.push({
        id: 'background:solid',
        title: 'Solid Color',
        subtitle: `${p.name}'s background color`,
        kind: 'action',
        parent: Categories.backgrounds,
        order: list.length,
        swatch: [p.colors.background],
        keywords: ['wallpaper', 'background', 'plain', 'color'],
        current: showing === null,
        keepOpen: true,
        run: () => ctx.theme.setBackground(null),
    }, {
        id: 'background:folder',
        title: 'Add Backgrounds…',
        subtitle: `Open ${p.name}'s wallpaper folder; images there show up here`,
        kind: 'action',
        parent: Categories.backgrounds,
        order: list.length + 1,
        icon: 'folder-pictures-symbolic',
        keywords: ['wallpaper', 'background', 'folder', 'add', 'images'],
        run: () => ctx.theme.openBackgroundsFolder(),
    });
    return items;
}

// ---------------------------------------------------------------- windows

const WINDOW_MODES: [WindowMode, string, string, string, string[]][] = [
    ['scrolling', 'Scrolling', 'Windows tile in columns on a scrolling strip', 'view-grid-symbolic', ['tiling', 'tile', 'columns', 'strip']],
    ['floating', 'Floating', 'Normal GNOME windows you move and resize freely', 'window-restore-symbolic', ['float', 'free', 'normal', 'stacking']],
];

function windows(ctx: MenuContext): MenuItem[] {
    const mode = ctx.settings.config.windowMode;
    return WINDOW_MODES.map(([id, title, subtitle, icon, keywords], i) => ({
        id: `win:mode-${id}`,
        title,
        subtitle,
        kind: 'action',
        parent: Categories.windows,
        order: i,
        icon,
        keywords: ['window', 'mode', ...keywords],
        current: id === mode,
        run: () => ctx.settings.gsettings.set_string('window-mode', id),
    }));
}

// ---------------------------------------------------------------- keybinds

const KEY_SECTIONS: [string, [string, string][]][] = [
    ['Apps', [
        ['open-terminal', 'New Ghostty window'], ['open-browser', 'Web browser'],
    ]],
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
    // Floating mode leaves only the app keys bound; GNOME's own keys apply.
    const tiling = ctx.settings.config.windowMode === 'scrolling';
    for (const [section, actions] of KEY_SECTIONS) {
        if (!tiling && section !== 'Apps')
            continue;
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
