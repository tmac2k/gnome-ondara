"""Apply one bundled Ondara palette to the user's installed Linux apps."""
import ast
import fcntl
import getpass
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import tempfile
from zipfile import ZipFile
import zlib

ROOT = Path(__file__).resolve().parent
CONFIG = Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config")
DATA = Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local/share")


def read(path):
    try:
        return path.read_text()
    except FileNotFoundError:
        return ""


def write(path, content):
    # Follow dotfile symlinks and replace complete files, keeping their permissions.
    path = path.resolve()
    if path.exists() and path.read_text() == content:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        try:
            tmp.write(content.encode())
            if path.exists():
                os.fchmod(tmp.fileno(), stat.S_IMODE(path.stat().st_mode))
            tmp.close()
            os.replace(tmp.name, path)
        finally:
            Path(tmp.name).unlink(missing_ok=True)


def set_line(path, key, value, separator=" = "):
    text = read(path)
    line = key + separator + value
    pattern = re.compile(r"^[ \t]*" + re.escape(key) + r"[ \t]*=.*$", re.M)
    write(path, pattern.sub(lambda _: line, text) if pattern.search(text)
          else text + ("" if not text or text.endswith("\n") else "\n") + line + "\n")


def output(args, env=None):
    return subprocess.check_output(args, text=True, timeout=15, env=env).strip()


def reload_signal(app, minimum):
    # Older releases have no SIGUSR2 handler.
    if not shutil.which("pgrep") or not shutil.which("pkill"):
        return
    match = ["-u", str(os.getuid()), "-x", app]
    if subprocess.run(["pgrep", *match], stdout=subprocess.DEVNULL).returncode:
        return
    version = re.sub(r"\x1b\[[0-9;]*m", "", output([app, "--version"]))
    numbers = re.search(r"\b(\d+)\.(\d+)\.", version)
    if numbers and tuple(map(int, numbers.groups())) >= minimum:
        subprocess.run(["pkill", "-USR2", *match])


def btop_transparent():
    # Without the theme background btop shows the terminal's (translucent) background.
    set_line(CONFIG / "btop/btop.conf", "theme_background", "False")


def btop(theme):
    directory = CONFIG / "btop"
    write(directory / "themes/ondara.theme", (theme / "btop.theme").read_text())
    set_line(directory / "btop.conf", "color_theme", '"ondara"')
    btop_transparent()
    reload_signal("btop", (1, 3))


# Ondara's Ghostty opacity (Kadomo's), and earlier Ondara defaults it replaces.
GHOSTTY_OPACITY = "0.75"
OLD_GHOSTTY_OPACITIES = {"0.985", "0.85"}


def ghostty_config():
    directory = CONFIG / "ghostty"
    config = directory / "config.ghostty"
    return config if config.exists() else directory / "config"


def ghostty_opacity():
    # Set Ondara's transparency when the config has none or an earlier Ondara default;
    # keep any other value the user set.
    config = ghostty_config()
    values = re.findall(r"^[ \t]*background-opacity[ \t]*=[ \t]*(\S*)", read(config), re.M)
    if not values or set(values) <= OLD_GHOSTTY_OPACITIES:
        set_line(config, "background-opacity", GHOSTTY_OPACITY)


def ghostty(theme):
    directory = CONFIG / "ghostty"
    write(directory / "themes/Ondara", (theme / "ghostty.conf").read_text())
    ghostty_opacity()
    config = ghostty_config()
    # Includes are read after the parent config. Put our colors after earlier includes.
    line = 'config-file = "themes/Ondara"'
    text = read(config)
    if line not in text.splitlines():
        write(config, text + ("" if not text or text.endswith("\n") else "\n") + line + "\n")
    reload_signal("ghostty", (1, 2))


STARSHIP_BLOCK = '''# >>> ondara (Starship prompt colors follow the Ondara theme; delete this block to stop)
if command -v starship >/dev/null 2>&1 && [ -f "${XDG_CONFIG_HOME:-$HOME/.config}/ondara/starship.toml" ]; then
  export STARSHIP_CONFIG="${XDG_CONFIG_HOME:-$HOME/.config}/ondara/starship.toml"
  [ -n "${STARSHIP_SHELL:-}" ] || eval "$(starship init bash)"
fi
# <<< ondara
'''


