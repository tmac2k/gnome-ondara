import {execFileSync, spawnSync} from 'node:child_process';
import {existsSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterAll, expect, it} from 'vitest';

// The importer's offline parts: parsing, validation, storing and uninstalling.
const root = mkdtempSync(join(tmpdir(), 'ondara-omarchy-'));
afterAll(() => rmSync(root, {recursive: true, force: true}));

function py(code: string): unknown {
    const out = execFileSync('python3', ['-I', '-c', `import sys, json; sys.path.insert(0, "app-themes")\nimport omarchy as o\n${code}`], {
        env: {HOME: root, XDG_DATA_HOME: join(root, 'data'), XDG_CACHE_HOME: join(root, 'cache'), XDG_STATE_HOME: join(root, 'state')},
        encoding: 'utf8',
    });
    return JSON.parse(out);
}

it('reads colors.toml, keeping only colors and the mode', () => {
    expect(py(`print(json.dumps(o.clean_values(o.parse_colors_toml('mode = "dark"\\nbackground = "#1a1b26"\\nforeground = \\'#a9b1d6\\'\\nname = "x"\\nbad = "#zz"'), False)))`))
        .toEqual({mode: 'dark', background: '#1a1b26', foreground: '#a9b1d6'});
});

it('maps an older theme\'s alacritty.toml onto colors.toml keys, light.mode included', () => {
    const toml = "[colors.primary]\\nbackground = '#fdf6e3'\\nforeground = '0x657b83'\\n[colors.normal]\\nred = '#dc322f'\\n[colors.bright]\\nblack = '#002b36' # comment\\n[colors.selection]\\nbackground = '#eee8d5'";
    expect(py(`print(json.dumps(o.clean_values(o.parse_alacritty_toml("${toml}"), True)))`))
        .toEqual({background: '#fdf6e3', foreground: '#657b83', color1: '#dc322f', color8: '#002b36', selection: '#eee8d5', mode: 'light'});
});

it('refuses a theme with no colors, and checks images by their bytes', () => {
    expect(() => py('o.clean_values({"accent": "#ffffff"}, False)')).toThrow();
    expect(py('print(json.dumps([o.image_ok("a.png", b"\\x89PNG\\r\\n\\x1a\\nxx"), o.image_ok("a.png", b"<svg"), o.image_ok("a.svg", b"<svg")]))'))
        .toEqual([true, false, false]);
});

it('names community themes after the manual and marks clashes with official ones', () => {
    expect(py('print(json.dumps([o.display_name("retro-82"), o.slugify("Synthwave \'84"), o.slugify("All Hallow\'s Eve")]))'))
        .toEqual(['Retro 82', 'synthwave-84', 'all-hallow-s-eve']);
});

it('stores, lists and uninstalls imported themes and their wallpapers', () => {
    py(`o.store_theme("omarchy-a", "Omarchy A", "src", {"background": "#000000", "foreground": "#ffffff"}, [("0-x.png", b"png")])
o.store_theme("omarchy-b", "Omarchy B", "src", {"background": "#000000", "foreground": "#ffffff"}, [])
print(json.dumps(None))`);
    expect(existsSync(join(root, 'data/ondara/backgrounds/omarchy-a/0-x.png'))).toBe(true);
    expect(py('print(json.dumps([t["id"] for t in o.installed()]))')).toEqual(['omarchy-a', 'omarchy-b']);
    expect(py('print(json.dumps(o.uninstall(["omarchy-a", "../escape", "tmac2k"])))')).toEqual({removed: ['omarchy-a']});
    expect(existsSync(join(root, 'data/ondara/backgrounds/omarchy-a'))).toBe(false);
    expect(py('print(json.dumps(o.uninstall(["--all"])))')).toEqual({removed: ['omarchy-b']});
    expect(() => py('o.store_theme("../x", "X", "", {}, [])')).toThrow();
});

it('reports progress on stderr in the form the extension reads', () => {
    const r = spawnSync('python3', ['-I', '-c', 'import sys; sys.path.insert(0, "app-themes")\nimport omarchy as o\no.progress(1, 3, "Omarchy X", "Downloading…")'], {encoding: 'utf8'});
    expect(r.stdout).toBe('');
    const line = r.stderr.trim();
    expect(line.startsWith('ondara-progress ')).toBe(true);
    expect(JSON.parse(line.slice('ondara-progress '.length))).toEqual({index: 1, total: 3, name: 'Omarchy X', step: 'Downloading…'});
});
