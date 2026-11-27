#!/usr/bin/env bash
# Build Scanline (installing Node.js first if you agree), install it into the
# user's extensions directory, and turn off other tiling extensions that fight
# Scanline over windows and Super+arrow keys.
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
    echo "Building Scanline needs Node.js 18 or newer with npm, and it isn't installed."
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

# Make sure Scanline is in GNOME's enabled list. Editing the setting directly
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
            echo "Warning: $uuid is enabled and will conflict with Scanline."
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