def starship_hook():
    # Appended last so it wins over an earlier STARSHIP_CONFIG (such as Obuntu's).
    # Starship rereads its config at every prompt, so new colors need no reload.
    bashrc = Path.home() / ".bashrc"
    text = read(bashrc)
    if bashrc.exists() and "# >>> ondara" not in text:
        write(bashrc, text + ("" if not text or text.endswith("\n") else "\n") + "\n" + STARSHIP_BLOCK)


def starship(theme):
    write(CONFIG / "ondara/starship.toml", (theme / "starship.toml").read_text())
    starship_hook()


def htop(theme):
    config = Path(os.environ.get("HTOPRC") or CONFIG / "htop/htoprc")
    if not config.exists() and (Path.home() / ".htoprc").exists() and "HTOPRC" not in os.environ:
        config = Path.home() / ".htoprc"
    # htop's default and light-terminal schemes use the terminal's ANSI slots.
    set_line(config, "color_scheme", "3" if (theme / "mode").read_text() == "light" else "0", "=")


def ptyxis(theme):
    name = (theme / "label").read_text()
    write(DATA / "org.gnome.Ptyxis/palettes" / (name + ".palette"), (theme / "ptyxis.palette").read_text())
    uuid = ast.literal_eval(output(["gsettings", "get", "org.gnome.Ptyxis", "default-profile-uuid"]))
    if uuid:
        profile = f"org.gnome.Ptyxis.Profile:/org/gnome/Ptyxis/Profiles/{uuid}/"
        subprocess.run(["gsettings", "set", profile, "palette", name], check=True)


def gnome_terminal_profile():
    uuid = ast.literal_eval(output(["gsettings", "get", "org.gnome.Terminal.ProfilesList", "default"]))
    return f"/org/gnome/terminal/legacy/profiles:/:{uuid}/"


def ghostty_settings():
    # Ghostty's effective font and opacity: its built-in JetBrains Mono at 12pt, and
    # Ondara's transparency, unless its config sets them. +show-config lists only changes.
    settings = {}
    if shutil.which("ghostty"):
        for line in output(["ghostty", "+show-config"]).splitlines():
            key, _, value = (part.strip() for part in line.partition("="))
            # A repeated font-family lists fallbacks; the first is the primary font.
            if value and key not in settings:
                settings[key] = value.strip('"')
    family = settings.get("font-family") or "JetBrains Mono"
    if shutil.which("fc-list") and not output(["fc-list", family, "family"]):
        family = "Monospace"
    return family, settings.get("font-size", "12"), float(settings.get("background-opacity", GHOSTTY_OPACITY))


def gnome_terminal_defaults():
    # Match Ghostty's font and transparency. Leave a key alone once the user changes it:
    # set it only while it is unset or still holds the value Ondara wrote last time.
    family, size, opacity = ghostty_settings()
    wanted = {"use-system-font": "false", "font": repr(f"{family} {size}"),
              "use-transparent-background": "true" if opacity < 1 else "false",
              "background-transparency-percent": str(round((1 - opacity) * 100))}
    profile = gnome_terminal_profile()
    record = Path(os.environ.get("XDG_STATE_HOME") or Path.home() / ".local/state") / "ondara/gnome-terminal.json"
    try:
        written = json.loads(read(record) or "{}")
    except ValueError:
        written = {}
    for key, value in wanted.items():
        current = output(["dconf", "read", profile + key])
        if not current or current == written.get(key):
            subprocess.run(["dconf", "write", profile + key, value], check=True)
            written[key] = value
    write(record, json.dumps(written, indent=2) + "\n")


