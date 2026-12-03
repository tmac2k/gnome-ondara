#!/usr/bin/env bash
# Uninstall Ondara: turn the extension off and delete it, take Ondara's themes
# back out of the apps it themed, delete its wallpapers, fonts and data, and
# remove the software install.sh installed.
#
# install.sh lists every package, snap and file it installs in
# ~/.local/state/ondara/installed. Only what is listed there is removed, so
# software that was already on the computer stays, and so does a listed package
# that something else has come to depend on.
# On Debian and Ubuntu, apt's log also shows what versions of install.sh from
# before that record installed. Settings Ondara changed go back to what they
# were (recorded in originals.json and originals-shell.json there) unless you
# have changed them since.
#
# In a terminal it shows what it will do first, asks whether to remove the
# software too, and then runs each part as one step with its output in a log.
#
#   ./uninstall.sh              uninstall, asking before removing apps
#   ./uninstall.sh --yes        remove the apps without asking
#   ./uninstall.sh --keep-apps  leave the apps install.sh installed
#   ./uninstall.sh --purge      also delete wallpapers you added under ~/.local/share/ondara
#   ./uninstall.sh --dry-run    show what would be done and change nothing
set -euo pipefail
cd "$(dirname "$0")"

ASSUME_YES=false
KEEP_APPS=false
PURGE=false
DRY_RUN=false
for arg in "$@"; do
    case "$arg" in
        -y|--yes) ASSUME_YES=true ;;
        --keep-apps) KEEP_APPS=true ;;
        --purge) PURGE=true ;;
        -n|--dry-run) DRY_RUN=true ;;
        *) echo "Unknown option: $arg" >&2; exit 2 ;;
    esac
done

INTERACTIVE=false
if [ -t 0 ] && [ -t 1 ] && ! $DRY_RUN && ! $ASSUME_YES; then INTERACTIVE=true; fi

UUID=ondara@tmac2k.github.io
if [ -f metadata.json ]; then
    UUID=$(python3 -c 'import json; print(json.load(open("metadata.json"))["uuid"])')
fi
STATE_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/ondara"
MANIFEST="$STATE_DIR/installed"

if $DRY_RUN; then
    echo "Dry run: this is what uninstalling would do. Nothing is changed."
fi

no_originals=true
if [ -f "$STATE_DIR/originals.json" ] || [ -f "$STATE_DIR/originals-shell.json" ]; then no_originals=false; fi

# ---- The extension, app themes, wallpapers, font and data ----

remove_ondara() {
ONDARA_DRY_RUN=$DRY_RUN ONDARA_PURGE=$PURGE python3 - "$UUID" "$PWD" "$MANIFEST" <<'PY'
import ast, hashlib, json, os, re, shutil, stat, subprocess, sys, tempfile, time
from pathlib import Path
from urllib.parse import unquote, urlparse

uuid, repo, manifest = sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3])
DRY = os.environ.get("ONDARA_DRY_RUN") == "true"
PURGE = os.environ.get("ONDARA_PURGE") == "true"
HOME = Path.home()


def xdg(variable, default):
    return Path(os.environ.get(variable) or HOME / default)


CONFIG, DATA = xdg("XDG_CONFIG_HOME", ".config"), xdg("XDG_DATA_HOME", ".local/share")
STATE, CACHE = xdg("XDG_STATE_HOME", ".local/state") / "ondara", xdg("XDG_CACHE_HOME", ".cache") / "ondara"
EXT = DATA / "gnome-shell/extensions" / uuid
SHARE = DATA / "ondara"
FONT = DATA / "fonts/ondara-jetbrainsmono-nerd"
UBUNTU_FONT = DATA / "fonts/ondara-ubuntu-sans"
SCHEMA, DCONF = "org.gnome.shell.extensions.ondara", "/org/gnome/shell/extensions/ondara/"
SHELL, WM = "org.gnome.shell", "org.gnome.desktop.wm.keybindings"

heading = None


def section(title):
    global heading
    heading = title


def step(text, action=None):
    """Say what is being done, and do it unless this is a dry run."""
    global heading
    if heading:
        print("\n" + heading)
        heading = None
    print("  " + text)
    if action and not DRY:
        try:
            action()
        except (OSError, subprocess.SubprocessError) as error:
            print(f"  Warning: that failed: {error}", file=sys.stderr)


def short(path):
    text = str(path)
    return "~" + text[len(str(HOME)):] if text.startswith(str(HOME) + "/") else text


def call(*args, timeout=30):
    subprocess.run(args, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=timeout)


def out(*args, timeout=30):
    """A command's output, or None when it is missing or fails."""
    if not shutil.which(args[0]):
        return None
    try:
        result = subprocess.run(args, text=True, capture_output=True, timeout=timeout)
    except (OSError, subprocess.SubprocessError):
        return None
    return result.stdout.strip() if result.returncode == 0 else None


def value(raw):
    """A GVariant printed by gsettings or dconf, as a Python value."""
    if raw is None:
        return None
    raw = re.sub(r"^@\S+ ", "", raw)
    if raw in ("true", "false"):
        return raw == "true"
    try:
        return ast.literal_eval(raw)
    except (ValueError, SyntaxError):
        return None


def read(path):
    try:
        return path.read_text()
    except (OSError, UnicodeDecodeError):
        return ""


def write(path, content):
    # Follow dotfile symlinks and replace the complete file, keeping its permissions.
    path = path.resolve()
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        try:
            tmp.write(content.encode())
            os.fchmod(tmp.fileno(), stat.S_IMODE(path.stat().st_mode))
            tmp.close()
            os.replace(tmp.name, path)
        finally:
            Path(tmp.name).unlink(missing_ok=True)


