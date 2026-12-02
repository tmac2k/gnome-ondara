import {execFileSync} from 'node:child_process';
import {closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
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
    for (const id of ['tmac2k', 'catppuccin-latte', 'catppuccin-latte']) {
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

it('gives Ghostty the Nerd Font at 12pt with blur, keeping what the config already sets', () => {
    const home = mkdtempSync(join(root, 'ghostty-'));
    const ghostty = join(home, 'config/ghostty/config');
    mkdirSync(join(home, 'config/ghostty'), {recursive: true});
    writeFileSync(ghostty, 'font-size = 14\n');
    for (let i = 0; i < 2; i++) {
        execFileSync(python, [join(bundle, 'apply.py'), '--defaults'], {
            stdio: 'inherit',
            env: {HOME: home, PATH: bin, XDG_CONFIG_HOME: join(home, 'config')},
        });
    }
    expect(readFileSync(ghostty, 'utf8')).toBe(
        'font-size = 14\nfont-family = "JetBrainsMono Nerd Font"\nbackground-blur = 20\nbackground-opacity = 0.75\n');
});

it('makes the Nerd Font the system font at each font\'s own size, keeping a font the user chose', () => {
    const home = mkdtempSync(join(root, 'system-font-'));
    const tools = join(home, 'bin');
    mkdirSync(tools);
    // dconf keeps each key in a file; gsettings falls back to the schema's default.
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
elif os.path.exists(stored(path)):
    print(open(stored(path)).read())
`, {mode: 0o700});
    writeFileSync(join(tools, 'gsettings'), `#!${python}
${store}
schema, key = sys.argv[2:4]
path = stored(schema.replace('.', '/') + '/' + key)
defaults = {'titlebar-font': "'Cantarell Bold 11'", 'monospace-font-name': "'Monospace 10'"}
print(open(path).read() if os.path.exists(path) else defaults.get(key, "'Cantarell 11'"))
`, {mode: 0o700});
    writeFileSync(join(tools, 'fc-list'), `#!${python}\nprint('JetBrainsMono Nerd Font')\n`, {mode: 0o700});
    const key = (name: string) => join(home, 'dconf', `org.gnome.desktop.${name}`);
    mkdirSync(join(home, 'dconf'));
    writeFileSync(key('interface.document-font-name'), "'Inter 12'");
    for (let i = 0; i < 2; i++) {
        execFileSync(python, [join(bundle, 'apply.py'), '--defaults'], {
            stdio: 'inherit',
            env: {HOME: home, PATH: tools, XDG_CONFIG_HOME: join(home, 'config'), XDG_STATE_HOME: join(home, 'state')},
        });
    }
    expect(readFileSync(key('interface.font-name'), 'utf8')).toBe("'JetBrainsMono Nerd Font 11'");
    expect(readFileSync(key('interface.monospace-font-name'), 'utf8')).toBe("'JetBrainsMono Nerd Font 10'");
    expect(readFileSync(key('wm.preferences.titlebar-font'), 'utf8')).toBe("'JetBrainsMono Nerd Font Bold 11'");
    expect(readFileSync(key('interface.document-font-name'), 'utf8')).toBe("'Inter 12'");
    expect(Object.keys(JSON.parse(readFileSync(join(home, 'state/ondara/system-font.json'), 'utf8')))).toEqual([
        '/org/gnome/desktop/interface/font-name',
        '/org/gnome/desktop/interface/monospace-font-name',
        '/org/gnome/desktop/wm/preferences/titlebar-font',
    ]);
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
        input: JSON.stringify({...paletteById('tmac2k')!, id: '../../etc'}),
        stdio: ['pipe', 'ignore', 'ignore'],
        env: {HOME: home, PATH: bin, XDG_CONFIG_HOME: join(home, 'config'), XDG_STATE_HOME: join(home, 'state')},
    })).toThrow();
});