SYSTEM_FONT = "JetBrainsMono Nerd Font"
# Like Omarchy, the Nerd Font is the monospace font only; the interface and documents keep
# GNOME's sans font. (The top bar gets the Nerd Font from stylesheet.css, like Omarchy's bar.)
SYSTEM_FONT_KEYS = (("org.gnome.desktop.interface", "monospace-font-name"),)


def system_font_defaults():
    # Make the Nerd Font GNOME's monospace font at the size it already has. Leave the key
    # alone once the user changes it: set it only while it is unset, holds the schema's
    # default (something may have stored the default explicitly, e.g. 'Monospace 11'), or
    # still holds the value Ondara wrote last time.
    if not output(["fc-list", SYSTEM_FONT, "family"]):
        return
    record = Path(os.environ.get("XDG_STATE_HOME") or Path.home() / ".local/state") / "ondara/system-font.json"
    try:
        written = json.loads(read(record) or "{}")
    except ValueError:
        written = {}
    for schema, key in SYSTEM_FONT_KEYS:
        path = "/" + schema.replace(".", "/") + "/" + key
        current = output(["dconf", "read", path])
        if current and current != written.get(path):
            # The memory backend ignores the user's dconf database, so this is the default.
            pristine = output(["gsettings", "get", schema, key],
                              env={**os.environ, "GSETTINGS_BACKEND": "memory"})
            if current != pristine:
                continue
        # The size and weight of the font in use: 'Cantarell Bold 11' becomes '<Nerd Font> Bold 11'.
        default = ast.literal_eval(output(["gsettings", "get", schema, key]))
        size = re.search(r"\d+(\.\d+)?$", default)
        bold = " Bold" if re.search(r"\bBold\b", default) else ""
        value = repr(f"{SYSTEM_FONT}{bold} {size[0] if size else '11'}")
        subprocess.run(["dconf", "write", path, value], check=True)
        written[path] = value
    # Older versions also set the interface, document and titlebar fonts. Reset each one
    # that still holds what Ondara wrote; one the user has changed since is theirs.
    managed = {"/" + schema.replace(".", "/") + "/" + key for schema, key in SYSTEM_FONT_KEYS}
    for path in [path for path in written if path not in managed]:
        if output(["dconf", "read", path]) == written.pop(path):
            subprocess.run(["dconf", "reset", path], check=True)
    write(record, json.dumps(written, indent=2) + "\n")


GHOSTTY_DESKTOP_IDS = ("com.mitchellh.ghostty.desktop", "ghostty_ghostty.desktop")  # package, snap
TERMINAL_SETTING = "/org/gnome/desktop/default-applications/terminal/"


def desktop_id(names):
    roots = [DATA, *map(Path, (os.environ.get("XDG_DATA_DIRS") or "/usr/local/share:/usr/share").split(":")),
             Path("/var/lib/snapd/desktop")]
    for name in names:
        if any((root / "applications" / name).is_file() for root in roots):
            return name
    return None


def default_terminal():
    # Make Ghostty the default terminal: first in xdg-terminals.list, which xdg-terminal-exec
    # and GLib read, and GNOME's default-applications terminal setting. Each is changed once,
    # with what it held before recorded for uninstall.sh; after that the user's own choice stays.
    record = Path(os.environ.get("XDG_STATE_HOME") or Path.home() / ".local/state") / "ondara/default-terminal.json"
    try:
        done = json.loads(read(record) or "{}")
    except ValueError:
        done = {}

    def claim(target, previous, value, apply):
        if previous == value or target in done:
            return
        apply()
        done[target] = {"previous": previous, "written": value}

    desktop = desktop_id(GHOSTTY_DESKTOP_IDS)
    if desktop:
        # A desktop's own list (gnome-xdg-terminals.list) outranks the plain one.
        desktops = [d.lower() for d in os.environ.get("XDG_CURRENT_DESKTOP", "").split(":") if d]
        lists = [CONFIG / "xdg-terminals.list"]
        lists += [path for path in (CONFIG / f"{d}-xdg-terminals.list" for d in desktops) if path.is_file()]
        for path in lists:
            previous = path.read_text() if path.is_file() else None
            lines = (previous or "").splitlines()
            entries = [line.strip() for line in lines if line.strip() and not line.lstrip().startswith("#")]
            if entries[:1] == [desktop]:
                continue
            value = "\n".join([desktop, *(line for line in lines if line.strip() != desktop)]) + "\n"
            claim(str(path), previous, value, lambda: write(path, value))

    if shutil.which("gsettings") and shutil.which("dconf"):
        schema = TERMINAL_SETTING.strip("/").replace("/", ".")
        if subprocess.run(["gsettings", "list-keys", schema], capture_output=True).returncode == 0:
            for key, value in (("exec", "'ghostty'"), ("exec-arg", "'-e'")):
                claim(TERMINAL_SETTING + key, output(["dconf", "read", TERMINAL_SETTING + key]) or None, value,
                      lambda: subprocess.run(["dconf", "write", TERMINAL_SETTING + key, value], check=True))
    if done:
        write(record, json.dumps(done, indent=2) + "\n")


