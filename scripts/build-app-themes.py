"""Render the KAdomo app templates (from Obuntu's Linux port) with Ondara's menu palettes."""
import json
from pathlib import Path
import re
import shutil
import sys
from zipfile import ZIP_DEFLATED, ZipFile

source = Path(__file__).resolve().parents[1] / "app-themes"
dest = Path(sys.argv[1])
dest.mkdir()
shutil.copy(source / "apply.py", dest)
templates = {p.stem: p.read_text() for p in (source / "templates").glob("*.tpl")}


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
    # black (light bg) or white (dark bg) until it does (Obuntu's render.awk).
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


# Package all palettes together so Code only installs the extension once.
version = "1.0.0"
manifest = {
    "name": "ondara-themes", "displayName": "Ondara Themes", "publisher": "ondara",
    "version": version, "engines": {"vscode": "^1.70.0"}, "categories": ["Themes"],
    "contributes": {"themes": []},
}
with ZipFile(dest / "ondara-themes.vsix", "w", ZIP_DEFLATED) as archive:
    for p in json.load(sys.stdin):
        colors = dict(p["colors"], theme_name=p["name"], theme_type=p["mode"], mode=p["mode"])
        folder = dest / p["id"]
        folder.mkdir()
        label = "Ondara " + p["name"]
        (folder / "label").write_text(label)
        (folder / "mode").write_text(p["mode"])
        for name, template in templates.items():
            rendered = re.sub(r"{{([^{}]+)}}", lambda m: fill(m[1], colors), template)
            if name == "vscode-theme.json":
                theme = json.loads(rendered)
                theme["name"] = label
                path = f"themes/{p['id']}.json"
                archive.writestr("extension/" + path, json.dumps(theme))
                manifest["contributes"]["themes"].append({
                    "label": label, "uiTheme": "vs" if p["mode"] == "light" else "vs-dark", "path": "./" + path,
                })
            else:
                (folder / name).write_text(rendered)
        palette = {"Name": label, "Foreground": colors["foreground"], "Background": colors["background"],
                   "Cursor": colors["cursor"], **{f"Color{i}": colors[f"color{i}"] for i in range(16)}}
        (folder / "ptyxis.palette").write_text("[Palette]\n" + "".join(f"{k}={v}\n" for k, v in palette.items()))

    archive.writestr("extension/package.json", json.dumps(manifest))
    archive.writestr("[Content_Types].xml", '''<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="json" ContentType="application/json"/>
<Default Extension="vsixmanifest" ContentType="text/xml"/></Types>''')
    archive.writestr("extension.vsixmanifest", f'''<PackageManifest Version="2.0.0"
 xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011">
<Metadata><Identity Language="en-US" Id="ondara-themes" Version="{version}" Publisher="ondara"/>
<DisplayName>Ondara Themes</DisplayName><Description>Ondara color palettes</Description>
<Properties><Property Id="Microsoft.VisualStudio.Code.Engine" Value="^1.70.0"/></Properties></Metadata>
<Installation><InstallationTarget Id="Microsoft.VisualStudio.Code"/></Installation>
<Dependencies/><Assets><Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json"
 Addressable="true"/></Assets></PackageManifest>''')
