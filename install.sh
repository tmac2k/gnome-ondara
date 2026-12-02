#!/usr/bin/env bash
# Build Ondara (installing Node.js first if you agree), install it into the
# user's extensions directory, and turn off other tiling extensions that fight
# Ondara over windows and Super+arrow keys.
#
#   ./install.sh                           build, install (or update), disable conflicting extensions
#   ./install.sh --keep-other-tilers       don't disable other extensions
#   ./install.sh --yes                     answer yes to the Node.js and app install prompts
#   ./install.sh --skip-apps               don't install Ghostty, Chrome, Chromium, Dash to Dock or the Nerd Font, or offer htop, btop, vim, nvim, Starship
set -euo pipefail
cd "$(dirname "$0")"

KEEP_OTHERS=false
ASSUME_YES=false
SKIP_APPS=false
for arg in "$@"; do
    case "$arg" in
        --keep-other-tilers) KEEP_OTHERS=true ;;
        --skip-apps) SKIP_APPS=true ;;
        -y|--yes) ASSUME_YES=true ;;
        *) echo "Unknown option: $arg" >&2; exit 2 ;;
    esac
done

PM=""
for candidate in apt-get dnf pacman zypper; do
    if command -v "$candidate" >/dev/null; then PM=$candidate; break; fi
done

# ---- Record of what this script installs ----
# uninstall.sh removes only the software listed here, so anything that was
# already on the machine stays. One tab-separated line per item:
#   pkg <package manager> <package>    snap <name>    file <path>
#   ext <uuid>        a conflicting extension this script disabled
#   enabled <uuid>    an extension this script enabled
#   alt <name> <auto or the path chosen before> <path>    an alternative this script pointed at <path>
MANIFEST="${XDG_STATE_HOME:-$HOME/.local/state}/ondara/installed"
# Settings this script and the extension change go, with what each held before,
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

# Install a snap, recording it unless it was already there.
snap_install() {
    local had=false
    if snap list "$1" >/dev/null 2>&1; then had=true; fi
    sudo snap install "$@" || return 1
    if ! $had; then record snap "$1"; fi
}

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
        [yY]|[yY][eE][sS])
            new=$(pkgs_missing nodejs npm)
            $cmd || true
            record_pkgs $new ;;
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

# ---- Terminal apps Ondara themes ----
# Ghostty is what Super+Enter opens, so it is always installed when missing.
# The rest are offered. Distro packages come first; Starship and Ghostty
# aren't packaged everywhere, so they fall back to Starship's own installer
# (into ~/.local/bin), and to the community Ghostty .deb on Debian and Ubuntu
# or else the Ghostty snap.

# command:package for each package manager. vim is vim-enhanced on Fedora.
apps_for() {
    case "$1" in
        dnf) echo "htop:htop btop:btop vim:vim-enhanced nvim:neovim starship:starship ghostty:ghostty" ;;
        *)   echo "htop:htop btop:btop vim:vim nvim:neovim starship:starship ghostty:ghostty" ;;
    esac
}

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
        apt-get) sudo apt-get install -y "$@" ;;
        dnf) sudo dnf install -y "$@" ;;
        pacman) sudo pacman -S --needed "$@" ;;
        zypper) sudo zypper install -y "$@" ;;
    esac
}

# Debian and Ubuntu don't package Ghostty. ghostty.org points them at the
# community .deb builds from mkasberg/ghostty-ubuntu, whose installer picks the
# build for this release and architecture. It downloads into the current
# directory, so it runs from a temporary one.
install_ghostty_deb() {
    local tmp status=0
    tmp=$(mktemp -d) || return 1
    (
        cd "$tmp" &&
        curl -fsSL -o install-ghostty.sh https://raw.githubusercontent.com/mkasberg/ghostty-ubuntu/HEAD/install.sh &&
        bash install-ghostty.sh
    ) || status=$?
    rm -rf "$tmp"
    return $status
}

confirm() {
    local answer
    if $ASSUME_YES; then return 0; fi
    [ -t 0 ] || return 1
    read -r -p "$1 [y/N] " answer
    case "$answer" in [yY]|[yY][eE][sS]) return 0 ;; *) return 1 ;; esac
}