CHROMIUM_DESKTOP_IDS = ("chromium.desktop", "chromium-browser.desktop", "chromium_chromium.desktop")  # packages, snap
BROWSER_TYPES = ("x-scheme-handler/http", "x-scheme-handler/https", "text/html", "application/xhtml+xml")


def mime_default(lines, mime):
    # Where [Default Applications] starts in a mimeapps.list, and where it sets mime's app.
    header, section = None, ""
    for index, line in enumerate(lines):
        line = line.strip()
        if line.startswith("["):
            section = line
            if section == "[Default Applications]" and header is None:
                header = index
        elif section == "[Default Applications]" and "=" in line and line.split("=", 1)[0].strip() == mime:
            return header, index
    return header, None


def default_browser():
    # Make Chromium the default browser, in mimeapps.list as GNOME Settings does, and put it
    # first in the dock. Each is changed once, with what it held before recorded for
    # uninstall.sh; after that the user's own choice stays.
    desktop = desktop_id(CHROMIUM_DESKTOP_IDS)
    if not desktop:
        return
    record = Path(os.environ.get("XDG_STATE_HOME") or Path.home() / ".local/state") / "ondara/default-browser.json"
    try:
        done = json.loads(read(record) or "{}")
    except ValueError:
        done = {}

    # A desktop's own list (gnome-mimeapps.list) outranks the plain one.
    desktops = [d.lower() for d in os.environ.get("XDG_CURRENT_DESKTOP", "").split(":") if d]
    lists = [CONFIG / "mimeapps.list"]
    lists += [path for path in (CONFIG / f"{d}-mimeapps.list" for d in desktops) if path.is_file()]
    for path in lists:
        changed = done.setdefault("mime", {}).setdefault(str(path), {})
        lines = read(path).splitlines()
        before = list(lines)
        for mime in BROWSER_TYPES:
            header, at = mime_default(lines, mime)
            previous = lines[at].split("=", 1)[1].strip() if at is not None else None
            if mime in changed or (previous or "").split(";")[0].strip() == desktop:
                continue
            if at is not None:
                lines[at] = f"{mime}={desktop}"
            elif header is not None:
                lines.insert(header + 1, f"{mime}={desktop}")
            else:
                lines += ["[Default Applications]", f"{mime}={desktop}"]
            changed[mime] = {"previous": previous, "written": desktop}
        if lines != before:
            write(path, "\n".join(lines) + "\n")

    if shutil.which("gsettings") and "dock" not in done:
        shown = subprocess.run(["gsettings", "get", "org.gnome.shell", "favorite-apps"], capture_output=True, text=True)
        try:
            favorites = ast.literal_eval(re.sub(r"^@as ", "", shown.stdout.strip()))
        except (ValueError, SyntaxError):
            favorites = None
        if shown.returncode == 0 and isinstance(favorites, list) and desktop not in favorites:
            subprocess.run(["gsettings", "set", "org.gnome.shell", "favorite-apps", str([desktop, *favorites])], check=True)
            done["dock"] = desktop
    write(record, json.dumps(done, indent=2) + "\n")


