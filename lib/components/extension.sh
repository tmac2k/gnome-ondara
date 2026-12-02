#!/usr/bin/env bash
# The Ondara extension: Node.js to build it, the build, the install into the
# user's extensions folder, and turning off other tiling extensions.
# Each function is one installer step: it prints to the log and returns its
# own failures (see step in lib/tui.sh).

UUID=$(python3 -c 'import json; print(json.load(open("metadata.json"))["uuid"])')
ONDARA_VERSION=$(python3 -c 'import json; print(json.load(open("metadata.json")).get("version-name", ""))')
EXT_ROOT="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions"
DEST="$EXT_ROOT/$UUID"
DATA_ROOTS=("${XDG_DATA_HOME:-$HOME/.local/share}" /usr/local/share /usr/share)

# ---- Node.js (only needed to compile the TypeScript sources) ----

node_ok() {
    command -v node >/dev/null && command -v npm >/dev/null &&
        [ "$(node -p 'parseInt(process.versions.node)')" -ge 18 ]
}

install_node() {
    pkg_install_recorded nodejs npm || return 1
    node_ok || { echo "Node.js is still missing or older than 18. Install a newer version and try again."; return 1; }
}

# ---- Build and install ----

build_ondara() {
    if [ ! -d node_modules ]; then
        echo "Installing build dependencies (npm ci)..."
        npm ci --no-audit --no-fund || return 1
    fi
    scripts/build.sh
}

extension_installed() {
    local root
    for root in "${DATA_ROOTS[@]}"; do
        [ -d "$root/gnome-shell/extensions/$1" ] && return 0
    done
    return 1
}

# Add an extension to GNOME's enabled list. Editing the setting directly
# works even before the running shell knows about a brand-new extension
# (`gnome-extensions enable` would fail then); it takes effect at next login.
# It also comes off disabled-extensions, which wins over enabled-extensions:
# an extension the user once turned off would otherwise stay off.
# Fails when the extension was already enabled or the lists can't be written.
enable_extension() {
    local now off new
    off=$(gsettings get org.gnome.shell disabled-extensions 2>/dev/null || echo "@as []")
    if grep -qF "'$1'" <<< "$off"; then
        new=$(python3 - "$off" "$1" <<'PY'
import ast, sys
raw, uuid = sys.argv[1], sys.argv[2]
items = ast.literal_eval(raw.removeprefix('@as ').strip() or '[]')
print(repr([u for u in items if u != uuid]))
PY
)
        gsettings set org.gnome.shell disabled-extensions "$new" 2>/dev/null || return 1
        off=removed
    fi
    now=$(gsettings get org.gnome.shell enabled-extensions 2>/dev/null || echo "@as []")
    if grep -qF "'$1'" <<< "$now"; then [ "$off" = removed ]; return; fi
    new=$(python3 - "$now" "$1" <<'PY'
import ast, sys
raw, uuid = sys.argv[1], sys.argv[2]
items = ast.literal_eval(raw.removeprefix('@as ').strip() or '[]')
print(repr([*items, uuid]))
PY
)
    gsettings set org.gnome.shell enabled-extensions "$new" 2>/dev/null
}

install_ondara() {
    local stage updating=false
    [ -d "$DEST" ] && updating=true
    # Copy next to the old version, then swap, so a failed copy never leaves a
    # half-installed extension behind.
    mkdir -p "$EXT_ROOT" || return 1
    stage="$DEST.new.$$"
    rm -rf "$stage"
    cp -r build/. "$stage/" || { rm -rf "$stage"; return 1; }
    rm -rf "$DEST" && mv "$stage" "$DEST" || return 1
    if $updating; then echo "Updated $DEST"; else echo "Installed to $DEST"; fi

    if enable_extension "$UUID"; then echo "Enabled $UUID"; fi

    # After GNOME Shell crashes, gnome-session turns every user extension off with
    # this switch and never turns it back on, so Ondara would stay dead no matter
    # how often it is reinstalled.
    if [ "$(gsettings get org.gnome.shell disable-user-extensions 2>/dev/null)" = "true" ]; then
        if gsettings set org.gnome.shell disable-user-extensions false 2>/dev/null; then
            echo "Turned user extensions back on (GNOME had switched them all off after a shell crash)"
        else
            echo "TODO: GNOME has all user extensions switched off: turn them on in the Extensions app."
        fi
    fi
}

# ---- Other tiling extensions ----

# Extensions that also tile windows and grab the same shortcuts.
CONFLICTING=(
    tiling-assistant@ubuntu.com
    tiling-assistant@leleat-on-github
    forge@jmmaranan.com
    pop-shell@system76.com
    tilingshell@ferrarodomenico.com
    gTile@vibou
)

# Ondara can't run alongside PaperWM, so install.sh stops while it is on.
PAPERWM_UUIDS=(paperwm@paperwm.github.com paperwm@hedning:matrix.org)

# The PaperWM extension that is on now, if any.
paperwm_enabled() {
    local enabled uuid
    enabled=$(gnome-extensions list --enabled 2>/dev/null || true)
    for uuid in "${PAPERWM_UUIDS[@]}"; do
        if grep -qxF "$uuid" <<< "$enabled"; then echo "$uuid"; return 0; fi
    done
    return 1
}

# The conflicting extensions that are on now, one per line.
conflicts_enabled() {
    local enabled uuid
    enabled=$(gnome-extensions list --enabled 2>/dev/null || true)
    for uuid in "${CONFLICTING[@]}"; do
        if grep -qxF "$uuid" <<< "$enabled"; then echo "$uuid"; fi
    done
}

disable_tilers() {
    local uuid status=0
    while IFS= read -r uuid; do
        [ -n "$uuid" ] || continue
        if gnome-extensions disable "$uuid"; then
            record ext "$uuid"
            echo "Disabled $uuid    (undo: gnome-extensions enable $uuid)"
        else
            echo "TODO: Could not turn off $uuid, which fights Ondara over windows: turn it off in the Extensions app."
            status=1
        fi
    done < <(conflicts_enabled)
    return $status
}