# Starship's installer puts it in ~/.local/bin; let this run find it too.
export PATH="$HOME/.local/bin:$PATH"

if ! $SKIP_APPS; then
    missing=() packages=() fallback=()
    for entry in $(apps_for "$PM"); do
        app=${entry%%:*} pkg=${entry#*:}
        command -v "$app" >/dev/null && continue
        missing+=("$app")
        if pkg_available "$pkg"; then packages+=("$pkg"); else fallback+=("$app"); fi
    done

    # Ghostty first, without asking: Ondara's Super+Enter needs it.
    install_now=false
    if [[ " ${missing[*]} " == *" ghostty "* ]]; then
        echo "Installing Ghostty, the terminal Super+Enter opens..."
        install_now=true
        optional=()
        for app in "${missing[@]}"; do [ "$app" = ghostty ] || optional+=("$app"); done
        if [ ${#optional[@]} -gt 0 ]; then
            echo "Ondara also themes these apps, which aren't installed: ${optional[*]}"
            if ! confirm "Install them too?"; then
                echo "Skipping them. Install them yourself, or run this script again with --yes."
                kept=()
                for pkg in "${packages[@]}"; do [ "$pkg" != ghostty ] || kept+=("$pkg"); done
                packages=("${kept[@]}")
                kept=()
                for app in "${fallback[@]}"; do [ "$app" != ghostty ] || kept+=("$app"); done
                fallback=("${kept[@]}")
            fi
        fi
    elif [ ${#missing[@]} -gt 0 ]; then
        echo "Ondara themes these apps, which aren't installed: ${missing[*]}"
        if confirm "Install them now?"; then
            install_now=true
        else
            echo "Skipping them. Install them yourself, or run this script again with --yes."
        fi
    fi

    if $install_now; then
        if [ ${#packages[@]} -gt 0 ]; then
            new=$(pkgs_missing "${packages[@]}")
            pkg_install "${packages[@]}" ||
                echo "Warning: could not install ${packages[*]}" >&2
            record_pkgs $new
        fi
        for app in "${fallback[@]}"; do
            case "$app" in
                starship)
                    if command -v curl >/dev/null; then
                        mkdir -p "$HOME/.local/bin"
                        had_starship=false
                        if [ -e "$HOME/.local/bin/starship" ]; then had_starship=true; fi
                        curl -fsSL https://starship.rs/install.sh | sh -s -- -y -b "$HOME/.local/bin" ||
                            echo "Warning: could not install Starship" >&2
                        if ! $had_starship && [ -x "$HOME/.local/bin/starship" ]; then
                            record file "$HOME/.local/bin/starship"
                        fi
                    else
                        echo "Warning: install curl to get Starship, or see https://starship.rs" >&2
                    fi ;;
                ghostty)
                    new=$(pkgs_missing ghostty)
                    if [ "$PM" = apt-get ] && command -v curl >/dev/null && install_ghostty_deb; then
                        record_pkgs $new
                    elif command -v snap >/dev/null; then
                        snap_install ghostty --classic ||
                            echo "Warning: could not install Ghostty" >&2
                    else
                        echo "Warning: could not install Ghostty; see https://ghostty.org/docs/install/binary" >&2
                    fi ;;
                *) echo "Warning: no package for $app; install it yourself" >&2 ;;
            esac
        done
    fi
    command -v ghostty >/dev/null || [ -x /snap/bin/ghostty ] ||
        echo "Warning: Ghostty is still missing, so Super+Enter won't open a terminal. See https://ghostty.org/docs/install/binary" >&2
fi

# ---- Web browsers ----
# Google Chrome and Chromium, each installed when missing.
# Chromium: the distro package (Debian, Fedora, Arch, openSUSE), or the snap
#   where the distro only ships that (Ubuntu).
# Chrome: Google's .deb or .rpm, which also adds Google's repository so system
#   updates keep it current; on Arch, the AUR package (through paru or yay
#   when present, otherwise makepkg). Google builds Chrome for x86_64 only.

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

install_chromium() {
    local new
    if pkg_available chromium; then
        new=$(pkgs_missing chromium)
        if pkg_install chromium; then
            record_pkgs $new
            return 0
        fi
    fi
    if command -v snap >/dev/null; then
        snap_install chromium && return 0
    fi
    return 1
}

install_chrome() {
    local tmp status=1 helper new
    [ "$(uname -m)" = x86_64 ] || { echo "Warning: Google Chrome is only built for x86_64" >&2; return 1; }
    case "$PM" in
        pacman) new=$(pkgs_missing google-chrome git base-devel) ;;
        *) new=$(pkgs_missing google-chrome-stable) ;;
    esac
    tmp=$(mktemp -d)
    chmod 755 "$tmp"   # apt reads local .debs as its unprivileged _apt user
    case "$PM" in
        apt-get)
            download https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb "$tmp/google-chrome.deb" &&
                pkg_install "$tmp/google-chrome.deb" && status=0 ;;
        dnf|zypper)
            # Trust Google's signing key first so the package's signature is checked.
            download https://dl.google.com/linux/linux_signing_key.pub "$tmp/google.pub" &&
                sudo rpm --import "$tmp/google.pub" &&
                download https://dl.google.com/linux/direct/google-chrome-stable_current_x86_64.rpm "$tmp/google-chrome.rpm" &&
                pkg_install "$tmp/google-chrome.rpm" && status=0 ;;
        pacman)
            helper=""
            command -v yay >/dev/null && helper=yay
            command -v paru >/dev/null && helper=paru
            if [ -n "$helper" ]; then
                "$helper" -S --needed --noconfirm google-chrome && status=0
            else
                sudo pacman -S --needed --noconfirm git base-devel &&
                    git clone --depth 1 https://aur.archlinux.org/google-chrome.git "$tmp/google-chrome" &&
                    (cd "$tmp/google-chrome" && makepkg -si --needed --noconfirm) && status=0
            fi ;;
    esac
    rm -rf "$tmp"
    record_pkgs $new
    return $status
}

