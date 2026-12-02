#!/usr/bin/env bash
# A dock on the left that hides itself the way Ubuntu's does with "Auto-hide
# the Dock" on: it shows while the desktop has room for it and slides away
# when a window reaches it. Ubuntu Dock and Dash to Dock share the
# dash-to-dock schema. It is either system-wide (Ubuntu, the Debian and Fedora
# packages) or inside a Dash to Dock installed from extensions.gnome.org,
# which needs --schemadir.

DOCK_SCHEMA=org.gnome.shell.extensions.dash-to-dock
DOCK_UUID=dash-to-dock@micxgx.gmail.com
UBUNTU_DOCK_UUID=ubuntu-dock@ubuntu.com

dock_present() { extension_installed "$UBUNTU_DOCK_UUID" || extension_installed "$DOCK_UUID"; }

dock_pkg() {
    case "$PM" in
        apt-get) echo gnome-shell-extension-dashtodock ;;
        *) echo gnome-shell-extension-dash-to-dock ;;
    esac
}

# Run gsettings against the dock's schema, wherever it lives.
dock_gsettings() {
    local verb=$1 root dir
    shift
    if gsettings list-keys "$DOCK_SCHEMA" >/dev/null 2>&1; then
        gsettings "$verb" "$DOCK_SCHEMA" "$@"
        return
    fi
    for root in "${DATA_ROOTS[@]}"; do
        dir="$root/gnome-shell/extensions/$DOCK_UUID/schemas"
        if [ -f "$dir/gschemas.compiled" ]; then
            gsettings --schemadir "$dir" "$verb" "$DOCK_SCHEMA" "$@"
            return
        fi
    done
    return 1
}

# dock-fixed off is what Ubuntu's "Auto-hide the Dock" switch sets. The dock
# then dodges windows (intellihide) and comes back when the pointer pushes
# against the screen edge (autohide). ALL_WINDOWS: any window reaching the
# dock hides it, not just the focused app's. show-apps-at-top moves the
# "Show Apps" grid button from the bottom of the dock to the top.
# Each key's earlier value goes in ~/.local/state/ondara/originals.json, so
# uninstall.sh can put it back.
dock_set() {
    local path=/org/gnome/shell/extensions/dash-to-dock/$1 before=""
    if command -v dconf >/dev/null; then before=$(dconf read "$path" 2>/dev/null || true); fi
    dock_gsettings set "$1" "$2" || return 1
    if command -v dconf >/dev/null; then
        python3 app-themes/apply.py --remember-dconf "$path" "$before" || true
    fi
}

# Stock GNOME (Debian, Fedora) has no dock: install Dash to Dock and turn it
# on (Ubuntu's session turns Ubuntu Dock on by itself), then set it up.
dock_setup() {
    local pkg new=false
    if ! dock_present; then
        pkg=$(dock_pkg)
        if [ -z "$PM" ] || ! pkg_available "$pkg"; then
            echo "TODO: There is no Dash to Dock package for this system. Install it from https://extensions.gnome.org/extension/307/dash-to-dock/ and run install.sh again."
            return 1
        fi
        pkg_install_recorded "$pkg" || return 1
        extension_installed "$DOCK_UUID" || { echo "Dash to Dock is not where GNOME looks for it"; return 1; }
        new=true
    fi
    if ! extension_installed "$UBUNTU_DOCK_UUID" && enable_extension "$DOCK_UUID"; then
        record enabled "$DOCK_UUID"
        echo "Enabled Dash to Dock"
    fi
    dock_set dock-position LEFT &&
        dock_set dock-fixed false &&
        dock_set intellihide true &&
        dock_set intellihide-mode ALL_WINDOWS &&
        dock_set autohide true &&
        dock_set show-apps-at-top true || { echo "Could not change the dock's settings"; return 1; }
    echo "Put the dock on the left, hiding when windows need the room"
    # The hidden dock comes back when the pointer pushes against the screen
    # edge, and that push is measured from relative motion. A virtual machine's
    # pointer is an absolute tablet that stops at the edge without pushing, so
    # there the dock would never come back: show it when the pointer touches
    # the edge instead.
    if command -v systemd-detect-virt >/dev/null && systemd-detect-virt --vm --quiet &&
        [ "$(dock_gsettings get require-pressure-to-show 2>/dev/null)" = "true" ] &&
        dock_set require-pressure-to-show false 2>/dev/null; then
        echo "Made the dock show when the pointer touches the edge, as a virtual machine's pointer cannot push against it"
    fi
    if $new; then echo "The dock appears after you log out and back in."; fi
}
