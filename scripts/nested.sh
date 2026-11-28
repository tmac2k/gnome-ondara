#!/usr/bin/env bash
# Run a nested GNOME Shell with Ondara enabled (§12.4).
# Settings are isolated in a separate dconf database ("ondara-nested"), so
# nothing here touches your real session's settings or enabled extensions.
# Run `npm run install-ext` first.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
UUID=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["uuid"])' "$ROOT/metadata.json")

PROFILE_DIR="${XDG_RUNTIME_DIR:-/tmp}/ondara-nested"
mkdir -p "$PROFILE_DIR"
printf 'user-db:ondara-nested\n' > "$PROFILE_DIR/profile"
# App configs and running editors belong to the user's outer session.
export ONDARA_DISABLE_APP_THEMES=1
export DCONF_PROFILE="$PROFILE_DIR/profile"

export MUTTER_DEBUG_DUMMY_MODE_SPECS=${MUTTER_DEBUG_DUMMY_MODE_SPECS:-1920x1080}
export SHELL_DEBUG=backtrace-warnings

major=$(gnome-shell --version | sed -E 's/[^0-9]*([0-9]+).*/\1/')
if [ "$major" -ge 49 ]; then
    args="--devkit"     # needs the mutter devkit (Ubuntu: mutter-dev-bin)
else
    args="--nested --wayland"
fi

exec dbus-run-session -- bash -c "
    gsettings set org.gnome.shell enabled-extensions \"['$UUID']\"
    gsettings set org.gnome.shell disable-user-extensions false
    exec gnome-shell $args
"
