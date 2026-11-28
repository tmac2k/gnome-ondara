#!/usr/bin/env bash
# Build Ondara (installing Node.js first if you agree), install it into the
# user's extensions directory, and turn off other tiling extensions that fight
# Ondara over windows and Super+arrow keys.
#
#   scripts/install.sh                     build, install (or update), disable conflicting extensions
#   scripts/install.sh --keep-other-tilers don't disable other extensions
#   scripts/install.sh --yes               answer yes to the Node.js install prompt
set -euo pipefail
cd "$(dirname "$0")/.."

KEEP_OTHERS=false
ASSUME_YES=false
for arg in "$@"; do
    case "$arg" in
        --keep-other-tilers) KEEP_OTHERS=true ;;
        -y|--yes) ASSUME_YES=true ;;
        *) echo "Unknown option: $arg" >&2; exit 2 ;;
    esac
done

# ---- Node.js (only needed to compile the TypeScript sources) ----

node_install_cmd() {
    if command -v apt-get >/dev/null; then echo "sudo apt-get install -y nodejs npm"
    elif command -v dnf >/dev/null; then echo "sudo dnf install -y nodejs npm"
    elif command -v pacman >/dev/null; then echo "sudo pacman -S --needed nodejs npm"
    elif command -v zypper >/dev/null; then echo "sudo zypper install -y nodejs npm"
    fi
}

node_ok() {
    command -v node >/dev/null && command -v npm >/dev/null &&
        [ "$(node -p 'parseInt(process.versions.node)')" -ge 18 ]
}

if ! node_ok; then
    cmd=$(node_install_cmd)
    echo "Building Ondara needs Node.js 18 or newer with npm, and it isn't installed."
    if [ -z "$cmd" ]; then
        echo "Install Node.js 18+ and npm with your package manager, then run this script again." >&2
        exit 1
    fi
    if $ASSUME_YES; then
        answer=y
    elif [ -t 0 ]; then
        read -r -p "Install it now with: $cmd ? [y/N] " answer
    else
        echo "Install it with: $cmd" >&2
        echo "(or run this script again with --yes)" >&2
        exit 1
    fi
    case "$answer" in
        [yY]|[yY][eE][sS]) $cmd ;;
        *) echo "Not installing Node.js. Run '$cmd' yourself, then run this script again."; exit 1 ;;
    esac
    if ! node_ok; then
        echo "Node.js is still missing or older than 18. Install a newer version and try again." >&2
        exit 1
    fi
fi

# ---- Build ----

if [ ! -d node_modules ]; then
    echo "Installing build dependencies (npm ci)..."
    npm ci --no-audit --no-fund
fi
scripts/build.sh

# ---- Install ----

UUID=$(python3 -c 'import json; print(json.load(open("metadata.json"))["uuid"])')
DEST="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$UUID"

UPDATING=false
[ -d "$DEST" ] && UPDATING=true

# Copy next to the old version, then swap, so a failed copy never leaves a
# half-installed extension behind.
mkdir -p "$(dirname "$DEST")"
STAGE="$DEST.new.$$"
rm -rf "$STAGE"
cp -r build/. "$STAGE/"
rm -rf "$DEST"
mv "$STAGE" "$DEST"
if $UPDATING; then
    echo "Updated $DEST"
else
    echo "Installed to $DEST"
fi

# ---- App defaults ----
# Give Ghostty Ondara's transparency unless its config sets its own, give GNOME
# Terminal Ghostty's font and transparency, give btop a transparent background,
# and point Starship's prompt colors at the Ondara theme from ~/.bashrc.
python3 app-themes/apply.py --defaults ||
    echo "Warning: could not set up Ghostty's, GNOME Terminal's or btop's transparency or Starship's colors" >&2

