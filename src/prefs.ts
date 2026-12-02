// Ondara preferences (libadwaita, §6 "Settings").

import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {allPalettes, DEFAULT_THEME, type Palette} from './core/menu/palette.js';
import {addBackground, backgroundLabel, backgroundsDir, chosenBackground, listBackgrounds, openBackgroundsFolder, setChosenBackground} from './adapters/backgrounds.js';
import {DOCK_CHOICES, DOCK_ICON_SIZES, DockService, dockTransparencyLabel} from './adapters/dock.js';
import {loadImportedThemes} from './adapters/imported-themes.js';
import {DEFAULT_FLOAT_RULES, parseRules, type FloatRule} from './core/rules.js';

const KEYBINDINGS: [string, string][] = [
    ['open-menu', 'Open the Super menu'],
    ['open-terminal', 'Open a new Ghostty window'],
    ['open-browser', 'Open the default web browser'],
    ['focus-left', 'Focus previous column'],
    ['focus-right', 'Focus next column'],
    ['focus-up', 'Focus tile above'],
    ['focus-down', 'Focus tile below'],
    ['move-left', 'Move window left (tuck)'],
    ['move-right', 'Move window right (tuck)'],
    ['move-up', 'Move window up in column'],
    ['move-down', 'Move window down in column'],
    ['grow', 'Make column wider'],
    ['shrink', 'Make column narrower'],
    ['grow-height', 'Make tile taller'],
    ['shrink-height', 'Make tile shorter'],
    ['cycle-width', 'Cycle width presets'],
    ['maximize-column', 'Toggle maximize column'],
    ['fullscreen', 'Toggle fullscreen'],
    ['center-column', 'Center column'],
    ['toggle-float', 'Toggle floating'],
    ['reset-size', 'Reset column size'],
    ['focus-first', 'Focus first column'],
    ['focus-last', 'Focus last column'],
    ['focus-monitor-right', 'Focus monitor on the right'],
    ['focus-monitor-left', 'Focus monitor on the left'],
    ['move-monitor-right', 'Move window to monitor on the right'],
    ['move-monitor-left', 'Move window to monitor on the left'],
];

const CONFLICTING: Record<string, string> = {
    'tiling-assistant@ubuntu.com': 'Tiling Assistant',
    'tiling-assistant@leleat-on-github': 'Tiling Assistant',
    'paperwm@paperwm.github.com': 'PaperWM',
    'paperwm@hedning:matrix.org': 'PaperWM',
    'forge@jmmaranan.com': 'Forge',
    'pop-shell@system76.com': 'Pop Shell',
    'tilingshell@ferrarodomenico.com': 'Tiling Shell',
    'gTile@vibou': 'gTile',
};

export default class OndaraPreferences extends ExtensionPreferences {
    async fillPreferencesWindow(window: Adw.PreferencesWindow): Promise<void> {
        const settings = this.getSettings();
        window.set_default_size(720, 760);
        window.add(layoutPage(settings));
        window.add(appearancePage(settings));
        window.add(keyboardPage(settings));
        window.add(rulesPage(settings));
    }
}

// ------------------------------------------------------------------ helpers

function spinRow(settings: Gio.Settings, key: string, title: string, min: number, max: number, step: number, subtitle?: string, digits = 0): Adw.SpinRow {
    const row = Adw.SpinRow.new_with_range(min, max, step);
    row.title = title;
    if (subtitle)
        row.subtitle = subtitle;
    row.digits = digits;
    settings.bind(key, row, 'value', Gio.SettingsBindFlags.DEFAULT);
    return row;
}

function switchRow(settings: Gio.Settings, key: string, title: string, subtitle?: string): Adw.SwitchRow {
    const row = new Adw.SwitchRow({title});
    if (subtitle)
        row.subtitle = subtitle;
    settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
    return row;
}

