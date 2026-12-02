#!/usr/bin/env bash
# Software from the distribution's packages (terminal apps, editors,
# browsers), Ghostty and Starship where they aren't packaged, the Nerd Font
# and the opt-in Ubuntu Sans font,
# Ghostty as the default terminal, and Ondara's themes and wallpapers.
# Each install_* or *_setup function is one installer step: it prints to the
# log and returns its own failures (see step in lib/tui.sh).

# Starship's installer puts it in ~/.local/bin; let this run find it too.
export PATH="$HOME/.local/bin:$PATH"

# The distribution package for an item, when it has one. vim is vim-enhanced on Fedora.
distro_pkg() {
    case "$1" in
        vim) if [ "$PM" = dnf ]; then echo vim-enhanced; else echo vim; fi ;;
        btop|htop|git|neovim|starship|ghostty|chromium) echo "$1" ;;
        *) return 1 ;;
    esac
}

# Install the distribution packages, recording the new ones. The items whose
# package this system doesn't have go in PKG_FALLBACK, for their own steps.
PKG_FALLBACK=()
install_packages() {
    local key pkg pkgs=()
    PKG_FALLBACK=()
    for key in "$@"; do
        if pkg=$(distro_pkg "$key") && pkg_available "$pkg"; then pkgs+=("$pkg")
        else PKG_FALLBACK+=("$key"); fi
    done
    [ ${#pkgs[@]} -eq 0 ] || pkg_install_recorded "${pkgs[@]}"
}

# ---- Ghostty ----
# Debian and Ubuntu don't package Ghostty. ghostty.org points them at the
# community .deb builds from mkasberg/ghostty-ubuntu, whose installer picks the
# build for this release and architecture. It downloads into the current
# directory, so it runs from a temporary one. Elsewhere, the Ghostty snap.
install_ghostty_deb() {
    local tmp status=0
    tmp=$(mktemp -d) || return 1
    (
        cd "$tmp" &&
        download https://raw.githubusercontent.com/mkasberg/ghostty-ubuntu/HEAD/install.sh install-ghostty.sh &&
        bash install-ghostty.sh
    ) || status=$?
    rm -rf "$tmp"
    return $status
}

install_ghostty() {
    local new
    new=$(pkgs_missing ghostty)
    if [ "$PM" = apt-get ] && install_ghostty_deb; then
        # shellcheck disable=SC2086
        record_pkgs $new
    elif command -v snap >/dev/null; then
        snap_install ghostty --classic
    else
        echo "TODO: Install Ghostty, the terminal Super+Enter opens: https://ghostty.org/docs/install/binary"
        return 1
    fi
}

# ---- Starship, from its own installer into ~/.local/bin ----
install_starship() {
    local had=false
    [ -e "$HOME/.local/bin/starship" ] && had=true
    mkdir -p "$HOME/.local/bin"
    download https://starship.rs/install.sh "$HOME/.local/bin/.starship-install.sh" || return 1
    sh "$HOME/.local/bin/.starship-install.sh" -y -b "$HOME/.local/bin"
    local status=$?
    rm -f "$HOME/.local/bin/.starship-install.sh"
    if ! $had && [ -x "$HOME/.local/bin/starship" ]; then record file "$HOME/.local/bin/starship"; fi
    return $status
}

# ---- JetBrainsMono Nerd Font ----
# Ghostty's font (12pt, set in its config), the top bar's and the Super
# menu's font, and the icons in Starship's prompt. Goes in ~/.local/share/fonts.
NERDFONT_URL=https://github.com/ryanoasis/nerd-fonts/releases/download/v3.5.1/JetBrainsMono.tar.xz
NERDFONT_SHA256=04d5e8f903693f9dd13e16f867e994834e681eb3c72c0d337a770dcda09010cf
NERDFONT_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/fonts/ondara-jetbrainsmono-nerd"

# fc-list matches the family itself: piping its output into grep -q would
# fail under pipefail, as fc-list dies of SIGPIPE when grep stops reading early.
font_present() { [[ -n "$(fc-list 'JetBrainsMono Nerd Font' family 2>/dev/null)" ]]; }

install_font() {
    python3 - "$NERDFONT_URL" "$NERDFONT_SHA256" "$NERDFONT_DIR" <<'PY' || return 1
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
    fc-cache -f "$NERDFONT_DIR" >/dev/null 2>&1 || true
    echo "Installed JetBrainsMono Nerd Font to $NERDFONT_DIR"
}

# ---- Ubuntu Sans font (opt-in) ----
# Canonical's Ubuntu Sans, the font Ubuntu itself uses, for GNOME's interface,
# document and window-title fonts. The places that use the Nerd Font (Ghostty,
# the top bar, the Super menu) and GNOME's monospace font keep theirs. Debian
# packages it only in non-free, so it comes from Canonical's GitHub release,
# into ~/.local/share/fonts like the Nerd Font.
UBUNTUFONT_URL=https://github.com/canonical/Ubuntu-Sans-fonts/releases/download/v1.006/UbuntuSans-fonts-1.006.zip
UBUNTUFONT_SHA256=20aa7af47beaa6d64327782f7bf60df375edeedbdee2fe407e0bf9721890fb83
UBUNTUFONT_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/fonts/ondara-ubuntu-sans"

ubuntu_font_installed() { [[ -n "$(fc-list 'Ubuntu Sans' family 2>/dev/null)" ]]; }

# Installed, and GNOME's fonts set to it already.
ubuntu_font_present() {
    ubuntu_font_installed || return 1
    [[ "$(gsettings get org.gnome.desktop.interface font-name 2>/dev/null)" == "'Ubuntu Sans "* ]] &&
        [[ "$(gsettings get org.gnome.desktop.interface document-font-name 2>/dev/null)" == "'Ubuntu Sans "* ]] &&
        [[ "$(gsettings get org.gnome.desktop.wm.preferences titlebar-font 2>/dev/null)" == "'Ubuntu Sans "* ]]
}

install_ubuntu_font() {
    python3 - "$UBUNTUFONT_URL" "$UBUNTUFONT_SHA256" "$UBUNTUFONT_DIR" <<'PY' || return 1
import hashlib, io, os, sys, urllib.request, zipfile
url, sha, dest = sys.argv[1:]
data = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "ondara-install"}), timeout=120).read()
if hashlib.sha256(data).hexdigest() != sha:
    sys.exit("Ubuntu Sans: checksum mismatch")