if ! $SKIP_APPS; then
    if ! have_any chromium chromium-browser; then
        echo "Installing Chromium..."
        install_chromium || echo "Warning: could not install Chromium; install it with your package manager" >&2
    fi
    if ! have_any google-chrome-stable google-chrome; then
        echo "Installing Google Chrome..."
        install_chrome || echo "Warning: could not install Google Chrome; see https://www.google.com/chrome/" >&2
    fi
fi

# ---- JetBrainsMono Nerd Font ----
# Ghostty's font (12pt, set in its config below), the top bar's and the Super
# menu's font, and the icons in Starship's prompt. Goes in ~/.local/share/fonts; skipped when it's already installed.
NERDFONT_URL=https://github.com/ryanoasis/nerd-fonts/releases/download/v3.5.1/JetBrainsMono.tar.xz
NERDFONT_SHA256=04d5e8f903693f9dd13e16f867e994834e681eb3c72c0d337a770dcda09010cf
NERDFONT_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/fonts/ondara-jetbrainsmono-nerd"
if ! $SKIP_APPS && ! fc-list 2>/dev/null | grep -q 'JetBrainsMono Nerd Font'; then
    echo "Installing JetBrainsMono Nerd Font..."
    if python3 - "$NERDFONT_URL" "$NERDFONT_SHA256" "$NERDFONT_DIR" <<'PY'
import hashlib, io, os, sys, tarfile, urllib.request
url, sha, dest = sys.argv[1:]
data = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "ondara-install"}), timeout=120).read()
if hashlib.sha256(data).hexdigest() != sha:
    sys.exit("JetBrainsMono Nerd Font: checksum mismatch")
os.makedirs(dest, exist_ok=True)
with tarfile.open(fileobj=io.BytesIO(data), mode="r:xz") as archive:
    for member in archive.getmembers():
        name = os.path.basename(member.name)
        if member.isfile() and name.endswith((".ttf", ".txt", ".md")) and not name.startswith("."):
            with open(os.path.join(dest, name), "wb") as out:
                out.write(archive.extractfile(member).read())