function enumRow(settings: Gio.Settings, key: string, title: string, options: [string, string][], subtitle?: string): Adw.ComboRow {
    const row = new Adw.ComboRow({title, model: Gtk.StringList.new(options.map(o => o[1]))});
    if (subtitle)
        row.subtitle = subtitle;
    const sync = () => {
        const i = options.findIndex(o => o[0] === settings.get_string(key));
        if (i >= 0 && row.selected !== i)
            row.selected = i;
    };
    sync();
    settings.connect(`changed::${key}`, sync);
    row.connect('notify::selected', () => {
        const opt = options[row.selected];
        if (opt && settings.get_string(key) !== opt[0])
            settings.set_string(key, opt[0]);
    });
    return row;
}

function entryRow(settings: Gio.Settings, key: string, title: string, read: () => string, write: (text: string) => boolean): Adw.EntryRow {
    const row = new Adw.EntryRow({title, show_apply_button: true});
    row.text = read();
    settings.connect(`changed::${key}`, () => {
        if (row.text !== read())
            row.text = read();
    });
    row.connect('apply', () => {
        if (!write(row.text)) {
            row.add_css_class('error');
            GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1500, () => {
                row.remove_css_class('error');
                return GLib.SOURCE_REMOVE;
            });
        }
    });
    return row;
}

function isWidthSpec(s: string): boolean {
    return /^(\d*\.?\d+|\d+(\.\d+)?%|\d+px)$/.test(s.trim());
}

function group(title: string, description?: string): Adw.PreferencesGroup {
    return new Adw.PreferencesGroup({title, description: description ?? ''});
}

// ------------------------------------------------------------------ pages

function layoutPage(settings: Gio.Settings): Adw.PreferencesPage {
    const page = new Adw.PreferencesPage({title: 'Layout', icon_name: 'view-dual-symbolic'});

    const mode = group('Window mode', 'Also under Windows in the Super menu. Switching takes effect right away.');
    mode.add(enumRow(settings, 'window-mode', 'Windows', [
        ['scrolling', 'Scrolling: tile in columns on a scrolling strip'],
        ['floating', 'Floating: normal GNOME windows'],
    ]));
    page.add(mode);

    const spacing = group('Spacing');
    spacing.add(spinRow(settings, 'gap', 'Gap', 0, 100, 1, 'Space between columns and tiles (px). Keep it at least as wide as the focus border.'));
    spacing.add(spinRow(settings, 'outer-margin', 'Outer margin', 0, 200, 1, 'Space around the strip (px)'));
    page.add(spacing);

    const widths = group('Column widths', 'Widths are fractions of the screen ("0.5"), percentages ("50%") or pixels ("800px").');
    widths.add(entryRow(settings, 'default-column-width', 'Default width of new columns',
        () => settings.get_string('default-column-width'),
        text => {
            if (!isWidthSpec(text))
                return false;
            settings.set_string('default-column-width', text.trim());
            return true;
        }));
    widths.add(entryRow(settings, 'width-presets', 'Presets cycled by Super+R (comma-separated)',
        () => settings.get_strv('width-presets').join(', '),
        text => {
            const parts = text.split(',').map(s => s.trim()).filter(Boolean);
            if (parts.length === 0 || !parts.every(isWidthSpec))
                return false;
            settings.set_strv('width-presets', parts);
            return true;
        }));
    widths.add(spinRow(settings, 'resize-step', 'Resize step', 0.01, 0.5, 0.01, 'Super+Plus/Minus step, as a fraction of the screen width', 2));
    page.add(widths);

    const behavior = group('Behavior');
    behavior.add(enumRow(settings, 'scroll-policy', 'Scrolling', [
        ['minimal', 'Minimal: scroll just enough'],
        ['center-focused', 'Always center the focused column'],
        ['center-on-overflow', 'Center when scrolling is needed'],
    ]));
    behavior.add(switchRow(settings, 'center-single-column', 'Center a single window', 'A lone column narrower than the screen sits in the middle instead of at the left edge'));
    behavior.add(enumRow(settings, 'new-window-position', 'New windows open', [
        ['after-focused', 'Right of the focused column'],
        ['end', 'At the end of the strip'],
    ]));
    behavior.add(enumRow(settings, 'move-mode', 'Super+Shift+Left/Right', [
        ['tuck', 'Tuck: move into and out of columns'],
        ['swap', 'Swap whole columns'],
    ]));
    behavior.add(switchRow(settings, 'consume-at-same-row', 'Tuck at the same row', 'Insert into the neighbor column at the same row instead of at the bottom'));
    behavior.add(switchRow(settings, 'focus-wrap', 'Wrap focus', 'Moving focus past the last column or tile wraps around'));
    behavior.add(switchRow(settings, 'overflow-to-workspace', 'Continue onto the next monitor', 'Super+Left/Right at the end of the strip focuses the adjacent monitor'));
    behavior.add(switchRow(settings, 'keep-minimized-slot', 'Keep slots of minimized windows'));
    behavior.add(spinRow(settings, 'animation-duration-ms', 'Animation duration', 0, 2000, 10, 'Milliseconds. Animations also follow GNOME\'s "Reduce Animation" setting.'));
    page.add(behavior);

    const workspaces = group('Workspaces', 'Ondara changes GNOME\'s own workspace settings while enabled and restores them when disabled.');
    workspaces.add(switchRow(settings, 'fixed-workspaces', 'Fixed number of workspaces', 'Instead of GNOME\'s dynamic workspaces, so workspace numbers stay put'));
    const count = spinRow(settings, 'workspace-count', 'Number of workspaces', 1, 12, 1, 'Super+1..9 reach the first nine');
    settings.bind('fixed-workspaces', count, 'sensitive', Gio.SettingsBindFlags.GET);
    workspaces.add(count);
    workspaces.add(switchRow(settings, 'hide-workspace-popup', 'Hide the workspace switcher popup',
        'The row of dots GNOME shows on screen each time you switch workspaces'));
    page.add(workspaces);

    const lock = group('Lock screen');
    lock.add(spinRow(settings, 'lock-blank-delay', 'Keep the lock screen on for', 0, 3600, 5,
        'Seconds before the screen goes black, counted from the last input. 0 keeps GNOME\'s behavior.'));
    page.add(lock);

    return page;
}

