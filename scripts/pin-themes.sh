#!/usr/bin/env bash
# Pins ondara-themes to a release: moves the themes submodule to tag vX.Y.Z
# and records the release tarball's SHA-256 in themes.lock, which the installer
# checks a download against when there is no submodule. Push the tag to
# GitHub first. Stages both; commit them together.
#
# Usage: scripts/pin-themes.sh X.Y.Z
set -euo pipefail
cd "$(dirname "$0")/.."

version="${1#v}"
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "usage: scripts/pin-themes.sh X.Y.Z" >&2; exit 1; }

git submodule update --init themes
git -C themes fetch --tags origin
git -C themes checkout -q "v$version"
[[ "$(tr -d '[:space:]' <themes/VERSION)" == "$version" ]] || { echo "themes/VERSION at v$version isn't $version" >&2; exit 1; }

url="https://github.com/tmac2k/ondara-themes/archive/refs/tags/v$version.tar.gz"
tmp="$(mktemp)"
trap 'rm -f "$tmp"' EXIT
curl -fsSL --retry 2 -o "$tmp" "$url"
if command -v sha256sum >/dev/null 2>&1; then sum="$(sha256sum "$tmp" | cut -d' ' -f1)"
else sum="$(shasum -a 256 "$tmp" | cut -d' ' -f1)"
fi

printf '# The ondara-themes release this checkout ships (scripts/pin-themes.sh writes it).\nversion=%s\nsha256=%s\n' "$version" "$sum" >themes.lock
git add themes themes.lock
echo "Pinned ondara-themes $version ($sum)"