PY
    then
        fc-cache -f "$NERDFONT_DIR" >/dev/null 2>&1 || true
        echo "Installed JetBrainsMono Nerd Font to $NERDFONT_DIR"
    else
        echo "Warning: could not install JetBrainsMono Nerd Font; Ghostty keeps its built-in JetBrains Mono" >&2
    fi
fi

# ---- App defaults ----
# Give Ghostty the Nerd Font at 12pt, a 20px background blur and Ondara's
# transparency, each unless its config sets its own, give GNOME
# Terminal Ghostty's font and transparency, give btop a transparent background,
# point Starship's prompt colors at the Ondara theme from ~/.bashrc, and give
# GNOME back its own fonts where an older version set the Nerd Font. Also make
# Ghostty the default terminal: first in ~/.config/xdg-terminals.list and
# GNOME's default-terminal setting, and pin it to the dock. And make Chromium the default browser, in
# ~/.config/mimeapps.list, and put it first in the dock.
python3 app-themes/apply.py --defaults ||
    echo "Warning: could not set up Ghostty's, GNOME Terminal's or btop's transparency, Starship's colors, GNOME's fonts, the default terminal or the default browser" >&2

# ---- Default terminal and browser, system-wide ----
# On Debian and Ubuntu the x-terminal-emulator command is the default terminal
# and x-www-browser (gnome-www-browser for GNOME) the default browser. Ghostty's
# and Chromium's packages register themselves as choices for them. Pick them,
# once: the record keeps what was chosen before for uninstall.sh, and a later
# change of yours (sudo update-alternatives --config x-terminal-emulator) stays.
#   prefer_alternative <name> <pattern its path matches> <what it becomes>
prefer_alternative() {
    local name=$1 pattern=$2 label=$3 query path before mode
    command -v update-alternatives >/dev/null || return 0
    if grep -q $'^alt\t'"$name"$'\t' "$MANIFEST" 2>/dev/null; then return 0; fi
    query=$(LC_ALL=C update-alternatives --query "$name" 2>/dev/null || true)
    path=$(awk -v pattern="$pattern" '$1 == "Alternative:" && $2 ~ pattern {print $2; exit}' <<< "$query")
    before=$(awk '$1 == "Value:" {print $2; exit}' <<< "$query")
    if grep -q '^Status: auto' <<< "$query"; then mode=auto; else mode=$before; fi
    if [ -n "$path" ] && [ "$before" != "$path" ]; then
        if sudo update-alternatives --set "$name" "$path" >/dev/null; then
            record alt "$name" "$mode" "$path"
            echo "Made $label ($name)"
        else
            echo "Warning: could not make $path the system's $name" >&2
        fi
    fi
}
prefer_alternative x-terminal-emulator '/ghostty$' "Ghostty the default terminal"
prefer_alternative x-www-browser '/chromium(-browser)?$' "Chromium the default browser"
prefer_alternative gnome-www-browser '/chromium(-browser)?$' "Chromium the default browser"