function appearancePage(settings: Gio.Settings): Adw.PreferencesPage {
    const page = new Adw.PreferencesPage({title: 'Appearance', icon_name: 'preferences-desktop-appearance-symbolic'});

    // Kadomo themes: the same list as the Super menu's Appearance › Themes.
    const themes = group('Themes', 'Styles the Super menu, focus border, workspace numbers, and supported apps.');
    loadImportedThemes();
    const palettes = allPalettes();
    const themeRow = new Adw.ComboRow({
        title: 'Theme',
        model: Gtk.StringList.new(['None (follow GNOME)', ...palettes.map(p => p.name)]),
    });
    const syncTheme = () => {
        const id = settings.get_string('theme');
        const i = palettes.findIndex(p => p.id === id);
        const want = i >= 0 ? i + 1 : 0;
        if (themeRow.selected !== want)
            themeRow.selected = want;
    };
    syncTheme();
    settings.connect('changed::theme', syncTheme);
    themeRow.connect('notify::selected', () => {
        const id = themeRow.selected === 0 ? '' : palettes[themeRow.selected - 1]?.id ?? '';
        if (settings.get_string('theme') !== id)
            settings.set_string('theme', id);
    });
    themes.add(themeRow);
    page.add(themes);
    page.add(backgroundsGroup(settings, palettes));
    const dock = dockGroup();
    if (dock)
        page.add(dock);

    const border = group('Focus border');
    border.add(spinRow(settings, 'border-width', 'Width', 0, 20, 1, '0 turns the border off'));

    const accent = new Adw.SwitchRow({title: 'Use theme color', subtitle: "The Kadomo theme's accent, or GNOME's accent color when no theme is chosen"});
    const colorRow = new Adw.ActionRow({title: 'Color'});
    const dialog = new Gtk.ColorDialog({with_alpha: true});
    const colorButton = new Gtk.ColorDialogButton({dialog, valign: Gtk.Align.CENTER});
    colorRow.add_suffix(colorButton);
    colorRow.activatable_widget = colorButton;

    const syncColor = () => {
        const value = settings.get_string('border-color');
        const isAccent = !value || value === 'accent' || value === 'theme';
        accent.active = isAccent;
        colorRow.sensitive = !isAccent;
        if (!isAccent) {
            const rgba = new Gdk.RGBA();
            if (rgba.parse(value))
                colorButton.rgba = rgba;
        }
    };
    syncColor();
    settings.connect('changed::border-color', syncColor);
    accent.connect('notify::active', () => {
        const current = settings.get_string('border-color');
        if (accent.active)
            settings.set_string('border-color', 'theme');
        else if (current === 'accent' || current === 'theme')
            settings.set_string('border-color', colorButton.rgba.to_string());
    });
    colorButton.connect('notify::rgba', () => {
        if (!accent.active)
            settings.set_string('border-color', colorButton.rgba.to_string());
    });
    border.add(accent);
    border.add(colorRow);
    border.add(spinRow(settings, 'border-radius', 'Corner radius', 0, 50, 1, 'Try about 12 px for rounded libadwaita windows'));
    border.add(spinRow(settings, 'border-inactive-opacity', 'Opacity on other monitors', 0, 1, 0.05, 'Shown on the last-focused tile of monitors without focus', 2));
    border.add(switchRow(settings, 'border-on-floating', 'Show on floating windows'));
    border.add(switchRow(settings, 'border-on-maximized-column', 'Show on maximized columns'));
    page.add(border);

    const bar = group('Top bar');
    bar.add(switchRow(settings, 'numbered-workspace-indicator', 'Numbered workspaces',
        'Replaces the Activities dots with workspace numbers. Shows the first few, the active one, and those with windows; click the active one for the overview.'));
    const shown = spinRow(settings, 'always-shown-workspaces', 'Always show workspaces', 0, 12, 1, 'Workspaces 1..N stay in the bar even when empty');
    settings.bind('numbered-workspace-indicator', shown, 'sensitive', Gio.SettingsBindFlags.GET);
    bar.add(shown);
    bar.add(switchRow(settings, 'show-indicator', 'Strip minimap', 'Dots for columns, with the visible part highlighted'));
    page.add(bar);

    return page;
}