def remove(path):
    if not path.is_symlink() and not path.exists():
        return False
    step(f"Remove {short(path)}",
         lambda: shutil.rmtree(path) if path.is_dir() and not path.is_symlink() else path.unlink())
    return True


def remove_if_empty(*directories):
    if not DRY:
        for directory in directories:
            try:
                directory.rmdir()
            except OSError:
                pass


def enabled_extensions():
    items = value(out("gsettings", "get", SHELL, "enabled-extensions"))
    return items if isinstance(items, list) else []


def set_enabled(items):
    call("gsettings", "set", SHELL, "enabled-extensions", json.dumps(items))


# The names and terminal colors of every theme Ondara could have applied.
themes = []
for root in (EXT / "app-themes", repo / "build/app-themes", STATE / "imported-app-theme"):
    for folder in (root.iterdir() if root.is_dir() else ()):
        if (folder / "label").is_file():
            colors = dict(line.split("=", 1) for line in read(folder / "ptyxis.palette").splitlines() if "=" in line)
            themes.append((read(folder / "label"), [colors.get(f"Color{i}", "").lower() for i in range(16)]))
labels = {label for label, _ in themes}

# What Ondara changed, with what each setting held before: apply.py and install.sh
# write originals.json, the extension originals-shell.json.
originals = {}
for name in ("originals.json", "originals-shell.json"):
    try:
        loaded = json.loads(read(STATE / name) or "{}")
    except ValueError:
        continue
    for part, entries in loaded.items():
        if isinstance(entries, dict):
            originals.setdefault(part, {}).update(entries)
remembered_dconf = originals.get("dconf", {})
remembered_lines = originals.get("lines", {})

# apply.py knows how to edit VS Code's settings.json without disturbing the rest.
apply = None
for folder in (repo / "app-themes", EXT / "app-themes"):
    if (folder / "apply.py").is_file():
        sys.path.insert(0, str(folder))
        try:
            import apply
        except Exception:
            apply = None
        break

# ---------------------------------------------------------------- extension

section("Extension")
schemas = next((d for d in (EXT / "schemas", repo / "build/schemas") if (d / "gschemas.compiled").is_file()), None)


def backups():
    """What Ondara changed in GNOME's own settings and hasn't put back."""
    found = {}
    for key in ("keybinding-backup", "added-workspace-keys", "workspace-prefs-backup", "edge-tiling-backup"):
        if schemas:
            text = value(out("gsettings", "--schemadir", str(schemas), "get", SCHEMA, key))
        else:
            text = value(out("dconf", "read", DCONF + key))
        try:
            if text:
                found[key] = json.loads(text)
        except ValueError:
            pass
    return found


# A running Ondara puts GNOME's settings back itself when it is turned off.
running = uuid in (out("gnome-extensions", "list", "--enabled") or "").split()
if running:
    step("Turn Ondara off, which puts back the GNOME shortcuts and workspace settings it changed",
         lambda: call("gnome-extensions", "disable", uuid))
    if not DRY:
        time.sleep(0.5)
        deadline = time.monotonic() + 5
        while backups() and time.monotonic() < deadline:
            time.sleep(0.25)

MODIFIERS = {"ctrl": "control", "ctl": "control", "primary": "control", "mod1": "alt", "mod4": "super"}


def accel(text):
    # Two spellings of the same keys compare equal (src/core/accel.ts).
    mods = sorted({MODIFIERS.get(m.lower(), m.lower()) for m in re.findall(r"<([^>]+)>", text)})
    return "+".join([*mods, re.sub(r"<[^>]+>", "", text).strip().lower()])


def restore(left):
    # What the extension's own disable() does, for when it could not run.
    for schema, keys in (left.get("keybinding-backup") or {}).items():
        for key, accels in keys.items():
            try:
                call("gsettings", "set", schema, key, json.dumps(accels))
            except subprocess.SubprocessError:
                pass  # that schema's owner is no longer installed
    for key, added in (left.get("added-workspace-keys") or {}).items():
        current = value(out("gsettings", "get", WM, key))
        if isinstance(current, list):
            drop = {accel(a) for a in added}
            call("gsettings", "set", WM, key, json.dumps([a for a in current if accel(a) not in drop]))
    prefs = left.get("workspace-prefs-backup")
    if isinstance(prefs, dict):
        call("gsettings", "set", "org.gnome.desktop.wm.preferences", "num-workspaces", str(int(prefs["count"])))
        call("gsettings", "set", "org.gnome.mutter", "dynamic-workspaces", "true" if prefs["dynamic"] else "false")
    if "edge-tiling-backup" in left:
        call("gsettings", "set", "org.gnome.mutter", "edge-tiling", "true" if left["edge-tiling-backup"] else "false")


left = {} if DRY and running else backups()
if left:
    step("Put back the GNOME shortcuts and workspace settings Ondara changed", lambda: restore(left))

if uuid in enabled_extensions() and not (DRY and running):
    step("Take Ondara out of GNOME's enabled extensions",
         lambda: set_enabled([u for u in enabled_extensions() if u != uuid]))
if shutil.which("dconf"):
    if out("dconf", "list", DCONF):
        step("Reset Ondara's settings", lambda: call("dconf", "reset", "-f", DCONF))
elif schemas:
    step("Reset Ondara's settings",
         lambda: call("gsettings", "--schemadir", str(schemas), "reset-recursively", SCHEMA))
remove(EXT)
for stage in EXT.parent.glob(uuid + ".new.*"):
    remove(stage)

