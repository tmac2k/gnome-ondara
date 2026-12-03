"""Render the app templates for one filled Ondara palette.

Shared by scripts/build-app-themes.py (the bundled themes, at build time) and
apply.py (themes imported from Omarchy, when they are picked).
"""
import json
from pathlib import Path
import re
from zipfile import ZIP_DEFLATED, ZipFile

HERE = Path(__file__).resolve().parent
# Installed, templates/ holds both sets (build-app-themes.py merges them). In a
# checkout, the shared ones are in the themes submodule (ondara-themes).
TEMPLATE_DIRS = (HERE.parent / "themes" / "templates", HERE / "templates")
STARSHIP_LAYOUT = "starship-layout.toml"

# The render variables ondara-themes' templates expect from each platform. On
# GNOME, editors and btop draw the theme's own background by default.
PLATFORM_VARS = {"transparent": "0"}


def mix(a, b, t):
    return "#" + "".join(f"{round(int(a[i:i + 2], 16) + (int(b[i:i + 2], 16) - int(a[i:i + 2], 16)) * t):02x}"
                         for i in (1, 3, 5))


def luminance(c):
    # WCAG relative luminance.
    lin = [v / 255 for v in (int(c[i:i + 2], 16) for i in (1, 3, 5))]
    lin = [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in lin]
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]


def contrast(a, b):
    la, lb = sorted((luminance(a), luminance(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


def readable(c, bg, ratio):
    # c itself when it reads well enough on bg; else c blended in 5% steps toward
    # black (light bg) or white (dark bg) until it does.
    if contrast(c, bg) >= ratio:
        return c
    toward = "#000000" if luminance(bg) > 0.18 else "#ffffff"
    for step in range(1, 21):
        out = mix(c, toward, step / 20)
        if contrast(out, bg) >= ratio:
            return out
    return toward


def fill(expression, colors):
    # {{ key }} or {{ readable key background ratio }}
    words = expression.split()
    if words[0] == "readable":
        return readable(colors[words[1]], colors[words[2]], float(words[3]))
    return colors[expression.strip()]


def templates():
    """name -> text: the shared templates, then GNOME's own (which win), and the
    Starship layout that the shared palette is added to."""
    tpls = {}
    for folder in TEMPLATE_DIRS:
        tpls.update({p.stem: p.read_text() for p in folder.glob("*.tpl")})
        if (folder / STARSHIP_LAYOUT).is_file():
            tpls[STARSHIP_LAYOUT] = (folder / STARSHIP_LAYOUT).read_text()
    return tpls


def fill_all(template, colors):
    return re.sub(r"{{([^{}]+)}}", lambda m: fill(m[1], colors), template)


def render_theme(palette, folder, label, tpls=None):
    """Write one palette's app files into folder. Returns its VS Code theme (a dict)."""
    tpls = tpls if tpls is not None else templates()
    colors = dict(palette["colors"], theme_name=palette["name"], theme_type=palette["mode"], mode=palette["mode"],
                  btop_main_bg=palette["colors"]["background"], **PLATFORM_VARS)
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "label").write_text(label)
    (folder / "mode").write_text(palette["mode"])
    vscode = None
    for name, template in tpls.items():
        if name == STARSHIP_LAYOUT:
            continue
        rendered = fill_all(template, colors)
        if name == "starship-palette.toml":
            # The prompt: GNOME's layout, then the theme's colors as its palette.
            roles = "".join(line + "\n" for line in rendered.splitlines() if re.match(r'^[a-z_]+ = "#[0-9a-f]{6}"$', line))
            layout = fill_all(tpls.get(STARSHIP_LAYOUT, ""), colors)
            (folder / "starship.toml").write_text(layout + "\n# Each color is nudged, if needed, until it reads on the theme's background.\n[palettes.ondara]\n" + roles)
        elif name == "vscode-theme.json":
            vscode = json.loads(rendered)
            vscode["name"] = label
        else:
            (folder / name).write_text(rendered)
    ptyxis = {"Name": label, "Foreground": colors["foreground"], "Background": colors["background"],
              "Cursor": colors["cursor"], **{f"Color{i}": colors[f"color{i}"] for i in range(16)}}
    (folder / "ptyxis.palette").write_text("[Palette]\n" + "".join(f"{k}={v}\n" for k, v in ptyxis.items()))
    return vscode


def write_vsix(path, ext_id, display, version, themes):
    """A VS Code extension holding themes: (id, label, mode, theme dict) tuples."""
    manifest = {
        "name": ext_id, "displayName": display, "publisher": "ondara",
        "version": version, "engines": {"vscode": "^1.70.0"}, "categories": ["Themes"],
        "contributes": {"themes": []},
    }
    with ZipFile(path, "w", ZIP_DEFLATED) as archive:
        for theme_id, label, mode, theme in themes:
            rel = f"themes/{theme_id}.json"
            archive.writestr("extension/" + rel, json.dumps(theme))
            manifest["contributes"]["themes"].append({
                "label": label, "uiTheme": "vs" if mode == "light" else "vs-dark", "path": "./" + rel,
            })
        archive.writestr("extension/package.json", json.dumps(manifest))
        archive.writestr("[Content_Types].xml", '''<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="json" ContentType="application/json"/>
<Default Extension="vsixmanifest" ContentType="text/xml"/></Types>''')
        archive.writestr("extension.vsixmanifest", f'''<PackageManifest Version="2.0.0"
 xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011">
<Metadata><Identity Language="en-US" Id="{ext_id}" Version="{version}" Publisher="ondara"/>
<DisplayName>{display}</DisplayName><Description>Ondara color palettes</Description>
<Properties><Property Id="Microsoft.VisualStudio.Code.Engine" Value="^1.70.0"/></Properties></Metadata>
<Installation><InstallationTarget Id="Microsoft.VisualStudio.Code"/></Installation>
<Dependencies/><Assets><Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json"
 Addressable="true"/></Assets></PackageManifest>''')