function keyboardPage(settings: Gio.Settings): Adw.PreferencesPage {
    const page = new Adw.PreferencesPage({title: 'Keyboard', icon_name: 'input-keyboard-symbolic'});

    const conflicts = detectConflicts();
    if (conflicts.length > 0) {
        const warn = group('');
        const row = new Adw.ActionRow({
            title: 'Conflicting extension enabled',
            subtitle: `${conflicts.join(', ')} also tiles windows and grabs Super+arrow keys. Disable it in the Extensions app for Ondara to work reliably.`,
        });
        row.add_prefix(new Gtk.Image({icon_name: 'dialog-warning-symbolic'}));
        row.add_css_class('warning');
        warn.add(row);
        page.add(warn);
    }

    const gnome = group('GNOME integration');
    gnome.add(switchRow(settings, 'manage-workspace-keys', 'Ctrl+Super+Left/Right switch workspaces',
        'Adds these keys (and Ctrl+Shift+Super+Left/Right to move windows) to GNOME\'s own workspace shortcuts'));
    gnome.add(switchRow(settings, 'numbered-workspace-keys', 'Super+1..9 switch to workspace N',
        'Super+Shift+1..9 move the window there. Added to GNOME\'s own workspace shortcuts; takes Super+1..9 from the dash\'s app launching.'));
    gnome.add(switchRow(settings, 'disable-edge-tiling', 'Turn off GNOME edge tiling while enabled'));
    page.add(gnome);

    const keys = group('Shortcuts', 'Click a shortcut to change it. Backspace clears it, Escape cancels.');
    for (const [name, title] of KEYBINDINGS)
        keys.add(shortcutRow(settings, `keybinding-${name}`, title));
    page.add(keys);

    return page;
}

function detectConflicts(): string[] {
    try {
        const shell = new Gio.Settings({schema_id: 'org.gnome.shell'});
        const enabled = new Set(shell.get_strv('enabled-extensions'));
        const disabledAll = shell.get_boolean('disable-user-extensions');
        if (disabledAll)
            return [];
        return [...new Set(Object.entries(CONFLICTING).filter(([u]) => enabled.has(u)).map(([, n]) => n))];
    } catch {
        return [];
    }
}