def gnome_terminal(theme):
    gnome_terminal_defaults()
    profile = "org.gnome.Terminal.Legacy.Profile:" + gnome_terminal_profile()
    colors = dict(line.split("=", 1) for line in (theme / "ptyxis.palette").read_text().splitlines() if "=" in line)
    settings = {"palette": repr([colors[f"Color{i}"] for i in range(16)]), "foreground-color": colors["Foreground"],
                "background-color": colors["Background"], "use-theme-colors": "false"}
    for key, value in settings.items():
        subprocess.run(["gsettings", "set", profile, key, value], check=True)


def editor(theme, nvim):
    if nvim:
        directory = CONFIG / (os.environ.get("NVIM_APPNAME") or "nvim")
        source, target = "neovim-colors.lua", "ondara.lua"
    else:
        directory = Path.home() / ".vim"
        source, target = "vim-colors.vim", "ondara.vim"
    write(directory / "colors" / target, (theme / source).read_text())
    write(directory / "after/plugin/ondara-theme.vim",
          "if exists('+termguicolors')\n  set termguicolors\nendif\ncolorscheme ondara\n")
    if nvim:
        sockets = []
        if os.environ.get("XDG_RUNTIME_DIR"):
            sockets.extend(Path(os.environ["XDG_RUNTIME_DIR"]).glob("nvim.*"))
        sockets.extend((Path(tempfile.gettempdir()) / ("nvim." + getpass.getuser())).glob("*/nvim.*"))
        for sock in sockets:
            if sock.is_socket() and sock.stat().st_uid == os.getuid():
                subprocess.run(["nvim", "--server", str(sock), "--remote-expr", "execute('colorscheme ondara')"],
                               stdout=subprocess.DEVNULL, timeout=3)


# Tokenize JSONC so editing the top-level setting preserves comments, trailing
# commas, nested language overrides and formatting in the rest of settings.json.
TOKENS = re.compile(r'"(?:\\.|[^"\\])*"|//[^\r\n]*|/\*[\s\S]*?\*/|[^\s]', re.S)


def code_settings(text, label):
    tokens = [m for m in TOKENS.finditer(text.lstrip("\ufeff")) if not m[0].startswith(("//", "/*"))]
    bom = text.startswith("\ufeff")
    if not tokens:
        return text + ("\n" if text else "") + json.dumps({"workbench.colorTheme": label}, indent=4) + "\n"
    # Validate before writing. Strip comments and trailing commas only for parsing.
    source = text.lstrip("\ufeff")
    clean = TOKENS.sub(lambda m: " " if m[0].startswith(("//", "/*")) else m[0], source)
    clean = re.sub(r'("(?:\\.|[^"\\])*")|,\s*(?=[}\]])', lambda m: m[1] or "", clean)
    if not isinstance(json.loads(clean), dict):
        raise ValueError("VS Code settings must be a JSON object")
    depth = 0
    edits = []
    for i, token in enumerate(tokens):
        if token[0] in ("{", "["):
            depth += 1
        elif token[0] in ("}", "]"):
            depth -= 1
        elif depth == 1 and token[0].startswith('"') and tokens[i + 1][0] == ":" and json.loads(token[0]) == "workbench.colorTheme":
            value = tokens[i + 2]
            if not value[0].startswith('"'):
                raise ValueError("workbench.colorTheme must be a string")
            edits.append((value.start() + bom, value.end() + bom))
    if edits:
        for start, end in reversed(edits):
            text = text[:start] + json.dumps(label) + text[end:]
        return text
    start = tokens[0].end() + bom
    prop = '\n    "workbench.colorTheme": ' + json.dumps(label)
    return text[:start] + prop + ("," if len(tokens) > 2 else "\n") + text[start:]