os.makedirs(dest, exist_ok=True)
# The two variable fonts (upright and italic) carry every weight and width.
with zipfile.ZipFile(io.BytesIO(data)) as archive:
    for member in archive.namelist():
        parts = member.split("/")
        name = parts[-1]
        if "__MACOSX" in parts or name.startswith("."):
            continue
        if (len(parts) > 1 and parts[-2] == "variable" and name.endswith(".ttf")) or name == "LICENCE.txt":
            with open(os.path.join(dest, name), "wb") as out:
                out.write(archive.read(member))
PY
    fc-cache -f "$UBUNTUFONT_DIR" >/dev/null 2>&1 || true
    echo "Installed Ubuntu Sans to $UBUNTUFONT_DIR"
}

# The font, if it isn't here, then GNOME's interface, document and titlebar
# fonts set to it (recorded, so uninstall.sh puts back what you had).
ubuntu_font_setup() {
    if ! ubuntu_font_installed; then install_ubuntu_font || return 1; fi
    ubuntu_font_installed || { echo "Ubuntu Sans is still missing after installing it"; return 1; }
    python3 app-themes/apply.py --defaults ubuntu-font
}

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
            echo "Could not make $path the system's $name"
            return 1
        fi
    fi
}

# Ghostty's Nerd Font at 12pt, its blur and transparency (each unless its config
# sets its own), Ghostty as the default terminal (xdg-terminals.list, GNOME's
# setting and x-terminal-emulator), and pinned to the dock.
ghostty_setup() {
    have_any ghostty || { echo "Ghostty is not installed"; return 1; }
    python3 app-themes/apply.py --defaults ghostty || return 1
    prefer_alternative x-terminal-emulator '/ghostty$' "Ghostty the default terminal"
}

# ---- Themes and wallpapers ----

# Copy the bundled wallpapers into ~/.local/share/ondara/backgrounds/<theme>/.
# Files already there are left alone, so images the user added or replaced stay.
# A renamed theme's folder moves to its new name first (RENAMED_THEMES in
# src/core/menu/palette.ts), so images the user added there come along.
BG_DEST="${XDG_DATA_HOME:-$HOME/.local/share}/ondara/backgrounds"
copy_wallpapers() {
    local src rel added=0 pair
    [ -d backgrounds ] || return 0
    for pair in mr-robot:night-shift solaris:solaris-dark sora:glacier; do
        if [ -d "$BG_DEST/${pair%%:*}" ] && [ ! -e "$BG_DEST/${pair#*:}" ]; then
            mv "$BG_DEST/${pair%%:*}" "$BG_DEST/${pair#*:}" || return 1
        fi
    done
    while IFS= read -r -d '' src; do
        rel=${src#backgrounds/}
        [ -e "$BG_DEST/$rel" ] && continue
        mkdir -p "$BG_DEST/$(dirname "$rel")" || return 1
        cp "$src" "$BG_DEST/$rel" && added=$((added + 1))
    done < <(find backgrounds -type f -print0)
    echo "Added $added theme wallpapers to $BG_DEST"
}

# The theme picked in the Super menu, or nothing.
current_theme() {
    local theme
    [ -f "$DEST/schemas/gschemas.compiled" ] || return 1
    theme=$(gsettings --schemadir "$DEST/schemas" get org.gnome.shell.extensions.ondara theme 2>/dev/null) || return 1
    theme=${theme#\'}; theme=${theme%\'}
    [ -n "$theme" ] && echo "$theme"
}

# Wallpapers; btop's transparent background, GNOME Terminal's font and
# transparency to match Ghostty, GNOME's own fonts back; and the theme you
# picked applied to every app installed now (the extension does that itself
# for an imported Omarchy theme, at next login).
themes_setup() {
    local theme
    copy_wallpapers || return 1
    python3 app-themes/apply.py --defaults apps || return 1
    if theme=$(current_theme) && [ -f "$DEST/app-themes/$theme/label" ]; then
        echo "Applying the $theme theme to the apps installed now"
        python3 "$DEST/app-themes/apply.py" "$theme" || return 1
    fi
}

# Square corners for GTK and libadwaita windows, in a marked block in
# ~/.config/gtk-4.0/gtk.css and gtk-3.0/gtk.css, so they meet the focus border.
corners_present() {
    local config="${XDG_CONFIG_HOME:-$HOME/.config}"
    grep -qF '/* >>> ondara' "$config/gtk-4.0/gtk.css" 2>/dev/null &&
        grep -qF '/* >>> ondara' "$config/gtk-3.0/gtk.css" 2>/dev/null
}

corners_setup() {
    python3 app-themes/apply.py --defaults corners
}

# Starship's prompt turned on in ~/.bashrc, in the Ondara theme's colors.
starship_setup() {
    command -v starship >/dev/null || { echo "Starship is not installed"; return 1; }
    python3 app-themes/apply.py --defaults starship
}