# Extensions install.sh turned off (ext) or on (enabled).
entries = [line.split("\t") for line in read(manifest).splitlines()]
roots = (DATA, Path("/usr/local/share"), Path("/usr/share"))
for kind, other in ((e[0], e[1]) for e in entries if len(e) == 2):
    present = any((root / "gnome-shell/extensions" / other).is_dir() for root in roots)
    if kind == "ext" and present and other not in enabled_extensions():
        step(f"Turn {other} back on, which installing Ondara turned off",
             lambda other=other: set_enabled([*enabled_extensions(), other]))
    elif kind == "enabled" and other in enabled_extensions():
        step(f"Turn {other} off, which installing Ondara turned on",
             lambda other=other: set_enabled([u for u in enabled_extensions() if u != other]))

# Dock settings older versions of install.sh turned off (dock), where they are still off.
DOCK = "/org/gnome/shell/extensions/dash-to-dock/"
for key in (e[1] for e in entries if len(e) == 2 and e[0] == "dock"):
    if shutil.which("dconf") and out("dconf", "read", DOCK + key) == "false":
        step(f"Reset the dock's {key}, which installing Ondara turned off",
             lambda key=key: call("dconf", "reset", DOCK + key))

# ---------------------------------------------------------------- app themes

section("App themes")

# Lines Ondara set in config files (btop, Ghostty, htop), back to what they were:
# the line before, or none. A line the user has changed since stays.
for file, keys in remembered_lines.items():
    conf = Path(file)
    lines = read(conf).splitlines(keepends=True)
    restored = []
    for key, change in keys.items():
        written, previous = change.get("written", ""), change.get("previous")
        at = [i for i, line in enumerate(lines) if line.strip() == written.strip()]
        if not at:
            continue
        restored.append(key)
        for i in reversed(at[1:]):
            del lines[i]
        if previous is None:
            del lines[at[0]]
        else:
            lines[at[0]] = previous + "\n"
    if restored:
        new = "".join(lines)
        step(f"Put back {', '.join(restored)} in {short(conf)}", lambda conf=conf, new=new: write(conf, new))


def remembered(file, key):
    return key in remembered_lines.get(str(file), {})


# GNOME settings Ondara changed (light or dark style, accent color, wallpaper, the
# dock, GNOME Terminal's and Ptyxis's colors, the opt-in Ubuntu Sans font), back
# to what they were. A setting the user has changed since stays.
if shutil.which("dconf"):
    for target, change in remembered_dconf.items():
        written, previous = change.get("written"), change.get("previous")
        if not written or out("dconf", "read", target) != written:
            continue
        if previous is None:
            step(f"Reset {target}", lambda target=target: call("dconf", "reset", target))
        else:
            step(f"Set {target} back to {previous}",
                 lambda target=target, previous=previous: call("dconf", "write", target, previous))
elif remembered_dconf:
    step("Warning: dconf isn't installed, so the GNOME settings Ondara changed can't be put back")

# VS Code's color theme, where it is still the one Ondara chose.
for file, change in (originals.get("vscode") or {}).items():
    conf, written, previous = Path(file), change.get("written"), change.get("previous")
    text = read(conf)
    if not apply or not written:
        continue
    try:
        if apply.code_theme(text.lstrip("\ufeff")) != written:
            continue
        new = apply.code_settings(text, previous) if previous else apply.code_settings_without_theme(text)
    except ValueError:
        continue
    step(f"Set VS Code's color theme back to {previous}" if previous else "Take Ondara's color theme out of VS Code's settings",
         lambda conf=conf, new=new: write(conf, new))

# btop. Older versions didn't record the theme it had: set it back to Default.
remove(CONFIG / "btop/themes/ondara.theme")
conf = CONFIG / "btop/btop.conf"
text = read(conf)
new = re.sub(r'^([ \t]*color_theme[ \t]*=[ \t]*)"ondara"[ \t]*$', r'\1"Default"', text, flags=re.M)
if new != text and not remembered(conf, "color_theme"):
    step(f"Set btop's theme back to Default in {short(conf)}", lambda: write(conf, new))

# Ghostty. Its font line goes only when Ondara's copy of the font is the only one.
remove(CONFIG / "ghostty/themes/Ondara")
remove_if_empty(CONFIG / "ghostty/themes")
font_files = (out("fc-list", "JetBrainsMono Nerd Font", "file") or "").splitlines()
font_is_ondaras = FONT.is_dir() and all(str(FONT) + "/" in line for line in font_files)
for conf in (CONFIG / "ghostty/config.ghostty", CONFIG / "ghostty/config"):
    text = read(conf)
    new = re.sub(r'^[ \t]*config-file[ \t]*=[ \t]*"?themes/Ondara"?[ \t]*\n?', "", text, flags=re.M)
    if font_is_ondaras and not remembered(conf, "font-family"):
        new = re.sub(r'^[ \t]*font-family[ \t]*=[ \t]*"JetBrainsMono Nerd Font"[ \t]*\n?', "", new, flags=re.M)
    if new != text:
        step(f"Take Ondara's theme{' and font' if font_is_ondaras else ''} out of {short(conf)}",
             lambda conf=conf, new=new: write(conf, new))
# Ghostty's software rendering, set up where the GPU lacks OpenGL 4.3
# (ghostty_software_gl in lib/components/apps.sh); only Ondara's marked copies.
GHOSTTY_GL_MARK = "Ondara: Ghostty needs OpenGL 4.3, which this GPU lacks"
ghostty_dropin = CONFIG / "systemd/user/app-com.mitchellh.ghostty.service.d/ondara-software-gl.conf"
software_gl = [path for path in (ghostty_dropin, DATA / "applications/com.mitchellh.ghostty.desktop")
               if GHOSTTY_GL_MARK in read(path)]
