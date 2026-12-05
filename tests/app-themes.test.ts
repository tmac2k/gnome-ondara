import {execFileSync} from 'node:child_process';
import {closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterAll, beforeAll, expect, it} from 'vitest';
import {allPalettes, bundledPalettes, paletteById, setImportedThemes} from '../src/core/menu/palette.js';

const root = mkdtempSync(join(tmpdir(), 'ondara-themes-'));
const config = join(root, 'config');
const bin = join(root, 'bin');
const bundle = join(root, 'app-themes');
const python = join(bin, 'python3');

beforeAll(() => {
    mkdirSync(bin);
    execFileSync('python3', ['-c', 'import os, sys; os.symlink(sys.executable, sys.argv[1])', python], {stdio: 'inherit'});
    const palettes = join(root, 'palettes.json');
    writeFileSync(palettes, JSON.stringify(bundledPalettes()));
    const fd = openSync(palettes, 'r');
    try {
        execFileSync(python, ['scripts/build-app-themes.py', bundle], {stdio: [fd, 'inherit', 'inherit']});
    } finally {
        closeSync(fd);
    }
    // An isolated PATH ensures the test can never signal a developer's running apps.
    for (const app of ['btop', 'htop', 'vim', 'nvim', 'ghostty', 'starship'])
        writeFileSync(join(bin, app), '#!/bin/sh\nexit 0\n', {mode: 0o700});
    writeFileSync(join(bin, 'code'), `#!/bin/sh
case "$1" in
    --list-extensions) test ! -e "$HOME/installed" || echo ondara.ondara-themes@1.0.0 ;;
    --install-extension) test -s "$2" && echo "$2" > "$HOME/installed" ;;
    *) exit 1 ;;
esac
`, {mode: 0o700});
});

afterAll(() => rmSync(root, {recursive: true, force: true}));