function acceleratorLabel(accels: string[]): string {
    if (accels.length === 0)
        return 'Disabled';
    return accels.map(a => {
        const [ok, key, mods] = Gtk.accelerator_parse(a);
        return ok ? Gtk.accelerator_get_label(key, mods ?? 0) : a;
    }).join(' / ');
}

function shortcutRow(settings: Gio.Settings, key: string, title: string): Adw.ActionRow {
    const row = new Adw.ActionRow({title, activatable: true});
    const text = new Gtk.Label({valign: Gtk.Align.CENTER, css_classes: ['dim-label']});
    const reset = new Gtk.Button({
        icon_name: 'edit-undo-symbolic', valign: Gtk.Align.CENTER,
        tooltip_text: 'Reset to default', css_classes: ['flat'],
    });
    row.add_suffix(text);
    row.add_suffix(reset);

    const sync = () => {
        const accels = settings.get_strv(key);
        text.label = acceleratorLabel(accels);
        reset.visible = settings.get_user_value(key) !== null;
    };
    sync();
    settings.connect(`changed::${key}`, sync);
    reset.connect('clicked', () => settings.reset(key));
    row.connect('activated', () => captureShortcut(row, title, accel => {
        if (accel === null)
            return;
        settings.set_strv(key, accel === '' ? [] : [accel]);
    }));
    return row;
}

function captureShortcut(parent: Gtk.Widget, title: string, done: (accel: string | null) => void): void {
    const content = new Adw.StatusPage({
        title: 'Press a shortcut',
        description: `New shortcut for “${title}”.\nBackspace to disable, Escape to cancel.`,
        icon_name: 'input-keyboard-symbolic',
    });
    const dialog = new Adw.Window({
        modal: true,
        transient_for: parent.get_root() as Gtk.Window,
        default_width: 440,
        default_height: 300,
        content,
    });
    const controller = new Gtk.EventControllerKey();
    controller.connect('key-pressed', (_c: Gtk.EventControllerKey, keyval: number, _code: number, state: Gdk.ModifierType) => {
        const mods = state & Gtk.accelerator_get_default_mod_mask();
        const lower = Gdk.keyval_to_lower(keyval);
        if (mods === 0 && lower === Gdk.KEY_Escape) {
            dialog.close();
            done(null);
            return Gdk.EVENT_STOP;
        }
        if (mods === 0 && lower === Gdk.KEY_BackSpace) {
            dialog.close();
            done('');
            return Gdk.EVENT_STOP;
        }
        if (isModifierKey(lower) || !Gtk.accelerator_valid(lower, mods))
            return Gdk.EVENT_STOP;
        dialog.close();
        done(Gtk.accelerator_name(lower, mods));
        return Gdk.EVENT_STOP;
    });
    dialog.add_controller(controller);
    dialog.present();
}

function isModifierKey(keyval: number): boolean {
    const names = ['Shift_L', 'Shift_R', 'Control_L', 'Control_R', 'Alt_L', 'Alt_R', 'Super_L', 'Super_R', 'Meta_L', 'Meta_R', 'ISO_Level3_Shift', 'Hyper_L', 'Hyper_R'];
    return names.some(n => Gdk.keyval_from_name(n) === keyval);
}