# ---- Migrate from the old name (Scanline) ----
# Carry the settings over, including the internal backups of GNOME's own
# settings, so disabling Ondara later still restores what the user had
# before Scanline changed it. Then remove the old copy and its enabled entry.
OLD_UUID=scanline@tmac2k.github.io
OLD_DEST="$(dirname "$DEST")/$OLD_UUID"
OLD_PATH=/org/gnome/shell/extensions/scanline/
NEW_PATH=/org/gnome/shell/extensions/ondara/
if command -v dconf >/dev/null; then
    old_conf=$(dconf dump "$OLD_PATH" 2>/dev/null || true)
    if [ -n "$old_conf" ] && [ -z "$(dconf dump "$NEW_PATH" 2>/dev/null || true)" ]; then
        dconf load "$NEW_PATH" <<< "$old_conf" && dconf reset -f "$OLD_PATH" &&
            echo "Moved Scanline settings to Ondara"
    fi
fi
ENABLED_NOW=$(gsettings get org.gnome.shell enabled-extensions 2>/dev/null || echo "@as []")
if grep -qF "'$OLD_UUID'" <<< "$ENABLED_NOW"; then
    NEW_LIST=$(python3 - "$ENABLED_NOW" "$OLD_UUID" <<'PY'
import ast, sys
raw, uuid = sys.argv[1], sys.argv[2]
items = ast.literal_eval(raw.removeprefix('@as ').strip() or '[]')
print(repr([i for i in items if i != uuid]))
PY
)
    gsettings set org.gnome.shell enabled-extensions "$NEW_LIST" 2>/dev/null &&
        echo "Removed $OLD_UUID from enabled extensions"
fi
if [ -d "$OLD_DEST" ]; then
    rm -rf "$OLD_DEST"
    echo "Removed old install $OLD_DEST"
fi

# Make sure Ondara is in GNOME's enabled list. Editing the setting directly
# works even before the running shell knows about a brand-new extension
# (`gnome-extensions enable` would fail then); it takes effect at next login.
ENABLED_NOW=$(gsettings get org.gnome.shell enabled-extensions 2>/dev/null || echo "@as []")
if ! grep -qF "'$UUID'" <<< "$ENABLED_NOW"; then
    NEW_LIST=$(python3 - "$ENABLED_NOW" "$UUID" <<'PY'
import ast, sys
raw, uuid = sys.argv[1], sys.argv[2]
items = ast.literal_eval(raw.removeprefix('@as ').strip() or '[]')
print(repr([*items, uuid]))
PY
)
    if gsettings set org.gnome.shell enabled-extensions "$NEW_LIST" 2>/dev/null; then
        echo "Enabled $UUID"
    fi
fi

# Extensions that also tile windows and grab the same shortcuts.
CONFLICTING=(
    tiling-assistant@ubuntu.com
    tiling-assistant@leleat-on-github
    paperwm@paperwm.github.com
    paperwm@hedning:matrix.org
    forge@jmmaranan.com
    pop-shell@system76.com
    tilingshell@ferrarodomenico.com
    gTile@vibou
)

enabled=$(gnome-extensions list --enabled 2>/dev/null || true)
disabled=()
for uuid in "${CONFLICTING[@]}"; do
    if grep -qxF "$uuid" <<< "$enabled"; then
        if $KEEP_OTHERS; then
            echo "Warning: $uuid is enabled and will conflict with Ondara."
        elif gnome-extensions disable "$uuid"; then
            disabled+=("$uuid")
        else
            echo "Warning: could not disable $uuid; disable it in the Extensions app." >&2
        fi
    fi
done

if [ ${#disabled[@]} -gt 0 ]; then
    echo
    echo "Disabled conflicting extensions:"
    for uuid in "${disabled[@]}"; do
        echo "  $uuid    (undo: gnome-extensions enable $uuid)"
    done
fi

# GNOME Shell keeps an extension's code in memory once loaded, so the new
# version only runs after the shell restarts.
echo
if [ "${XDG_SESSION_TYPE:-}" = "x11" ]; then
    echo "Restart GNOME Shell to load it: press Alt+F2, type r, press Enter."
else
    echo "Log out and back in to load it (on Wayland GNOME Shell can't reload extension code in place)."
fi