it('switches app palettes without replacing personal settings or duplicating startup hooks', () => {
    const btop = join(config, 'btop/btop.conf');
    const settings = join(config, 'Code/User/settings.json');
    mkdirSync(join(config, 'btop'), {recursive: true});
    mkdirSync(join(config, 'Code/User'), {recursive: true});
    writeFileSync(btop, 'update_ms = 900\ncolor_theme = "Default"\n');
    const personal = '// My overrides\n"[python]":{"workbench.colorTheme":"Other"},"editor.fontSize":19,';
    writeFileSync(settings, '{\n' + personal + '\n}');
    const bashrc = join(root, '.bashrc');
    writeFileSync(bashrc, 'export STARSHIP_CONFIG=elsewhere.toml\n');
    for (const id of ['neon', 'catppuccin-latte', 'catppuccin-latte']) {
        execFileSync(python, [join(bundle, 'apply.py'), id], {
            stdio: 'inherit',
            env: {HOME: root, PATH: bin, XDG_CONFIG_HOME: config, XDG_RUNTIME_DIR: root, TMPDIR: root},
        });
        const p = paletteById(id)!;
        expect(readFileSync(btop, 'utf8')).toContain('update_ms = 900\ncolor_theme = "ondara"\ntheme_background = False\n');
        expect(readFileSync(join(config, 'btop/themes/ondara.theme'), 'utf8')).toContain(`theme[main_bg]="${p.colors.background}"`);
        expect(readFileSync(join(config, 'htop/htoprc'), 'utf8')).toBe(`color_scheme=${p.mode === 'light' ? 3 : 0}\n`);
        expect(readFileSync(join(config, 'ghostty/themes/Ondara'), 'utf8')).toContain(`palette = 1=${p.colors.color1}`);
        const prompt = readFileSync(join(config, 'ondara/starship.toml'), 'utf8');
        expect(prompt).toContain(`# ${p.name}: Ondara's Starship prompt`);
        expect(prompt).toMatch(/^text = "#[0-9a-f]{6}"$/m);
        expect(prompt).not.toContain('{{');
        expect(readFileSync(join(root, '.vim/colors/ondara.vim'), 'utf8')).toContain(`set background=${p.mode}`);
        expect(readFileSync(join(config, 'nvim/colors/ondara.lua'), 'utf8')).toContain(`bg = "${p.colors.background}"`);
        const jsonc = readFileSync(settings, 'utf8');
        expect(jsonc).toContain(personal);
        expect(jsonc.match(/"workbench.colorTheme": "Ondara [^"]+"/g)).toEqual([`"workbench.colorTheme": "Ondara ${p.name}"`]);
    }
    expect(readFileSync(join(config, 'ghostty/config'), 'utf8').match(/^config-file/gm)).toHaveLength(1);
    expect(readFileSync(btop, 'utf8').match(/^theme_background/gm)).toHaveLength(1);
    const rc = readFileSync(bashrc, 'utf8');
    expect(rc.startsWith('export STARSHIP_CONFIG=elsewhere.toml\n')).toBe(true);
    expect(rc.match(/# >>> ondara/g)).toHaveLength(1);
});

it('gives btop a transparent background when the installer sets app defaults', () => {
    const home = mkdtempSync(join(root, 'defaults-'));
    const btop = join(home, 'config/btop/btop.conf');
    mkdirSync(join(home, 'config/btop'), {recursive: true});
    writeFileSync(btop, 'theme_background = True\nupdate_ms = 900\n');
    execFileSync(python, [join(bundle, 'apply.py'), '--defaults'], {
        stdio: 'inherit',
        env: {HOME: home, PATH: bin, XDG_CONFIG_HOME: join(home, 'config')},
    });
    expect(readFileSync(btop, 'utf8')).toBe('theme_background = False\nupdate_ms = 900\n');
});

it('gives Ghostty the Nerd Font at 12pt with blur and padding but no title bar, keeping what the config already sets', () => {
    const home = mkdtempSync(join(root, 'ghostty-'));
    const ghostty = join(home, 'config/ghostty/config');
    mkdirSync(join(home, 'config/ghostty'), {recursive: true});
    writeFileSync(ghostty, 'font-size = 14\nwindow-padding-x = 4\n');
    for (let i = 0; i < 2; i++) {
        execFileSync(python, [join(bundle, 'apply.py'), '--defaults'], {
            stdio: 'inherit',
            env: {HOME: home, PATH: bin, XDG_CONFIG_HOME: join(home, 'config')},
        });
    }
    expect(readFileSync(ghostty, 'utf8')).toBe(
        'font-size = 14\nwindow-padding-x = 4\nfont-family = "JetBrainsMono Nerd Font"\nbackground-blur = 20\n' +
        'window-decoration = none\nwindow-padding-y = 12\nwindow-padding-balance = true\nbackground-opacity = 0.75\n');
});

it('gives GNOME its own fonts back, keeping a font the user chose', () => {
    const home = mkdtempSync(join(root, 'system-font-'));
    const tools = join(home, 'bin');
    mkdirSync(tools);
    // dconf keeps each key in a file.
    const store = `import os, sys
def stored(path):
    return os.path.join(os.environ['HOME'], 'dconf', path.strip('/').replace('/', '.'))
`;
    writeFileSync(join(tools, 'dconf'), `#!${python}
${store}
verb, path = sys.argv[1:3]
if verb == 'write':
    os.makedirs(os.path.dirname(stored(path)), exist_ok=True)
    open(stored(path), 'w').write(sys.argv[3])
elif verb == 'reset':
    os.path.exists(stored(path)) and os.remove(stored(path))
elif os.path.exists(stored(path)):
    print(open(stored(path)).read())
`, {mode: 0o700});
    const key = (name: string) => join(home, 'dconf', `org.gnome.desktop.${name}`);
    mkdirSync(join(home, 'dconf'));
    // Fonts an older version set: ones still as Ondara wrote them, one the user changed since.
    writeFileSync(key('interface.monospace-font-name'), "'JetBrainsMono Nerd Font 10'");
    writeFileSync(key('interface.font-name'), "'JetBrainsMono Nerd Font 11'");
    writeFileSync(key('wm.preferences.titlebar-font'), "'Inter Bold 11'");
    mkdirSync(join(home, 'state/ondara'), {recursive: true});
    writeFileSync(join(home, 'state/ondara/system-font.json'), JSON.stringify({
        '/org/gnome/desktop/interface/monospace-font-name': "'JetBrainsMono Nerd Font 10'",
        '/org/gnome/desktop/interface/font-name': "'JetBrainsMono Nerd Font 11'",
        '/org/gnome/desktop/wm/preferences/titlebar-font': "'JetBrainsMono Nerd Font Bold 11'",
    }));
    for (let i = 0; i < 2; i++) {
        execFileSync(python, [join(bundle, 'apply.py'), '--defaults'], {
            stdio: 'inherit',
            env: {HOME: home, PATH: tools, XDG_CONFIG_HOME: join(home, 'config'), XDG_STATE_HOME: join(home, 'state')},
        });
    }
    expect(existsSync(key('interface.monospace-font-name'))).toBe(false);
    expect(existsSync(key('interface.font-name'))).toBe(false);
    expect(readFileSync(key('wm.preferences.titlebar-font'), 'utf8')).toBe("'Inter Bold 11'");
    expect(existsSync(join(home, 'state/ondara/system-font.json'))).toBe(false);
});

it('sets the opt-in Ubuntu Sans as GNOME\'s interface font, recording it, and keeps a font the user picks after', () => {
    const home = mkdtempSync(join(root, 'ubuntu-font-'));
    const tools = join(home, 'bin');
    mkdirSync(tools);
    // dconf keeps each key in a file; gsettings writes through it.
    const store = `import os, sys
def stored(path):
    return os.path.join(os.environ['HOME'], 'dconf', path.strip('/').replace('/', '.'))
`;
    writeFileSync(join(tools, 'dconf'), `#!${python}
${store}
verb, path = sys.argv[1:3]
if verb == 'write':
    os.makedirs(os.path.dirname(stored(path)), exist_ok=True)
    open(stored(path), 'w').write(sys.argv[3])
elif verb == 'reset':
    os.path.exists(stored(path)) and os.remove(stored(path))
elif os.path.exists(stored(path)):
    print(open(stored(path)).read())
`, {mode: 0o700});
    writeFileSync(join(tools, 'gsettings'), `#!${python}
${store}
verb, schema, key = sys.argv[1:4]
path = '/' + schema.replace('.', '/') + '/' + key
if verb == 'set':
    os.makedirs(os.path.dirname(stored(path)), exist_ok=True)
    open(stored(path), 'w').write(sys.argv[4])
`, {mode: 0o700});
    const key = (name: string) => join(home, 'dconf', `org.gnome.desktop.${name}`);
    mkdirSync(join(home, 'dconf'));
    writeFileSync(key('interface.font-name'), "'Cantarell 11'");
    writeFileSync(key('interface.monospace-font-name'), "'Source Code Pro 10'");
    const env = {HOME: home, PATH: tools, XDG_CONFIG_HOME: join(home, 'config'), XDG_STATE_HOME: join(home, 'state')};
    const run = (...parts: string[]) =>
        execFileSync(python, [join(bundle, 'apply.py'), '--defaults', ...parts], {stdio: 'inherit', env});

    // Plain --defaults leaves it alone: it is opt-in.
    run();
    expect(readFileSync(key('interface.font-name'), 'utf8')).toBe("'Cantarell 11'");

    run('ubuntu-font');
    expect(readFileSync(key('interface.font-name'), 'utf8')).toBe("'Ubuntu Sans 11'");
    expect(readFileSync(key('interface.document-font-name'), 'utf8')).toBe("'Ubuntu Sans 11'");
    expect(readFileSync(key('wm.preferences.titlebar-font'), 'utf8')).toBe("'Ubuntu Sans Bold 11'");
    expect(readFileSync(key('interface.monospace-font-name'), 'utf8')).toBe("'Source Code Pro 10'");
    const recorded = JSON.parse(readFileSync(join(home, 'state/ondara/originals.json'), 'utf8')).dconf;
    expect(recorded['/org/gnome/desktop/interface/font-name']).toEqual({previous: "'Cantarell 11'", written: "'Ubuntu Sans 11'"});
    expect(recorded['/org/gnome/desktop/wm/preferences/titlebar-font']).toEqual({previous: null, written: "'Ubuntu Sans Bold 11'"});

    // The user picks another titlebar font; installing again keeps it.
    writeFileSync(key('wm.preferences.titlebar-font'), "'Inter Bold 11'");
    run('ubuntu-font');
    expect(readFileSync(key('wm.preferences.titlebar-font'), 'utf8')).toBe("'Inter Bold 11'");
    expect(readFileSync(key('interface.font-name'), 'utf8')).toBe("'Ubuntu Sans 11'");
});

it('makes Ghostty the default terminal and docks it once, then keeps what the user picks', () => {
    const home = mkdtempSync(join(root, 'default-terminal-'));
    const tools = join(home, 'bin');
    mkdirSync(tools);
    mkdirSync(join(home, 'data/applications'), {recursive: true});
    mkdirSync(join(home, 'config'));
    writeFileSync(join(home, 'data/applications/com.mitchellh.ghostty.desktop'), '[Desktop Entry]\n');
    writeFileSync(join(tools, 'ghostty'), '#!/bin/sh\nexit 0\n', {mode: 0o700});
    writeFileSync(join(tools, 'gsettings'), `#!${python}
import os, sys
stored = os.path.join(os.environ['HOME'], 'favorites')
if sys.argv[1:4] == ['set', 'org.gnome.shell', 'favorite-apps']:
    open(stored, 'w').write(sys.argv[4])
elif sys.argv[1:4] == ['get', 'org.gnome.shell', 'favorite-apps']:
    print(open(stored).read() if os.path.exists(stored) else "@as ['org.gnome.Nautilus.desktop']")
`, {mode: 0o700});
    writeFileSync(join(tools, 'dconf'), `#!${python}
import os, sys
verb, path = sys.argv[1:3]
stored = os.path.join(os.environ['HOME'], 'dconf', path.strip('/').replace('/', '.'))
if verb == 'write':
    os.makedirs(os.path.dirname(stored), exist_ok=True)
    open(stored, 'w').write(sys.argv[3])
elif os.path.exists(stored):
    print(open(stored).read())
`, {mode: 0o700});
    const list = join(home, 'config/xdg-terminals.list');
    const gnomeList = join(home, 'config/gnome-xdg-terminals.list');
    const exec = join(home, 'dconf/org.gnome.desktop.default-applications.terminal.exec');
    writeFileSync(gnomeList, 'org.gnome.Terminal.desktop\n');
    const run = () => execFileSync(python, [join(bundle, 'apply.py'), '--defaults'], {
        stdio: 'inherit',
        env: {HOME: home, PATH: tools, XDG_CONFIG_HOME: join(home, 'config'), XDG_DATA_HOME: join(home, 'data'),
            XDG_DATA_DIRS: join(home, 'none'), XDG_STATE_HOME: join(home, 'state'), XDG_CURRENT_DESKTOP: 'GNOME'},
    });
    run();
    run();
    expect(readFileSync(list, 'utf8')).toBe('com.mitchellh.ghostty.desktop\n');
    expect(readFileSync(gnomeList, 'utf8')).toBe('com.mitchellh.ghostty.desktop\norg.gnome.Terminal.desktop\n');
    expect(readFileSync(exec, 'utf8')).toBe("'ghostty'");
    expect(readFileSync(exec + '-arg', 'utf8')).toBe("'-e'");
    const record = JSON.parse(readFileSync(join(home, 'state/ondara/default-terminal.json'), 'utf8'));
    expect(record[list].previous).toBeNull();
    expect(record[gnomeList].previous).toBe('org.gnome.Terminal.desktop\n');
    expect(record['/org/gnome/desktop/default-applications/terminal/exec']).toEqual({previous: null, written: "'ghostty'"});
    expect(record.dock).toBe('com.mitchellh.ghostty.desktop');
    const favorites = join(home, 'favorites');
    expect(readFileSync(favorites, 'utf8')).toBe("['com.mitchellh.ghostty.desktop', 'org.gnome.Nautilus.desktop']");

    writeFileSync(gnomeList, 'org.gnome.Terminal.desktop\n');
    writeFileSync(exec, "'kgx'");
    writeFileSync(favorites, "['org.gnome.Nautilus.desktop']");
    run();
    expect(readFileSync(gnomeList, 'utf8')).toBe('org.gnome.Terminal.desktop\n');
    expect(readFileSync(exec, 'utf8')).toBe("'kgx'");
    expect(readFileSync(favorites, 'utf8')).toBe("['org.gnome.Nautilus.desktop']");
});

it('makes Chromium the default browser and docks it once, then keeps what the user picks', () => {
    const home = mkdtempSync(join(root, 'default-browser-'));
    const tools = join(home, 'bin');
    mkdirSync(tools);
    mkdirSync(join(home, 'data/applications'), {recursive: true});
    mkdirSync(join(home, 'config'));
    writeFileSync(join(home, 'data/applications/chromium.desktop'), '[Desktop Entry]\n');
    writeFileSync(join(tools, 'gsettings'), `#!${python}
import os, sys
stored = os.path.join(os.environ['HOME'], 'favorites')
if sys.argv[1] == 'set':
    open(stored, 'w').write(sys.argv[4])
else:
    print(open(stored).read() if os.path.exists(stored) else "['firefox.desktop', 'org.gnome.Nautilus.desktop']")
`, {mode: 0o700});
    const list = join(home, 'config/mimeapps.list');
    const favorites = join(home, 'favorites');
    writeFileSync(list, '[Added Associations]\ntext/html=firefox.desktop;\n\n[Default Applications]\n' +
        'x-scheme-handler/http=firefox.desktop;\nimage/png=org.gnome.Loupe.desktop\n');
    const run = () => execFileSync(python, [join(bundle, 'apply.py'), '--defaults'], {
        stdio: 'inherit',
        env: {HOME: home, PATH: tools, XDG_CONFIG_HOME: join(home, 'config'), XDG_DATA_HOME: join(home, 'data'),
            XDG_DATA_DIRS: join(home, 'none'), XDG_STATE_HOME: join(home, 'state')},
    });
    run();
    run();
    expect(readFileSync(list, 'utf8')).toBe('[Added Associations]\ntext/html=firefox.desktop;\n\n[Default Applications]\n' +
        'application/xhtml+xml=chromium.desktop\ntext/html=chromium.desktop\nx-scheme-handler/https=chromium.desktop\n' +
        'x-scheme-handler/http=chromium.desktop\nimage/png=org.gnome.Loupe.desktop\n');
    expect(readFileSync(favorites, 'utf8')).toBe("['chromium.desktop', 'firefox.desktop', 'org.gnome.Nautilus.desktop']");
    const record = JSON.parse(readFileSync(join(home, 'state/ondara/default-browser.json'), 'utf8'));
    expect(record.dock).toBe('chromium.desktop');
    expect(record.mime[list]['x-scheme-handler/http']).toEqual({previous: 'firefox.desktop;', written: 'chromium.desktop'});
    expect(record.mime[list]['text/html']).toEqual({previous: null, written: 'chromium.desktop'});

    const chosen = readFileSync(list, 'utf8').replaceAll('chromium.desktop', 'firefox.desktop');
    writeFileSync(list, chosen);
    writeFileSync(favorites, "['firefox.desktop']");
    run();
    expect(readFileSync(list, 'utf8')).toBe(chosen);
    expect(readFileSync(favorites, 'utf8')).toBe("['firefox.desktop']");
});

it('renders and applies an imported Omarchy theme from the palette it is sent', () => {
    setImportedThemes([{id: 'omarchy-test-night', name: 'Omarchy Test Night',
        values: {mode: 'dark', background: '#101010', foreground: '#e0e0e0', accent: '#ff8800'}}]);
    const p = paletteById('omarchy-test-night')!;
    expect(allPalettes().map(x => x.id)).toContain('omarchy-test-night');
    const home = mkdtempSync(join(root, 'imported-'));
    const conf = join(home, 'config');
    mkdirSync(join(conf, 'Code/User'), {recursive: true});
    execFileSync(python, [join(bundle, 'apply.py'), '--palette'], {
        input: JSON.stringify(p),
        stdio: ['pipe', 'inherit', 'inherit'],
        env: {HOME: home, PATH: bin, XDG_CONFIG_HOME: conf, XDG_STATE_HOME: join(home, 'state'), XDG_RUNTIME_DIR: home, TMPDIR: home},
    });
    expect(readFileSync(join(conf, 'ghostty/themes/Ondara'), 'utf8')).toContain('background = #101010');
    expect(readFileSync(join(conf, 'Code/User/settings.json'), 'utf8')).toContain('"workbench.colorTheme": "Omarchy Test Night"');
    expect(readFileSync(join(home, 'installed'), 'utf8')).toContain('ondara-imported-theme.vsix');
    setImportedThemes([]);
    expect(paletteById('omarchy-test-night')).toBeNull();
});

it('rejects a palette whose id is not an imported theme', () => {
    const home = mkdtempSync(join(root, 'bad-'));
    expect(() => execFileSync(python, [join(bundle, 'apply.py'), '--palette'], {
        input: JSON.stringify({...paletteById('neon')!, id: '../../etc'}),
        stdio: ['pipe', 'ignore', 'ignore'],
        env: {HOME: home, PATH: bin, XDG_CONFIG_HOME: join(home, 'config'), XDG_STATE_HOME: join(home, 'state')},
    })).toThrow();
});

it('takes VS Code\'s theme setting out of settings.json, keeping the rest', () => {
    const script = `import sys; sys.path.insert(0, sys.argv[1]); import apply
for text in sys.argv[2:]:
    print(repr(apply.code_settings_without_theme(text)))`;
    const out = execFileSync(python, ['-c', script, bundle,
        '{\n    "workbench.colorTheme": "Ondara X",\n    "editor.fontSize": 12\n}\n',
        '{\n    "editor.fontSize": 12,\n    "workbench.colorTheme": "Ondara X"\n}\n',
        '{"workbench.colorTheme": "Ondara X"}',
        '{\n  // mine\n  "[python]": {"workbench.colorTheme": "Other"}\n}\n',
    ], {encoding: 'utf8'}).trim().split('\n');
    expect(out).toEqual([
        repr('{\n    "editor.fontSize": 12\n}\n'),
        repr('{\n    "editor.fontSize": 12\n}\n'),
        repr('{}'),
        repr('{\n  // mine\n  "[python]": {"workbench.colorTheme": "Other"}\n}\n'),
    ]);
});

/** Python's repr of a string with only quotes and newlines in it. */
function repr(text: string): string {
    return `'${text.replaceAll('\n', '\\n')}'`;
}

it('records what Ondara changed, and uninstall.sh puts back what the user has not changed since', () => {
    const home = mkdtempSync(join(root, 'originals-'));
    const conf = join(home, 'config');
    const state = join(home, 'state');
    const tools = join(home, 'bin');
    mkdirSync(tools);
    // A sandbox PATH: the themed apps are fakes, and no real gsettings, dconf or package manager is reachable.
    for (const tool of ['dirname', 'rmdir', 'rm', 'id'])
        execFileSync('sh', ['-c', `ln -s "$(command -v ${tool})" "${join(tools, tool)}"`]);
    execFileSync('ln', ['-s', python, join(tools, 'python3')]);
    for (const app of ['btop', 'htop'])
        writeFileSync(join(tools, app), '#!/bin/sh\nexit 0\n', {mode: 0o700});
    writeFileSync(join(tools, 'code'), `#!/bin/sh
case "$1" in
    --list-extensions) test ! -e "$HOME/installed" || echo ondara.ondara-themes@1.0.0 ;;
    --install-extension) test -s "$2" && echo "$2" > "$HOME/installed" ;;
    --uninstall-extension) rm -f "$HOME/installed" ;;
esac
`, {mode: 0o700});
    writeFileSync(join(tools, 'dconf'), `#!${python}
import os, sys
verb, path = sys.argv[1:3]
stored = os.path.join(os.environ['HOME'], 'dconf', path.strip('/').replace('/', '.'))
if verb == 'write':
    os.makedirs(os.path.dirname(stored), exist_ok=True)
    open(stored, 'w').write(sys.argv[3])
elif verb == 'reset':
    os.path.exists(stored) and os.remove(stored)
elif verb == 'read' and os.path.exists(stored):
    print(open(stored).read())
`, {mode: 0o700});
    const env = {HOME: home, PATH: tools, XDG_CONFIG_HOME: conf, XDG_STATE_HOME: state,
        XDG_DATA_HOME: join(home, 'data'), XDG_RUNTIME_DIR: home, TMPDIR: home};
    const dconf = (path: string) => join(home, 'dconf', path.slice(1).replaceAll('/', '.'));

    mkdirSync(join(conf, 'btop'), {recursive: true});
    mkdirSync(join(conf, 'htop'), {recursive: true});
    mkdirSync(join(conf, 'Code/User'), {recursive: true});
    const btop = join(conf, 'btop/btop.conf');
    const htop = join(conf, 'htop/htoprc');
    const code = join(conf, 'Code/User/settings.json');
    writeFileSync(btop, 'color_theme = "Nord"\nupdate_ms = 900\n');
    writeFileSync(htop, 'color_scheme=6\n');
    writeFileSync(code, '{\n    "workbench.colorTheme": "Solarized Dark",\n    "editor.fontSize": 12\n}\n');
    execFileSync(python, [join(bundle, 'apply.py'), 'neon'], {stdio: 'inherit', env});
    execFileSync(python, [join(bundle, 'apply.py'), 'catppuccin-latte'], {stdio: 'inherit', env});
    expect(readFileSync(code, 'utf8')).toContain('"workbench.colorTheme": "Ondara Catppuccin Latte"');

    // The installer's dock setting, recorded through apply.py, and the extension's accent color.
    const position = '/org/gnome/shell/extensions/dash-to-dock/dock-position';
    execFileSync(join(tools, 'dconf'), ['write', position, "'LEFT'"], {env});
    execFileSync(python, [join(bundle, 'apply.py'), '--remember-dconf', position, "'BOTTOM'"], {stdio: 'inherit', env});
    const accent = '/org/gnome/desktop/interface/accent-color';
    const scheme = '/org/gnome/desktop/interface/color-scheme';
    execFileSync(join(tools, 'dconf'), ['write', accent, "'orange'"], {env});
    execFileSync(join(tools, 'dconf'), ['write', scheme, "'default'"], {env});
    writeFileSync(join(state, 'ondara/originals-shell.json'), JSON.stringify({dconf: {
        [accent]: {previous: "'purple'", written: "'orange'"},
        [scheme]: {previous: null, written: "'prefer-dark'"},
    }}));

    // The user picks their own htop colors afterwards: that stays.
    writeFileSync(htop, 'color_scheme=5\n');
    execFileSync('/bin/bash', ['uninstall.sh', '--keep-apps'], {stdio: ['ignore', 'ignore', 'inherit'], env});

    expect(readFileSync(btop, 'utf8')).toBe('color_theme = "Nord"\nupdate_ms = 900\n');
    expect(readFileSync(htop, 'utf8')).toBe('color_scheme=5\n');
    expect(readFileSync(code, 'utf8')).toBe('{\n    "workbench.colorTheme": "Solarized Dark",\n    "editor.fontSize": 12\n}\n');
    expect(readFileSync(dconf(position), 'utf8')).toBe("'BOTTOM'");
    expect(readFileSync(dconf(accent), 'utf8')).toBe("'purple'");
    expect(readFileSync(dconf(scheme), 'utf8')).toBe("'default'");
    expect(existsSync(join(state, 'ondara'))).toBe(false);
});