# ---- Theme wallpapers ----
# Copy the bundled wallpapers into ~/.local/share/ondara/backgrounds/<theme>/.
# Files already there are left alone, so images the user added or replaced stay.
BG_DEST="${XDG_DATA_HOME:-$HOME/.local/share}/ondara/backgrounds"
if [ -d backgrounds ]; then
    added=0
    while IFS= read -r -d '' src; do
        rel=${src#backgrounds/}
        [ -e "$BG_DEST/$rel" ] && continue
        mkdir -p "$BG_DEST/$(dirname "$rel")"
        cp "$src" "$BG_DEST/$rel" && added=$((added + 1))
    done < <(find backgrounds -type f -print0)
    if [ "$added" -gt 0 ]; then
        echo "Added $added theme wallpapers to $BG_DEST"
    fi
fi

# ---- Dock ----
# A dock on the left that hides itself the way Ubuntu's does with "Auto-hide
# the Dock" on: it shows while the desktop has room for it and slides away
# when a window reaches it. Ubuntu Dock and Dash to Dock share the
# dash-to-dock schema. It is either system-wide (Ubuntu, the Debian and Fedora
# packages) or inside a Dash to Dock installed from extensions.gnome.org,
# which needs --schemadir.
DOCK_SCHEMA=org.gnome.shell.extensions.dash-to-dock
DOCK_UUID=dash-to-dock@micxgx.gmail.com
UBUNTU_DOCK_UUID=ubuntu-dock@ubuntu.com
DATA_ROOTS=("${XDG_DATA_HOME:-$HOME/.local/share}" /usr/local/share /usr/share)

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
# Fails when the extension was already there or the list can't be written.
enable_extension() {
    local now new
    now=$(gsettings get org.gnome.shell enabled-extensions 2>/dev/null || echo "@as []")
    grep -qF "'$1'" <<< "$now" && return 1
    new=$(python3 - "$now" "$1" <<'PY'
import ast, sys
raw, uuid = sys.argv[1], sys.argv[2]
items = ast.literal_eval(raw.removeprefix('@as ').strip() or '[]')
print(repr([*items, uuid]))
PY
)
    gsettings set org.gnome.shell enabled-extensions "$new" 2>/dev/null
}

# Stock GNOME (Debian, Fedora) has no dock: install Dash to Dock. Ubuntu
# already has Ubuntu Dock.
DOCK_NEW=false
if ! $SKIP_APPS && ! extension_installed "$UBUNTU_DOCK_UUID" && ! extension_installed "$DOCK_UUID"; then
    PM=""
    for candidate in apt-get dnf pacman zypper; do
        if command -v "$candidate" >/dev/null; then PM=$candidate; break; fi
    done
    case "$PM" in
        apt-get) dock_pkg=gnome-shell-extension-dashtodock ;;
        *) dock_pkg=gnome-shell-extension-dash-to-dock ;;
    esac
    if [ -n "$PM" ] && pkg_available "$dock_pkg"; then
        echo "Installing Dash to Dock, the dock Ondara sets up..."
        new=$(pkgs_missing "$dock_pkg")
        if pkg_install "$dock_pkg" && extension_installed "$DOCK_UUID"; then
            DOCK_NEW=true
        else
            echo "Warning: could not install Dash to Dock ($dock_pkg)" >&2
        fi
        record_pkgs $new
    else
        echo "Warning: no Dash to Dock package for this system, so there is no dock to set up." >&2
        echo "  Install it from https://extensions.gnome.org/extension/307/dash-to-dock/ and run this script again." >&2
    fi
fi

# Ubuntu's session turns Ubuntu Dock on by itself; Dash to Dock needs enabling.
if ! extension_installed "$UBUNTU_DOCK_UUID" && extension_installed "$DOCK_UUID"; then
    if enable_extension "$DOCK_UUID"; then
        record enabled "$DOCK_UUID"
        echo "Enabled Dash to Dock"
    fi
fi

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
dock_setup() {
    dock_set dock-position LEFT &&
        dock_set dock-fixed false &&
        dock_set intellihide true &&
        dock_set intellihide-mode ALL_WINDOWS &&
        dock_set autohide true &&
        dock_set show-apps-at-top true
}
if dock_setup 2>/dev/null; then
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
    if $DOCK_NEW; then
        echo "Log out and back in for the dock to appear."
    fi
elif extension_installed "$DOCK_UUID" || extension_installed "$UBUNTU_DOCK_UUID"; then
    echo "Warning: could not change the dock's settings" >&2
fi

# Make sure Ondara is in GNOME's enabled list.
if enable_extension "$UUID"; then
    echo "Enabled $UUID"
fi

# After GNOME Shell crashes, gnome-session turns every user extension off with
# this switch and never turns it back on, so Ondara would stay dead no matter
# how often it is reinstalled.
if [ "$(gsettings get org.gnome.shell disable-user-extensions 2>/dev/null)" = "true" ]; then
    if gsettings set org.gnome.shell disable-user-extensions false 2>/dev/null; then
        echo "Turned user extensions back on (GNOME had switched them all off after a shell crash)"
    else
        echo "Warning: GNOME has all user extensions switched off; turn them on in the Extensions app." >&2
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
            record ext "$uuid"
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
