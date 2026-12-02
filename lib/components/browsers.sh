#!/usr/bin/env bash
# Web browsers.
# Chromium: the distro package (Debian, Fedora, Arch, openSUSE), or the snap
#   where the distro only ships that (Ubuntu). It becomes the default browser.
# Chrome: Google's .deb or .rpm, which also adds Google's repository so system
#   updates keep it current; on Arch, the AUR package. Google builds Chrome for
#   x86_64 only.

chromium_present() { have_any chromium chromium-browser; }
chrome_present() { have_any google-chrome-stable google-chrome; }
chrome_supported() { [ "$(uname -m)" = x86_64 ]; }

# Chromium where the distribution has no package for it (install_packages
# tries that first).
install_chromium() {
    if command -v snap >/dev/null; then
        snap_install chromium
    else
        echo "No Chromium package or snap for this system"
        return 1
    fi
}

install_chrome() {
    local tmp status=1 new
    chrome_supported || { echo "Google Chrome is only built for x86_64"; return 1; }
    if [ "$PM" = pacman ]; then
        aur_install google-chrome
        return
    fi
    new=$(pkgs_missing google-chrome-stable)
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
        *) echo "No supported package manager for Google Chrome" ;;
    esac
    rm -rf "$tmp"
    # shellcheck disable=SC2086
    record_pkgs $new
    return $status
}

# Chromium as the default browser: in mimeapps.list as GNOME Settings does,
# first in the dock, and x-www-browser on Debian and Ubuntu.
chromium_setup() {
    chromium_present || { echo "Chromium is not installed"; return 1; }
    python3 app-themes/apply.py --defaults browser || return 1
    prefer_alternative x-www-browser '/chromium(-browser)?$' "Chromium the default browser" &&
        prefer_alternative gnome-www-browser '/chromium(-browser)?$' "Chromium the default browser"
}