for path in software_gl:
    remove(path)
if software_gl:
    remove_if_empty(ghostty_dropin.parent)
    if shutil.which("systemctl"):
        step("Reload systemd's user units", lambda: call("systemctl", "--user", "daemon-reload"))

# Starship
remove(CONFIG / "ondara")
bashrc = HOME / ".bashrc"
text = read(bashrc)
new = re.sub(r"\n?^# >>> ondara\b.*?^# <<< ondara[^\n]*\n?", "", text, flags=re.M | re.S)
if new != text:
    step(f"Take Ondara's Starship block out of {short(bashrc)}", lambda: write(bashrc, new))

# Folder icons in the theme's accent (GNOME's icon theme went back above).
for folder in sorted((DATA / "icons").glob("Ondara-Folders-*")):
    remove(folder)
remove_if_empty(DATA / "icons")

# Square window corners
for version in ("gtk-4.0", "gtk-3.0"):
    css = CONFIG / version / "gtk.css"
    text = read(css)
    new = re.sub(r"\n?^/\* >>> ondara\b.*?^/\* <<< ondara[^\n]*\n?", "", text, flags=re.M | re.S)
    if new != text:
        if new.strip():
            step(f"Take Ondara's square window corners out of {short(css)}", lambda css=css, new=new: write(css, new))
        elif remove(css):
            remove_if_empty(css.parent)

# Ptyxis
for label in sorted(labels):
    remove(DATA / "org.gnome.Ptyxis/palettes" / (label + ".palette"))
profile = value(out("gsettings", "get", "org.gnome.Ptyxis", "default-profile-uuid"))
if profile:
    profile = f"org.gnome.Ptyxis.Profile:/org/gnome/Ptyxis/Profiles/{profile}/"
    if value(out("gsettings", "get", profile, "palette")) in labels and not any(
            t.endswith("/palette") and t.startswith("/org/gnome/Ptyxis/") for t in remembered_dconf):
        step("Reset Ptyxis's palette", lambda: call("gsettings", "reset", profile, "palette"))

# GNOME Terminal: the keys that still hold what Ondara wrote, and its colors
# when they are still one of Ondara's themes.
profile = value(out("gsettings", "get", "org.gnome.Terminal.ProfilesList", "default"))
if profile and shutil.which("dconf"):
    path = f"/org/gnome/terminal/legacy/profiles:/:{profile}/"
    try:
        written = json.loads(read(STATE / "gnome-terminal.json") or "{}")
    except ValueError:
        written = {}
    keys = [key for key, wrote in written.items() if out("dconf", "read", path + key) == wrote]
    palette = value(out("dconf", "read", path + "palette"))
    if (isinstance(palette, list) and [str(c).lower() for c in palette] in [colors for _, colors in themes]
            and path + "palette" not in remembered_dconf):
        keys += ["palette", "foreground-color", "background-color", "use-theme-colors"]
    if keys:
        step("Reset GNOME Terminal's " + ", ".join(keys),
             lambda: [call("dconf", "reset", path + key) for key in keys])

# GNOME's monospace font (and the interface, document and titlebar fonts older
# versions set), where they still hold the Nerd Font Ondara set.
if shutil.which("dconf"):
    try:
        written = json.loads(read(STATE / "system-font.json") or "{}")
    except ValueError:
        written = {}
    paths = [path for path, wrote in written.items() if out("dconf", "read", path) == wrote]
    if paths:
        step("Reset GNOME's " + ", ".join(path.rsplit("/", 1)[1] for path in paths),
             lambda: [call("dconf", "reset", path) for path in paths])

# The default terminal, where it is still the Ghostty that install.sh chose.
try:
    chosen = json.loads(read(STATE / "default-terminal.json") or "{}")
except ValueError:
    chosen = {}
terminal_docked = chosen.pop("dock", None)
for target, change in chosen.items():
    previous, wrote = change.get("previous"), change.get("written")
    if target.startswith("/org/"):
        if not shutil.which("dconf") or out("dconf", "read", target) != wrote:
            continue
        name = "GNOME's default terminal " + target.rsplit("/", 1)[1]
        if previous is None:
            step(f"Reset {name}", lambda target=target: call("dconf", "reset", target))
        else:
            step(f"Set {name} back to {previous}",
                 lambda target=target, previous=previous: call("dconf", "write", target, previous))
    else:
        path = Path(target)
        if not path.is_file() or read(path) != wrote:
            continue
        if previous is None:
            remove(path)
        else:
            step(f"Take Ghostty back off the top of {short(path)}",
                 lambda path=path, previous=previous: write(path, previous))
for name, before, ours in (e[1:] for e in entries if len(e) == 4 and e[0] == "alt"):
    query = out("update-alternatives", "--query", name) or ""
    if re.search(r"^Value: " + re.escape(ours) + "$", query, re.M):
        choice = ["--auto", name] if before == "auto" else ["--set", name, before]
        step(f"Set the system's {name} back to {'its automatic choice' if before == 'auto' else before}",
             lambda choice=choice: call("sudo", "update-alternatives", *choice, timeout=300))

# The default browser and its place in the dock, where they are still the
# Chromium that install.sh set.
try:
    browser = json.loads(read(STATE / "default-browser.json") or "{}")
except ValueError:
    browser = {}
