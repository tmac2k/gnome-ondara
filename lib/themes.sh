# The shared themes (ondara-themes) at themes/. In a git checkout that is the
# submodule; anywhere else (a source tarball, a copy without .git) it is the
# release pinned in themes.lock, downloaded and checked against its SHA-256.
# Needs ROOT set to the repository root.

THEMES_REPO="tmac2k/ondara-themes"

themes_ready() { [[ -f "$ROOT/themes/VERSION" && -d "$ROOT/themes/themes" && -d "$ROOT/themes/templates" ]]; }

# A value from themes.lock (version, sha256).
themes_lock() { sed -n "s/^$1=//p" "$ROOT/themes.lock" 2>/dev/null | head -n 1; }

themes_sha256() {
    if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1
    else shasum -a 256 "$1" | cut -d' ' -f1
    fi
}

# Makes themes/ ready, or prints why it can't and fails.
ensure_themes() {
    themes_ready && return 0
    if [[ -e "$ROOT/.git" && -f "$ROOT/.gitmodules" ]] && command -v git >/dev/null 2>&1; then
        git -C "$ROOT" submodule update --init themes && themes_ready && return 0
        echo "Couldn't check out the themes submodule; trying the pinned release" >&2
    fi
    local version sha url work actual
    version=$(themes_lock version)
    sha=$(themes_lock sha256)
    [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "themes.lock names no ondara-themes version" >&2; return 1; }
    [[ "$sha" =~ ^[0-9a-f]{64}$ ]] ||
        { echo "themes.lock has no SHA-256 for ondara-themes $version (run scripts/pin-themes.sh $version)" >&2; return 1; }
    command -v curl >/dev/null 2>&1 || { echo "curl is needed to download ondara-themes $version" >&2; return 1; }
    url="https://github.com/$THEMES_REPO/archive/refs/tags/v$version.tar.gz"
    work=$(mktemp -d) || return 1
    if ! curl -fsSL --retry 2 -o "$work/themes.tar.gz" "$url"; then
        rm -rf "$work"; echo "Couldn't download $url" >&2; return 1
    fi
    actual=$(themes_sha256 "$work/themes.tar.gz")
    if [[ "$actual" != "$sha" ]]; then
        rm -rf "$work"; echo "ondara-themes $version doesn't match themes.lock (got $actual)" >&2; return 1
    fi
    mkdir "$work/themes" && tar -xzf "$work/themes.tar.gz" -C "$work/themes" --strip-components 1 || { rm -rf "$work"; return 1; }
    if [[ "$(tr -d '[:space:]' <"$work/themes/VERSION" 2>/dev/null)" != "$version" ]]; then
        rm -rf "$work"; echo "The ondara-themes download isn't version $version" >&2; return 1
    fi
    # An empty themes/ (an uninitialized submodule) is replaced; anything else is not ours to delete.
    [[ ! -e "$ROOT/themes" ]] || rmdir "$ROOT/themes" 2>/dev/null ||
        { rm -rf "$work"; echo "$ROOT/themes is in the way: it isn't empty and isn't a complete ondara-themes" >&2; return 1; }
    mv "$work/themes" "$ROOT/themes" && rm -rf "$work"
    echo "Downloaded ondara-themes $version"
}