def vscode(theme):
    settings = CONFIG / "Code/User/settings.json"
    label = (theme / "label").read_text()
    # An imported theme brings its own one-theme extension; the bundled ones share one.
    package = theme / "ondara-imported-theme.vsix"
    if not package.exists():
        package = ROOT / "ondara-themes.vsix"
    with ZipFile(package) as archive:
        manifest = json.loads(archive.read("extension/package.json"))
    if f"ondara.{manifest['name']}@{manifest['version']}" not in output(["code", "--list-extensions", "--show-versions"]).splitlines():
        subprocess.run(["code", "--install-extension", str(package)], check=True, timeout=60)
    # The CLI can take a few seconds. Keep any settings edits made in the meantime.
    write(settings, code_settings(read(settings), label))


def render_imported(palette):
    """An imported (Omarchy) theme's app files, rendered from the palette the extension sends."""
    sys.path.insert(0, str(ROOT))
    from render import render_theme, write_vsix
    if not re.match(r"^omarchy-[a-z0-9][a-z0-9-]{0,80}$", palette.get("id", "")):
        sys.exit("Unknown Ondara theme")
    state = Path(os.environ.get("XDG_STATE_HOME") or Path.home() / ".local/state") / "ondara"
    folder = state / "imported-app-theme" / palette["id"]
    shutil.rmtree(folder, ignore_errors=True)
    label = palette["name"] if palette["name"].startswith("Omarchy") else "Omarchy " + palette["name"]
    theme = render_theme(palette, folder, label)
    # The version follows the colors, so Code reinstalls only when they change.
    version = f"1.0.{zlib.crc32(json.dumps([label, theme], sort_keys=True).encode())}"
    write_vsix(folder / "ondara-imported-theme.vsix", "ondara-imported-theme", "Ondara Imported Theme", version,
               [(palette["id"], label, palette["mode"], theme)])
    return folder


def ghostty_defaults():
    # The Nerd Font at 12pt with a blurred, translucent background, unless the config says otherwise.
    config = ghostty_config()
    text = read(config)
    for key, value in (("font-family", '"JetBrainsMono Nerd Font"'), ("font-size", "12"), ("background-blur", "20")):
        if key == "font-family" and shutil.which("fc-list") and not output(["fc-list", "JetBrainsMono Nerd Font", "family"]):
            continue
        if not re.search(r"^[ \t]*" + re.escape(key) + r"[ \t]*=", text, re.M):
            set_line(config, key, value)
            text = read(config)
    ghostty_opacity()


def main():
    # The installer runs `apply.py --defaults` to set up app defaults before any theme is picked.
    if sys.argv[1:] == ["--defaults"]:
        if shutil.which("ghostty"):
            ghostty_defaults()
            default_terminal()
        default_browser()
        if shutil.which("btop"):
            btop_transparent()
        if shutil.which("starship"):
            starship_hook()
        if shutil.which("gnome-terminal"):
            gnome_terminal_defaults()
        if all(shutil.which(tool) for tool in ("gsettings", "dconf", "fc-list")):
            system_font_defaults()
        return
    palette = json.load(sys.stdin) if sys.argv[1:] == ["--palette"] else None
    if palette is None:
        theme = ROOT / sys.argv[1]
        if theme.parent != ROOT or not (theme / "label").is_file():
            sys.exit("Unknown Ondara theme")
    apps = {"ghostty": ghostty, "ptyxis": ptyxis, "gnome-terminal": gnome_terminal, "htop": htop,
            "btop": btop, "starship": starship, "vim": lambda t: editor(t, False), "nvim": lambda t: editor(t, True), "code": vscode}
    # A previous helper can still be finishing when GNOME reloads Ondara.
    state = Path(os.environ.get("XDG_STATE_HOME") or Path.home() / ".local/state") / "ondara"
    state.mkdir(parents=True, exist_ok=True)
    with (state / "app-theme.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if palette is not None:
            theme = render_imported(palette)
        apply_installed(apps, theme)


def apply_installed(apps, theme):
    errors = []
    for app, apply in apps.items():
        if shutil.which(app):
            try:
                apply(theme)
            except (OSError, ValueError, subprocess.SubprocessError) as error:
                errors.append(f"{app}: {error}")
    if errors:
        sys.exit("\n".join(errors))


if __name__ == "__main__":
    main()