/** Appearance › Dock: the dock's transparency and icon size, the same choices as the Super menu. */
function dockGroup(): Adw.PreferencesGroup | null {
    const dock = new DockService();
    if (!dock.available)
        return null;
    const g = group('Dock', 'Ubuntu Dock or Dash to Dock. Stock GNOME (e.g. Fedora) has no dock until Dash to Dock is installed.');
    const row = new Adw.ComboRow({
        title: 'Transparency',
        model: Gtk.StringList.new(DOCK_CHOICES.map(dockTransparencyLabel)),
    });
    const index = () => {
        const now = dock.transparency;
        const i = DOCK_CHOICES.findIndex(c => c === now);
        // A fixed opacity set elsewhere (say 0.7) shows as the nearest choice.
        if (i >= 0 || typeof now !== 'number')
            return Math.max(i, 0);
        let best = 2;
        DOCK_CHOICES.forEach((c, j) => {
            if (typeof c === 'number' && Math.abs(c - now) < Math.abs((DOCK_CHOICES[best] as number) - now))
                best = j;
        });
        return best;
    };
    let syncing = false;
    const sizeRow = new Adw.ComboRow({
        title: 'Icon Size',
        model: Gtk.StringList.new(DOCK_ICON_SIZES.map(px => `${px} px`)),
    });
    // A size set elsewhere (say 44) shows as the nearest choice.
    const sizeIndex = () => {
        const now = dock.iconSize;
        let best = 0;
        DOCK_ICON_SIZES.forEach((px, j) => {
            if (Math.abs(px - now) < Math.abs(DOCK_ICON_SIZES[best] - now))
                best = j;
        });
        return best;
    };
    const sync = () => {
        syncing = true;
        row.selected = index();
        sizeRow.selected = sizeIndex();
        syncing = false;
    };
    sync();
    dock.onChanged(sync);
    row.connect('notify::selected', () => {
        const want = DOCK_CHOICES[row.selected];
        if (!syncing && want !== undefined && want !== dock.transparency)
            dock.setTransparency(want);
    });
    sizeRow.connect('notify::selected', () => {
        const want = DOCK_ICON_SIZES[sizeRow.selected];
        if (!syncing && want !== undefined && want !== dock.iconSize)
            dock.setIconSize(want);
    });
    row.connect('destroy', () => dock.destroy());
    g.add(row);
    g.add(sizeRow);
    return g;
}

/** Appearance › Backgrounds: pick each theme's wallpaper, and add images to it. */
function backgroundsGroup(settings: Gio.Settings, palettes: Palette[]): Adw.PreferencesGroup {
    const backgrounds = group('Backgrounds',
        "Each theme remembers its own wallpaper. It's shown when you pick the theme, or right away for the current theme.");

    const themeRow = new Adw.ComboRow({
        title: 'Theme',
        model: Gtk.StringList.new(palettes.map(p => p.name)),
    });
    const current = settings.get_string('theme') || DEFAULT_THEME;
    themeRow.selected = Math.max(0, palettes.findIndex(p => p.id === current));
    const theme = () => palettes[themeRow.selected] ?? palettes[0];

    const pickRow = new Adw.ComboRow({title: 'Background'});
    const folderRow = new Adw.ActionRow({title: 'Wallpaper folder', subtitle_selectable: true});
    const addButton = new Gtk.Button({label: 'Add Image…', valign: Gtk.Align.CENTER});
    const openButton = new Gtk.Button({
        icon_name: 'folder-open-symbolic', valign: Gtk.Align.CENTER, tooltip_text: 'Open folder',
    });
    openButton.add_css_class('flat');
    folderRow.add_suffix(addButton);
    folderRow.add_suffix(openButton);

    let list: string[] = [];
    let syncing = false;
    const sync = () => {
        syncing = true;
        const p = theme();
        list = listBackgrounds(p.id);
        pickRow.model = Gtk.StringList.new(['Solid color', ...list.map(backgroundLabel)]);
        const chosen = chosenBackground(settings, p.id);
        pickRow.selected = chosen ? list.indexOf(chosen) + 1 : 0;
        pickRow.subtitle = list.length ? '' : 'No images yet: add some below';
        folderRow.subtitle = backgroundsDir(p.id);
        syncing = false;
    };
    sync();
    themeRow.connect('notify::selected', sync);
    settings.connect('changed::theme-backgrounds', sync);
    pickRow.connect('notify::selected', () => {
        if (syncing)
            return;
        const i = pickRow.selected;
        setChosenBackground(settings, theme().id, i === 0 ? null : list[i - 1] ?? null);
    });

    openButton.connect('clicked', () => {
        try {
            openBackgroundsFolder(theme().id);
        } catch (e) {
            logError(e as Error, '[Ondara] opening backgrounds folder');
        }
    });
    addButton.connect('clicked', () => {
        const filter = new Gtk.FileFilter({name: 'Images'});
        filter.add_mime_type('image/*');
        const filters = new Gio.ListStore({item_type: Gtk.FileFilter.$gtype});
        filters.append(filter);
        const dialog = new Gtk.FileDialog({title: `Add a ${theme().name} background`, filters});
        const p = theme();
        dialog.open_multiple(addButton.get_root() as Gtk.Window, null, (_d, result) => {
            let files: Gio.ListModel;
            try {
                files = dialog.open_multiple_finish(result);
            } catch {
                return; // Cancelled.
            }
            let first: string | null = null;
            for (let i = 0; i < files.get_n_items(); i++) {
                try {
                    const path = addBackground(p.id, files.get_item(i) as Gio.File);
                    first ??= path;
                } catch (e) {
                    logError(e as Error, '[Ondara] adding background');
                }
            }
            if (first)
                setChosenBackground(settings, p.id, first);
            sync();
        });
    });

    backgrounds.add(themeRow);
    backgrounds.add(pickRow);
    backgrounds.add(folderRow);
    return backgrounds;
}