for target, types in (browser.get("mime") or {}).items():
    path, in_defaults, restored, kept = Path(target), False, [], []
    for line in read(path).splitlines():
        if line.strip().startswith("["):
            in_defaults = line.strip() == "[Default Applications]"
        mime, _, app = (part.strip() for part in line.partition("="))
        change = types.get(mime) if in_defaults else None
        if change and app.rstrip(";") == change.get("written") and mime not in restored:
            restored.append(mime)
            if change.get("previous") is not None:
                kept.append(f"{mime}={change['previous']}")
        else:
            kept.append(line)
    if not restored:
        continue
    if [line.strip() for line in kept if line.strip()] in ([], ["[Default Applications]"]):
        remove(path)
    else:
        step(f"Put back the apps that opened {', '.join(restored)} in {short(path)}",
             lambda path=path, kept=kept: write(path, "\n".join(kept) + "\n"))
# Ghostty's and Chromium's places in the dock, where install.sh pinned them.
favorites = value(out("gsettings", "get", SHELL, "favorite-apps"))
undocked = [d for d in (terminal_docked, browser.get("dock")) if d and isinstance(favorites, list) and d in favorites]
if undocked:
    step(f"Take {' and '.join(undocked)} back out of the dock",
         lambda: call("gsettings", "set", SHELL, "favorite-apps", str([f for f in favorites if f not in undocked])))

# Vim and Neovim
vim, nvim = HOME / ".vim", CONFIG / (os.environ.get("NVIM_APPNAME") or "nvim")
for directory, colors in ((vim, "ondara.vim"), (nvim, "ondara.lua")):
    remove(directory / "colors" / colors)
    remove(directory / "after/plugin/ondara-theme.vim")
    remove_if_empty(directory / "colors", directory / "after/plugin", directory / "after")

# VS Code
installed = (out("code", "--list-extensions", timeout=60) or "").splitlines()
for extension in ("ondara.ondara-themes", "ondara.ondara-imported-theme"):
    if extension in installed:
        step(f"Uninstall the VS Code extension {extension}",
             lambda extension=extension: call("code", "--uninstall-extension", extension, timeout=60))

# ---------------------------------------------------------------- wallpapers, font, data

section("Wallpapers, font and data")


def blob(path):
    data = path.read_bytes()
    return hashlib.sha1(b"blob %d\0" % len(data) + data).hexdigest()


def inside(path, directories):
    return any(d == path or d in path.parents for d in directories)


# Ondara's own wallpapers: every image this checkout ships or has shipped, and
# the folders of imported themes. Anything else under ~/.local/share/ondara is
# the user's, and stays unless --purge.
backgrounds = SHARE / "backgrounds"
if PURGE:
    doomed_dirs, doomed_files = [SHARE], []
else:
    # Now in the themes submodule (ondara-themes); before that, in backgrounds/ here.
    shipped = {blob(f) for f in (repo / "themes" / "themes").glob("*/backgrounds/*") if f.is_file()}
    for where, path in ((repo, "backgrounds"), (repo / "themes", "themes")):
        history = out("git", "-C", str(where), "rev-list", "--objects", "--all", "--", path, timeout=120) if (where / ".git").exists() else None
        shipped |= {line.split()[0] for line in (history or "").splitlines()}
    imported = [d.name for d in (SHARE / "themes").iterdir() if d.is_dir()] if (SHARE / "themes").is_dir() else []
    doomed_dirs = [SHARE / "themes"] + [backgrounds / name for name in imported]
    doomed_files = [f for f in backgrounds.rglob("*")
                    if f.is_file() and not f.is_symlink() and not inside(f, doomed_dirs) and blob(f) in shipped]
kept = [f for f in SHARE.rglob("*")
        if not f.is_dir() and not inside(f, doomed_dirs) and f not in set(doomed_files)]

# The desktop wallpaper, when it is one of the images about to go.
BACKGROUND = "org.gnome.desktop.background"
for key in ("picture-uri", "picture-uri-dark"):
    uri = value(out("gsettings", "get", BACKGROUND, key)) or ""
    image = Path(unquote(urlparse(uri).path)) if uri.startswith("file://") else None
    if image and SHARE in image.parents and image not in kept and not (
            DRY and "/org/gnome/desktop/background/" + key in remembered_dconf):
        step("Reset the desktop wallpaper, which is one of Ondara's",
             lambda: [call("gsettings", "reset", BACKGROUND, k) for k in
                      ("picture-uri", "picture-uri-dark", "picture-options", "primary-color", "color-shading-type")])
        break

for directory in doomed_dirs:
    remove(directory)
if doomed_files:
    step(f"Remove Ondara's {len(doomed_files)} wallpapers from {short(backgrounds)}",
         lambda: [f.unlink() for f in doomed_files])
if kept:
    step(f"Keep {len(kept)} file{'s' if len(kept) > 1 else ''} of yours in {short(SHARE)} (--purge deletes them too)")
elif SHARE.is_dir() and not DRY:
    for directory in sorted((d for d in SHARE.rglob("*") if d.is_dir()), reverse=True):
        remove_if_empty(directory)
    remove_if_empty(SHARE)

fonts_removed = [remove(folder) for folder in (FONT, UBUNTU_FONT)]
if any(fonts_removed) and not DRY and shutil.which("fc-cache"):
    subprocess.run(["fc-cache", "-f"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
remove(CACHE)
for child in (sorted(STATE.iterdir()) if STATE.is_dir() else ()):
    if child != manifest:
        remove(child)

# Keep the record of installed software for the next step; the rest is dealt with.
if manifest.is_file() and not DRY:
    software = ["\t".join(e) for e in entries if e[0] in ("pkg", "snap", "file", "repo")]
    if software:
        manifest.write_text("\n".join(software) + "\n")
    else:
        manifest.unlink()
remove_if_empty(STATE)
PY
}

# ---- Software install.sh installed ----

pkg_installed() {
    case "$1" in
        apt-get) [ "$(dpkg-query -W -f='${db:Status-Status}' "$2" 2>/dev/null)" = installed ] ;;
        dnf|zypper) rpm -q "$2" >/dev/null 2>&1 ;;
        pacman) pacman -Qq "$2" >/dev/null 2>&1 ;;
        *) return 1 ;;
    esac
}

