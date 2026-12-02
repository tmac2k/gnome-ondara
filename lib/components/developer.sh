#!/usr/bin/env bash
# Developer tools. git, Vim and Neovim come from the distribution's packages
# (install_packages in apps.sh); Ondara's theme reaches Vim and Neovim as a
# colorscheme. VS Code comes from Microsoft's package repository, which keeps
# it updated with the rest of the system:
#   apt-get       packages.microsoft.com/repos/code, signed with Microsoft's key
#   dnf, zypper   packages.microsoft.com/yumrepos/vscode
#   pacman        visual-studio-code-bin from the AUR (Arch's own "code" is
#                 Code - OSS, which keeps its settings elsewhere)
#   otherwise     the code snap
# A package source this adds is recorded, so uninstall.sh removes it with
# VS Code.

MS_KEY_URL=https://packages.microsoft.com/keys/microsoft.asc
VSCODE_APT_KEY=/usr/share/keyrings/ondara-microsoft-vscode.asc

vscode_present() { have_any code; }

vscode_apt_repo() {
    local tmp arch
    arch=$(dpkg --print-architecture)
    case "$arch" in amd64|arm64|armhf) ;; *) echo "VS Code is not built for $arch"; return 1 ;; esac
    tmp=$(mktemp) || return 1
    download "$MS_KEY_URL" "$tmp" && put_repo_file "$VSCODE_APT_KEY" 644 < "$tmp"
    local status=$?
    rm -f "$tmp"
    [ $status -eq 0 ] || return 1
    printf 'Types: deb\nURIs: https://packages.microsoft.com/repos/code\nSuites: stable\nComponents: main\nArchitectures: %s\nSigned-By: %s\n' \
        "$arch" "$VSCODE_APT_KEY" | put_repo_file /etc/apt/sources.list.d/vscode.sources 644 || return 1
    # The code package offers to add this source itself; it is here already.
    echo "code code/add-microsoft-repo boolean false" | sudo debconf-set-selections
    pkg_refresh
}

vscode_rpm_repo() {
    local file=$1
    sudo rpm --import "$MS_KEY_URL" || return 1
    printf '[code]\nname=Visual Studio Code\nbaseurl=https://packages.microsoft.com/yumrepos/vscode\nenabled=1\nautorefresh=1\ntype=rpm-md\ngpgcheck=1\ngpgkey=%s\n' \
        "$MS_KEY_URL" | put_repo_file "$file" 644 || return 1
    pkg_refresh
}

install_vscode() {
    case "$PM" in
        apt-get)
            if ! pkg_available code; then vscode_apt_repo || return 1; fi
            pkg_install_recorded code ;;
        dnf)
            if ! pkg_available code; then vscode_rpm_repo /etc/yum.repos.d/vscode.repo || return 1; fi
            pkg_install_recorded code ;;
        zypper)
            if ! pkg_available code; then vscode_rpm_repo /etc/zypp/repos.d/vscode.repo || return 1; fi
            pkg_install_recorded code ;;
        pacman)
            aur_install visual-studio-code-bin ;;
        *)
            if command -v snap >/dev/null; then snap_install code --classic
            else echo "TODO: Install VS Code from https://code.visualstudio.com/download"; return 1; fi ;;
    esac
}
