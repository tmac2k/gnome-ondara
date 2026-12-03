"""Render the app templates with Ondara's menu palettes."""
import json
from pathlib import Path
import shutil
import sys

source = Path(__file__).resolve().parents[1] / "app-themes"
sys.path.insert(0, str(source))
from render import render_theme, templates, write_vsix  # noqa: E402

dest = Path(sys.argv[1])
dest.mkdir()
# apply.py renders imported (Omarchy) themes itself, so it needs the renderer too.
for name in ("apply.py", "render.py", "omarchy.py"):
    shutil.copy(source / name, dest)
# The shared templates from the themes submodule, then Ondara for GNOME's own.
shutil.copytree(source.parent / "themes" / "templates", dest / "templates")
shutil.copytree(source / "templates", dest / "templates", dirs_exist_ok=True)

# Package all palettes together so Code only installs the extension once.
tpls = templates()
themes = []
for p in json.load(sys.stdin):
    label = "Ondara " + p["name"]
    theme = render_theme(p, dest / p["id"], label, tpls)
    themes.append((p["id"], label, p["mode"], theme))
write_vsix(dest / "ondara-themes.vsix", "ondara-themes", "Ondara Themes", "1.0.0", themes)