# Whether a line of the record names something that is still installed.
still_installed() {
    local kind a b
    IFS=$'\t' read -r kind a b <<< "$1"
    case "$kind" in
        pkg) pkg_installed "$a" "$b" ;;
        snap) snap list "$a" >/dev/null 2>&1 ;;
        file) [[ "$a" == "$HOME"/* ]] && [ -f "$a" ] ;;
        # A package source (or its key) install.sh added: only where those live.
        repo)
            case "$a" in
                /etc/apt/sources.list.d/*|/etc/yum.repos.d/*|/etc/zypp/repos.d/*|/usr/share/keyrings/*) [ -e "$a" ] ;;
                *) return 1 ;;
            esac ;;
        *) return 1 ;;
    esac
}

# Asking the package manager what each package would take along takes a few seconds.
if $INTERACTIVE; then printf '\n  Checking what install.sh installed...\n'; fi
pm="" pkgs=() snaps=() files=() repos=() needed=() from_history=()
if [ -f "$MANIFEST" ]; then
    while IFS= read -r line; do
        still_installed "$line" || continue
        IFS=$'\t' read -r kind a b <<< "$line"
        case "$kind" in
            pkg) pm=$a; pkgs+=("$b") ;;
            snap) snaps+=("$a") ;;
            file) files+=("$a") ;;
            repo) repos+=("$a") ;;
        esac
    done < "$MANIFEST"
fi

# Versions of install.sh before the record existed installed software too. On
# Debian and Ubuntu apt's log shows it: a transaction you started with exactly
# the command install.sh runs (apt-get install -y followed only by the
# packages, or the downloaded Chrome or Ghostty .deb, it installs). Print the
# packages such a transaction installed, one per line.
history_pkgs() {
    command -v apt-get >/dev/null || return 0
    zcat -f /var/log/apt/history.log* 2>/dev/null | awk -v user="$(id -un)" '
        BEGIN {
            split("nodejs npm htop btop vim neovim starship ghostty chromium google-chrome-stable gnome-shell-extension-dashtodock", k, " ")
            for (i in k) known[k[i]] = 1
        }
        function ours(c,   n, a, i) {
            n = split(c, a, " ")
            if (n < 4 || a[1] != "apt-get" || a[2] != "install" || a[3] != "-y") return 0
            for (i = 4; i <= n; i++)
                if (!(a[i] in known) && a[i] !~ /^\/tmp\/tmp\.[^\/]+\/google-chrome\.deb$/ && a[i] !~ /^\.\/ghostty_[^\/]+\.deb$/) return 0
            return 1
        }
        /^Start-Date:/ { cmd = ""; by = ""; installed = "" }
        /^Commandline: / { cmd = substr($0, 14) }
        /^Requested-By: / { by = $2 }
        /^Install: / { installed = substr($0, 10) }
        /^End-Date:/ {
            if (by != user || !ours(cmd)) next
            n = split(installed, items, /\), /)
            for (i = 1; i <= n; i++) {
                if (items[i] ~ /automatic\)?$/) continue
                name = items[i]; sub(/[: ].*/, "", name)
                if (name in known) print name
            }
        }' | sort -u
}

if [ -z "$pm" ] || [ "$pm" = apt-get ]; then
    while IFS= read -r p; do
        [ -n "$p" ] && pkg_installed apt-get "$p" || continue
        listed=false
        for q in "${pkgs[@]}"; do if [ "$q" = "$p" ]; then listed=true; fi; done
        if ! $listed; then pm=apt-get; pkgs+=("$p"); from_history+=("$p"); fi
    done < <(history_pkgs)
fi

# Move a package from pkgs to needed. Fails when it wasn't in pkgs.
drop() {
    local p rest=() found=1
    for p in "${pkgs[@]}"; do
        if [ "$p" = "$1" ]; then found=0; else rest+=("$p"); fi
    done
    if [ $found -eq 0 ]; then
        pkgs=("${rest[@]}")
        needed+=("$1")
    fi
    return $found
}

