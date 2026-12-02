#!/usr/bin/env bash
# The package manager, and the record of what install.sh installed. Shared by
# install.sh and the installers in lib/components/.

PM=""
for candidate in apt-get dnf pacman zypper; do
    if command -v "$candidate" >/dev/null; then PM=$candidate; break; fi
done
unset candidate

# ---- Record of what install.sh installs ----
# uninstall.sh removes only the software listed here, so anything that was
# already on the machine stays. One tab-separated line per item:
#   pkg <package manager> <package>    snap <name>    file <path>
#   repo <path>       a package source (or its signing key) install.sh added, outside $HOME
#   ext <uuid>        a conflicting extension this script disabled
#   enabled <uuid>    an extension this script enabled
#   alt <name> <auto or the path chosen before> <path>    an alternative this script pointed at <path>
MANIFEST="${XDG_STATE_HOME:-$HOME/.local/state}/ondara/installed"
# Settings install.sh and the extension change go, with what each held before,
# in originals.json and originals-shell.json next to it.

record() {
    local line
    line=$(printf '%s\t' "$@")
    line=${line%$'\t'}
    mkdir -p "$(dirname "$MANIFEST")"
    grep -qxF -- "$line" "$MANIFEST" 2>/dev/null || printf '%s\n' "$line" >> "$MANIFEST"
}

# The installed package that is, or provides, $1. Fedora's npm is nodejs-npm.
pkg_name() {
    case "$PM" in
        apt-get) [ "$(dpkg-query -W -f='${db:Status-Status}' "$1" 2>/dev/null)" = installed ] && echo "$1" ;;
        dnf|zypper) rpm -q --whatprovides "$1" --qf '%{NAME}\n' 2>/dev/null | head -n 1 ;;
        pacman) pacman -Qq "$1" 2>/dev/null | head -n 1 ;;
        *) return 1 ;;
    esac
}

# Print the packages among "$@" that aren't installed. Call it before an
# install, then hand its output to record_pkgs afterwards.
pkgs_missing() {
    local p
    for p in "$@"; do
        [ -n "$(pkg_name "$p" || true)" ] || echo "$p"
    done
}

record_pkgs() {
    local p name
    for p in "$@"; do
        name=$(pkg_name "$p" || true)
        if [ -n "$name" ]; then record pkg "$PM" "$name"; fi
    done
}

# Whether the package manager can install $1.
pkg_available() {
    case "$PM" in
        apt-get) apt-cache policy "$1" 2>/dev/null | grep 'Candidate:' | grep -qv '(none)' ;;
        dnf) dnf -q info "$1" >/dev/null 2>&1 ;;
        pacman) pacman -Si "$1" >/dev/null 2>&1 ;;
        zypper) zypper -q search -x "$1" >/dev/null 2>&1 ;;
        *) return 1 ;;
    esac
}

pkg_install() {
    case "$PM" in
        apt-get) sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y "$@" ;;
        dnf) sudo dnf install -y "$@" ;;
        pacman) sudo pacman -S --needed --noconfirm "$@" ;;
        zypper) sudo zypper --non-interactive install "$@" ;;
        *) echo "No supported package manager (apt-get, dnf, pacman or zypper)" >&2; return 1 ;;
    esac
}

# Refresh the package lists, after adding a package source.
pkg_refresh() {
    case "$PM" in
        apt-get) sudo apt-get update ;;
        dnf) sudo dnf makecache ;;
        zypper) sudo zypper --non-interactive --gpg-auto-import-keys refresh ;;
        pacman) sudo pacman -Sy ;;
    esac
}

# Install packages, recording the ones that weren't there before.
pkg_install_recorded() {
    local new status=0
    new=$(pkgs_missing "$@")
    pkg_install "$@" || status=$?
    # shellcheck disable=SC2086
    record_pkgs $new
    return $status
}

# Install a snap, recording it unless it was already there.
snap_install() {
    local had=false
    if snap list "$1" >/dev/null 2>&1; then had=true; fi
    sudo snap install "$@" || return 1
    if ! $had; then record snap "$1"; fi
}

# A package from the AUR, through paru or yay when present, otherwise makepkg.
# Records the package and the build tools it brought.
aur_install() {
    local pkg=$1 helper="" tmp status=1 new
    new=$(pkgs_missing "$pkg" git base-devel)
    command -v yay >/dev/null && helper=yay
    command -v paru >/dev/null && helper=paru
    if [ -n "$helper" ]; then
        "$helper" -S --needed --noconfirm "$pkg" && status=0
    else
        tmp=$(mktemp -d)
        sudo pacman -S --needed --noconfirm git base-devel &&
            git clone --depth 1 "https://aur.archlinux.org/$pkg.git" "$tmp/$pkg" &&
            (cd "$tmp/$pkg" && makepkg -si --needed --noconfirm) && status=0
        rm -rf "$tmp"
    fi
    # shellcheck disable=SC2086
    record_pkgs $new
    return $status
}

# Write a root-owned file (a package source), recording it when it is new.
# <path> <mode>, with the content on stdin.
put_repo_file() {
    local path=$1 mode=$2 had=false
    if sudo test -e "$path"; then had=true; fi
    sudo install -D -m "$mode" /dev/stdin "$path" || return 1
    if ! $had; then record repo "$path"; fi
}

# A command on PATH, or the snap of that name.
have_any() {
    local c
    for c in "$@"; do
        if command -v "$c" >/dev/null || [ -x "/snap/bin/$c" ]; then return 0; fi
    done
    return 1
}

download() {
    if command -v curl >/dev/null; then curl -fsSL -o "$2" "$1"
    elif command -v wget >/dev/null; then wget -qO "$2" "$1"
    else python3 -c 'import sys, urllib.request; urllib.request.urlretrieve(sys.argv[1], sys.argv[2])' "$1" "$2"
    fi
}