function rulesPage(settings: Gio.Settings): Adw.PreferencesPage {
    const page = new Adw.PreferencesPage({title: 'Window rules', icon_name: 'view-list-symbolic'});
    const rulesGroup = group('Float rules',
        'Rules match a regular expression against the app ID / WM_CLASS and the title. The first match wins. ' +
        'Dialogs, popups and always-on-top windows always float.');

    const header = new Gtk.Box({spacing: 6});
    const add = new Gtk.Button({icon_name: 'list-add-symbolic', tooltip_text: 'Add rule', css_classes: ['flat']});
    const resetBtn = new Gtk.Button({label: 'Reset', tooltip_text: 'Restore the shipped rules', css_classes: ['flat']});
    header.append(resetBtn);
    header.append(add);
    rulesGroup.set_header_suffix(header);
    page.add(rulesGroup);

    let rows: Gtk.Widget[] = [];
    const load = (): FloatRule[] => {
        const raw = settings.get_string('float-rules');
        return raw.trim() ? parseRules(raw) : DEFAULT_FLOAT_RULES.map(r => ({...r}));
    };
    let rules = load();
    let saving = false;
    const save = () => {
        saving = true;
        settings.set_string('float-rules', JSON.stringify(rules));
        saving = false;
    };

    const render = () => {
        rows.forEach(r => rulesGroup.remove(r));
        rows = [];
        rules.forEach((rule, i) => {
            const expander = new Adw.ExpanderRow({
                title: GLib.markup_escape_text(rule.app || rule.title || '(empty rule)', -1),
                subtitle: `${rule.action ?? 'float'}${rule.width ? ` · width ${rule.width}` : ''}${rule.app && rule.title ? ` · title ${GLib.markup_escape_text(rule.title, -1)}` : ''}`,
            });
            const remove = new Gtk.Button({icon_name: 'user-trash-symbolic', valign: Gtk.Align.CENTER, css_classes: ['flat'], tooltip_text: 'Remove rule'});
            remove.connect('clicked', () => {
                rules.splice(i, 1);
                save();
                render();
            });
            expander.add_suffix(remove);

            const field = (title: string, value: string | undefined, set: (v: string | undefined) => void) => {
                const e = new Adw.EntryRow({title, text: value ?? '', show_apply_button: true});
                e.connect('apply', () => {
                    const v = e.text.trim();
                    set(v || undefined);
                    save();
                    render();
                });
                expander.add_row(e);
            };
            field('App ID / WM_CLASS (regex)', rule.app, v => (rule.app = v));
            field('Title (regex)', rule.title, v => (rule.title = v));
            const action = new Adw.ComboRow({title: 'Action', model: Gtk.StringList.new(['Float', 'Tile'])});
            action.selected = rule.action === 'tile' ? 1 : 0;
            action.connect('notify::selected', () => {
                rule.action = action.selected === 1 ? 'tile' : 'float';
                save();
            });
            expander.add_row(action);
            field('Default width for tiled matches ("0.5", "800px")', rule.width, v => (rule.width = v));

            rulesGroup.add(expander);
            rows.push(expander);
        });
    };
    render();

    add.connect('clicked', () => {
        rules.push({app: '', action: 'float'});
        save();
        render();
    });
    resetBtn.connect('clicked', () => {
        settings.reset('float-rules');
    });
    settings.connect('changed::float-rules', () => {
        if (saving)
            return;
        rules = load();
        render();
    });

    return page;
}