# Keep every package that something outside the list depends on: removing it
# would take that other software with it, or break it.
keep_needed() {
    local p all sim extra out culprits changed cap auto
    case "$pm" in
        apt-get)
            # Packages apt installed only as dependencies may go along: nothing
            # you installed yourself needs them, or apt would remove that too.
            all=("${pkgs[@]}")
            auto=$(apt-mark showauto 2>/dev/null || true)
            for p in "${all[@]}"; do
                if ! sim=$(LC_ALL=C apt-get -s remove "$p" 2>/dev/null); then
                    drop "$p" || true
                    continue
                fi
                extra=$(awk '$1 == "Remv" {print $2}' <<< "$sim" |
                    grep -vxFf <(printf '%s\n' "${all[@]}" $auto) || true)
                if [ -n "$extra" ]; then drop "$p" || true; fi
            done ;;
        dnf|zypper|pacman)
            while [ ${#pkgs[@]} -gt 0 ]; do
                if [ "$pm" = pacman ]; then
                    # ":: removing nodejs breaks dependency 'nodejs' required by npm"
                    out=$(LC_ALL=C pacman -R --print "${pkgs[@]}" 2>&1) && break
                    culprits=$(sed -n 's/.*removing \([^ ]*\) breaks dependency.*/\1/p' <<< "$out")
                else
                    # "nodejs >= 20 is needed by (installed) some-package-1.0-1.x86_64"
                    out=$(LC_ALL=C rpm -e --test "${pkgs[@]}" 2>&1) && break
                    culprits=$(grep 'is needed by' <<< "$out" | while read -r cap _; do
                        rpm -q --whatprovides "$cap" --qf '%{NAME}\n' 2>/dev/null || true
                    done || true)
                fi
                changed=false
                for p in $culprits; do
                    if drop "$p"; then changed=true; fi
                done
                # Not a message this understands: keep them all rather than guess.
                if ! $changed; then
                    needed+=("${pkgs[@]}")
                    pkgs=()
                fi
            done ;;
    esac
}

if [ ${#pkgs[@]} -gt 0 ]; then keep_needed; fi
total=$((${#pkgs[@]} + ${#snaps[@]} + ${#files[@]} + ${#repos[@]}))

remove_pkgs() {
    local p
    case "$pm" in
        apt-get)
            sudo apt-get remove -y "${pkgs[@]}" || return 1
            # Purging Chrome also removes the Google package source it added.
            for p in "${pkgs[@]}"; do
                if [ "$p" = google-chrome-stable ]; then sudo apt-get purge -y "$p" || true; fi
            done ;;
        dnf) sudo dnf remove -y --noautoremove "${pkgs[@]}" ;;
        zypper) sudo zypper remove -y "${pkgs[@]}" ;;
        pacman) sudo pacman -R --noconfirm "${pkgs[@]}" ;;
    esac
}

# The app a package source install.sh added is for, as "<command>\t<label>":
# the scottames/ghostty COPR for Ghostty, the rest (Microsoft's) for VS Code.
repo_app() {
    case "$1" in
        *scottames:ghostty*) printf 'ghostty\tthe scottames/ghostty COPR' ;;
        *) printf "code\tMicrosoft's VS Code package source" ;;
    esac
}

# Everything listed in pkgs, snaps, files and repos. A package source goes only
# once the app it is for is gone.
removed_apps=false
remove_software() {
    local snap file status=0
    removed_apps=true
    if [ ${#pkgs[@]} -gt 0 ]; then
        remove_pkgs || { echo "Warning: could not remove ${pkgs[*]}" >&2; status=1; }
    fi
    for snap in "${snaps[@]}"; do
        sudo snap remove "$snap" || { echo "Warning: could not remove the $snap snap" >&2; status=1; }
    done
    for file in "${files[@]}"; do
        rm -f -- "$file" && echo "  Removed $file"
    done
    local app label
    for file in "${repos[@]}"; do
        IFS=$'\t' read -r app label <<< "$(repo_app "$file")"
        if command -v "$app" >/dev/null; then
            echo "  Keeping $label: $app is still installed."
        else
            sudo rm -f -- "$file" && echo "  Removed $file" || status=1
        fi
    done
    return $status
}

# Keep the record of whatever is still installed, so a later run can remove it.
prune_manifest() {
    local remaining
    if ! $DRY_RUN && [ -f "$MANIFEST" ]; then
        remaining=$(while IFS= read -r line; do
            if still_installed "$line"; then printf '%s\n' "$line"; fi
        done < "$MANIFEST")
        if [ -n "$remaining" ]; then
            printf '%s\n' "$remaining" > "$MANIFEST"
        else
            rm -f "$MANIFEST"
            rmdir "$STATE_DIR" 2>/dev/null || true
        fi
    fi
}

# What is left for you to know, one line each.
closing_notes() {
    if $removed_apps; then
        case "$pm" in
            apt-get) echo "Packages that came along as dependencies are still installed; 'sudo apt autoremove' removes the unused ones." ;;
            dnf) echo "Packages that came along as dependencies are still installed; 'sudo dnf autoremove' removes the unused ones." ;;
        esac
    fi
    if $no_originals; then
        echo "Settings Ondara changed before it recorded what they were (versions before"
        echo "this one) stay as they are: GNOME's light or dark style, accent color and dock;"
        echo "Ghostty's opacity, blur and font size; btop's transparent background; htop's"
        echo "color scheme; VS Code's chosen theme."
    fi
}

restart_hint() {
    if [ "${XDG_SESSION_TYPE:-}" = "x11" ]; then
        echo "Restart GNOME Shell to unload Ondara's code: press Alt+F2, type r, press Enter."
    else
        echo "Log out and back in to unload Ondara's code from GNOME Shell."
    fi
}

confirm() {
    local answer
    if $ASSUME_YES; then return 0; fi
    [ -t 0 ] || return 1
    read -r -p "$1 [y/N] " answer
    case "$answer" in [yY]|[yY][eE][sS]) return 0 ;; *) return 1 ;; esac
}

# ---- In a terminal: a review first, then each part as one step ----

if $INTERACTIVE; then
    source lib/tui.sh
    BUTTON_DETAILS=0
    trap 'stop_tail; printf "\033[?25h"' EXIT
    width=$(($(term_cols) - 22)); ((width <= 64)) || width=64; ((width >= 30)) || width=30
    software=("${pkgs[@]}" "${snaps[@]}")
    for file in "${files[@]}"; do software+=("$(short_path "$file")"); done
    for file in "${repos[@]}"; do software+=("$(repo_app "$file" | cut -f2)"); done

    review_table() {
        local fields=()
        fields+=("Removes${TAB}the Ondara extension, its colors in your apps,"$'\n'"its wallpapers and fonts")
        if $PURGE; then fields+=("Purges${TAB}wallpapers you added under ~/.local/share/ondara"); fi
        fields+=("Puts back${TAB}settings Ondara changed, unless you have changed"$'\n'"them since")
        if ((total)); then
            if $KEEP_APPS; then fields+=("Keeps${TAB}$(wrap_list "$width" "${software[@]}")"$'\n'"(the software install.sh installed)")
            else fields+=("Software${TAB}$(wrap_list "$width" "${software[@]}")"$'\n'"(install.sh installed these; your settings for them stay)"); fi
        fi
        ((${#needed[@]} == 0)) || fields+=("Keeps${TAB}$(wrap_list "$width" "${needed[@]}")"$'\n'"(software installed since depends on them)")
        summary_table "${fields[@]}"
    }

    if ((total)) && ! $KEEP_APPS; then
        clear_screen; logo
        printf '  %sUninstall Ondara%s\n\n' "$BOLD" "$RESET"
        review_table
        printf '\n  %sAlso remove the software install.sh installed?%s\n\n' "$CYAN" "$RESET"
        buttons "Remove it too" "Keep it" danger && answer=0 || answer=$?
        ((answer == 0)) || KEEP_APPS=true
    fi
    clear_screen; logo
    printf '  %sUninstall Ondara%s\n\n' "$BOLD" "$RESET"
    review_table
    printf '\n  %sUninstall Ondara now?%s\n\n' "$CYAN" "$RESET"
    buttons "Yes, uninstall" "No, cancel" danger && answer=0 || answer=$?
    if ((answer != 0)); then clear_screen; printf '\n  Nothing changed.\n\n'; exit 0; fi

    clear_screen; logo
    printf '  Removing Ondara...\n\n'
    # Ask for the password once, here in the open: putting back the default
    # terminal and browser and removing software both need it.
    if { ((total)) && ! $KEEP_APPS; } || grep -q $'^alt\t' "$MANIFEST" 2>/dev/null; then
        command sudo -v -p "  Your password, to remove software and put back system defaults: " ||
            die "sudo didn't accept the password; nothing changed."
        printf '\n'
    fi
    sudo() { command sudo -n "$@"; }
    STEP_LOG="$(mktemp "${TMPDIR:-/tmp}/ondara-uninstall.XXXXXX")"
    failed=()
    step "Removing Ondara and putting your settings back" remove_ondara || failed+=("Removing Ondara")
    if ((total)) && ! $KEEP_APPS; then
        step "Removing the software install.sh installed" remove_software || failed+=("Removing software")
    fi
    prune_manifest

    printf '\n'
    if ((${#failed[@]})); then
        printf '  %s✗ %s of the steps failed:%s %s\n' "$RED" "${#failed[@]}" "$RESET" "$(IFS=';'; echo "${failed[*]}" | sed 's/;/; /g')"
    else
        printf '  %s✓ Ondara is uninstalled%s\n' "$CYAN" "$RESET"
    fi
    printf '\n  %sNext%s      %s\n' "$DIM" "$RESET" "$(restart_hint)"
    if ((total)) && $KEEP_APPS; then
        label="Kept"
        while IFS= read -r line; do
            printf '  %s%-9s%s %s\n' "$DIM" "$label" "$RESET" "$line"; label=""
        done <<< "$(wrap_list "$width" "${software[@]}")"$'\n'"(./uninstall.sh again removes them)"
    fi
    printf '  %sLog%s       %s\n' "$DIM" "$RESET" "$(short_path "$STEP_LOG")"
    notes="$(closing_notes)"
    if [[ -n "$notes" ]]; then printf '\n'; while IFS= read -r line; do printf '  %s%s%s\n' "$DIM" "$line" "$RESET"; done <<< "$notes"; fi
    printf '\n'
    ((${#failed[@]} == 0))
    exit
fi

# ---- Without a terminal, or with --yes or --dry-run: a plain report ----

remove_ondara

echo
echo "Software"
if [ ${#needed[@]} -gt 0 ]; then
    echo "  Keeping ${needed[*]}: other software installed since depends on it."
fi
if [ ! -f "$MANIFEST" ] && [ ${#from_history[@]} -eq 0 ]; then
    echo "  There is no record of software installed by install.sh, so none is removed."
    echo "  (Either it installed nothing, or Ondara was installed before it kept a record."
    echo "  Then it may have installed Ghostty, Chrome, Chromium, Dash to Dock, htop, btop,"
    echo "  vim, Neovim, Starship or Node.js: remove any you don't want with your package manager.)"
elif [ "$total" -eq 0 ]; then
    echo "  Nothing install.sh installed is left to remove."
else
    echo "  install.sh installed these, which weren't on this computer before:"
    if [ ${#pkgs[@]} -gt 0 ]; then echo "    packages: ${pkgs[*]}"; fi
    if [ ${#snaps[@]} -gt 0 ]; then echo "    snaps:    ${snaps[*]}"; fi
    if [ ${#files[@]} -gt 0 ]; then echo "    files:    ${files[*]}"; fi
    if [ ${#repos[@]} -gt 0 ]; then echo "    sources:  ${repos[*]}"; fi
    if [ ${#from_history[@]} -gt 0 ]; then
        echo "  (${from_history[*]}: installed by an install.sh from before it kept a record, as apt's log shows.)"
    fi
    if $DRY_RUN; then
        if $KEEP_APPS; then echo "  They would stay (--keep-apps)."; else echo "  They would be removed."; fi
    elif $KEEP_APPS; then
        echo "  Keeping them (--keep-apps). Run ./uninstall.sh again to remove them."
    elif ! confirm "  Remove them? Your settings and data for them stay."; then
        echo "  Keeping them. Run ./uninstall.sh again (or with --yes) to remove them."
    else
        remove_software || true
    fi
fi

prune_manifest

if $DRY_RUN; then exit 0; fi

echo
echo "Ondara is uninstalled."
closing_notes
restart_hint
