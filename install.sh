#!/usr/bin/env bash
# Installs Ondara. Pick what to set up by category, or go through every item
# under Advanced; nothing is installed until you confirm the review.
#   Ondara Core   the Ondara extension (window manager and Super menu), built
#                 here with Node.js; its themes and wallpapers; the
#                 JetBrainsMono Nerd Font; square window corners; Ghostty as
#                 the default terminal; the dock; other tiling extensions
#                 turned off; btop, htop and the Starship prompt
#                                                             (on by default)
#   Browsers      Chromium as the default browser, and Google Chrome
#   Developer     git, Vim, Neovim, and VS Code, in the theme's colors
#   Ubuntu Font   Ubuntu Sans as GNOME's interface, document and window-title
#                 font; the Nerd Font places keep theirs         (off by default)
# Software that is already here is left as it is. Everything this installs is
# recorded, and ./uninstall.sh removes exactly that again. The menu starts with
# what you picked the last time you installed from it.
#
# Usage: ./install.sh [--yes | --only LIST] [--skip-apps] [--keep-other-tilers]
#   --yes                ask nothing, and install Ondara Core
#   --only LIST          ask nothing, and install these categories,
#                        comma-separated: core, browsers, developer,
#                        ubuntu-font
#   --skip-apps          install no software: only the extension, its themes,
#                        and turning off other tilers
#   --keep-other-tilers  leave other tiling extensions on
#   --version            print Ondara's version and exit
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

source lib/tui.sh
source lib/themes.sh
source lib/pkg.sh
source lib/components/extension.sh
source lib/components/apps.sh
source lib/components/dock.sh
source lib/components/browsers.sh
source lib/components/developer.sh

ASSUME_YES=0
ONLY_CATS=""
SKIP_APPS=0
KEEP_OTHERS=0

CATS=("Ondara Core" Browsers Developer "Ubuntu Font")
CAT_KEYS=(core browsers developer ubuntu-font)
CAT_BLURB=(
    "window manager, Super menu, themes, Ghostty, dock"
    "Chromium as the default browser, Google Chrome"
    "git, Vim, Neovim, VS Code in the theme's colors"
    "Ubuntu Sans for GNOME's interface and window titles"
)

while (($#)); do
    case "$1" in
        --yes|-y) ASSUME_YES=1 ;;
        --only)
            [[ -n "${2:-}" ]] || die "--only needs a list: ${CAT_KEYS[*]}"
            ONLY_CATS="$2"; ASSUME_YES=1; shift
            for key in ${ONLY_CATS//,/ }; do
                [[ " ${CAT_KEYS[*]} " == *" $key "* ]] || die "unknown category for --only: $key (known: ${CAT_KEYS[*]})"
            done
            ;;
        --skip-apps) SKIP_APPS=1 ;;
        --keep-other-tilers) KEEP_OTHERS=1 ;;
        --version|-v) echo "$ONDARA_VERSION"; exit 0 ;;
        -h|--help) sed -n '2,26p' "$ROOT/install.sh" | sed 's/^# \{0,1\}//'; exit 0 ;;
        *) die "unknown option: $1 (try --help)" ;;
    esac
    shift
done

((EUID != 0)) || die "run this as your own user, not with sudo."
command -v gsettings >/dev/null || die "Ondara is a GNOME Shell extension, and GNOME isn't here (no gsettings)."
command -v python3 >/dev/null || die "Ondara needs python3."
ensure_themes || die "Ondara's themes (ondara-themes) aren't here. In a clone, run: git submodule update --init"
if paperwm="$(paperwm_enabled)"; then
    die "Ondara can't be installed while PaperWM is running. Turn it off (gnome-extensions disable $paperwm) and run ./install.sh again."
fi

# --- the items -----------------------------------------------------------------

# One row per item: category | key | label | detail.
# They install in their own order (see install_selected), whatever the order here.
ITEMS=(
    "Ondara Core|ondara|Ondara|the window manager and the Super menu (Super+Space)"
    "Ondara Core|themes|Themes and wallpapers|wallpapers; Ghostty, btop, GNOME Terminal and the editors follow the theme"
    "Ondara Core|corners|Square window corners|GTK and libadwaita windows meet the focus border; a marked block in gtk.css"
    "Ondara Core|font|JetBrainsMono Nerd Font|for Ghostty, the top bar and the Super menu; from GitHub"
    "Ondara Core|ghostty|Ghostty|the terminal Super+Enter opens, made the default terminal"
    "Ondara Core|dock|Dock|Dash to Dock on the left, hiding when windows need the room"
    "Ondara Core|tilers|Turn off other tilers|tiling extensions that fight Ondara over windows and keys"
    "Ondara Core|btop|btop|system monitor"
    "Ondara Core|htop|htop|process viewer"
    "Ondara Core|starship|Starship prompt|bash prompt in the theme's colors; a marked block in ~/.bashrc"
    "Browsers|chromium|Chromium|web browser, made the default one (Super+Shift+Enter)"
    "Browsers|chrome|Google Chrome|web browser, from Google's repository"
    "Developer|git|git|version control"
    "Developer|vim|Vim|editor, in the theme's colors"
    "Developer|neovim|Neovim|editor, in the theme's colors"
    "Developer|vscode|Visual Studio Code|editor, from Microsoft's repository; in the theme's colors"
    "Ubuntu Font|ubuntufont|Ubuntu Sans|GNOME's interface, document and window-title font; not the Nerd Font places; from GitHub"
)
# Items that install software, which --skip-apps leaves out.
APP_KEYS=" font ubuntufont ghostty dock btop htop starship chromium chrome git vim neovim vscode "

ITEM_CAT=(); ITEM_KEY=(); ITEM_LABEL=(); ITEM_DETAIL=(); ITEM_ON=(); ITEM_PRESENT=(); ITEM_UNAVAILABLE=()
for row in "${ITEMS[@]}"; do
    IFS='|' read -r cat key label detail <<<"$row"
    for ((c=0; c<${#CATS[@]}; c++)); do [[ "${CATS[c]}" != "$cat" ]] || break; done
    ITEM_CAT+=("$c"); ITEM_KEY+=("$key"); ITEM_LABEL+=("$label"); ITEM_DETAIL+=("$detail")
    ITEM_ON+=(0); ITEM_PRESENT+=(0); ITEM_UNAVAILABLE+=(0)
done
N=${#ITEM_KEY[@]}

item_index() { local i; for ((i=0; i<N; i++)); do [[ "${ITEM_KEY[i]}" != "$1" ]] || { printf '%s' "$i"; return 0; }; done; return 1; }
item_on() { local i; i="$(item_index "$1")" && ((ITEM_ON[i])); }
item_present() { local i; i="$(item_index "$1")" && ((ITEM_PRESENT[i])); }
any_on() { local key; for key in "$@"; do ! item_on "$key" || return 0; done; return 1; }

# What is here already. An item with nothing left to do is "present": picking
# its category leaves it off, and Advanced can still turn it on. Ghostty, the
# dock, Starship and Chromium that are here still have setting up to do.
NODE_OK=0; node_ok && NODE_OK=1
CONFLICTS="$(conflicts_enabled | tr '\n' ' ')"; CONFLICTS="${CONFLICTS% }"
for ((i=0; i<N; i++)); do
    present=0 unavailable=""
    case "${ITEM_KEY[i]}" in
        ondara)
            if [[ -d "$DEST" ]]; then ITEM_DETAIL[i]="installed; updates it to $ONDARA_VERSION from this folder"; fi
            ((NODE_OK)) || ITEM_DETAIL[i]="${ITEM_DETAIL[i]}; installs Node.js to build it"
            ;;
        font) font_present && present=1 ;;
        ubuntufont)
            if ubuntu_font_present; then present=1 unavailable="installed and set already"
            elif ubuntu_font_installed; then ITEM_DETAIL[i]="font already here; sets GNOME's interface, document and window-title font to it"; fi
            ;;
        corners) corners_present && present=1 ;;
        ghostty) have_any ghostty && ITEM_DETAIL[i]="already installed; makes it the default terminal" ;;
        dock) dock_present && ITEM_DETAIL[i]="already here; puts it on the left, hiding when windows need the room" ;;
        tilers)
            if [[ -z "$CONFLICTS" ]]; then present=1 unavailable="none are on"
            else ITEM_DETAIL[i]="turns off ${CONFLICTS// /, }"; fi
            ;;
        btop|htop|git|vim) command -v "${ITEM_KEY[i]}" >/dev/null && present=1 ;;
        neovim) command -v nvim >/dev/null && present=1 ;;
        starship) command -v starship >/dev/null && ITEM_DETAIL[i]="already installed; turns its prompt on in the theme's colors" ;;
        chromium) chromium_present && ITEM_DETAIL[i]="already installed; makes it the default browser" ;;
        chrome)
            if chrome_present; then present=1
            elif ! chrome_supported; then present=1 unavailable="not built for $(uname -m)"; fi
            ;;
        vscode) vscode_present && present=1 ;;
    esac
    if ((present)); then
        ITEM_PRESENT[i]=1
        ITEM_DETAIL[i]="${unavailable:-already installed}"
        # Nothing it could do here, whatever was picked last time.
        [[ "${ITEM_KEY[i]}" != tilers && "$unavailable" != not\ built* ]] || ITEM_UNAVAILABLE[i]=1
    fi
done

# Whether an item that is on needs root: it installs packages, or sets a
# system-wide default.
needs_root() {
    local i="$1"
    ((ITEM_ON[i])) || return 1
    case "${ITEM_KEY[i]}" in
        ondara) ((NODE_OK == 0)) ;;
        themes|font|ubuntufont|corners|tilers) return 1 ;;
        ghostty|chromium) return 0 ;;
        dock) ! dock_present ;;
        *) ((ITEM_PRESENT[i] == 0)) ;;
    esac
}
any_needs_root() { local i; for ((i=0; i<N; i++)); do ! needs_root "$i" || return 0; done; return 1; }

# What the password is for, one line per kind: "install\t<names>" and
# "default\t<names>" (an app that is here already, made a system-wide default).
root_reasons() {
    local i installs=() defaults=()
    for ((i=0; i<N; i++)); do
        needs_root "$i" || continue
        case "${ITEM_KEY[i]}" in
            ondara) installs+=("Node.js and npm") ;;
            ghostty) if have_any ghostty; then defaults+=("Ghostty (terminal)"); else installs+=("Ghostty"); fi ;;
            chromium) if chromium_present; then defaults+=("Chromium (browser)"); else installs+=("Chromium"); fi ;;
            dock) installs+=("Dash to Dock") ;;
            *) installs+=("${ITEM_LABEL[i]}") ;;
        esac
    done
    ((${#installs[@]} == 0)) || printf 'install\t%s\n' "$(IFS=$'\t'; echo "${installs[*]}")"
    ((${#defaults[@]} == 0)) || printf 'default\t%s\n' "$(IFS=$'\t'; echo "${defaults[*]}")"
}

# --- choosing --------------------------------------------------------------------

# Turns a category on (its items that are not installed yet; all of them when
# every one is) or off.
set_category() {
    local c="$1" on="$2" i n=0
    for ((i=0; i<N; i++)); do
        ((ITEM_CAT[i] == c)) || continue
        if ((on && ITEM_PRESENT[i] == 0)); then ITEM_ON[i]=1; n=$((n+1)); else ITEM_ON[i]=0; fi
    done
    ((on && n == 0)) || return 0
    for ((i=0; i<N; i++)); do ((ITEM_CAT[i] != c)) || ITEM_ON[i]=1; done
}

# What you picked the last time you installed from the menu: one "key=1" or
# "key=0" line per item. An item it doesn't list (one added since) keeps its
# default, and one with nothing it could do here stays off.
CHOICES="${XDG_STATE_HOME:-$HOME/.local/state}/ondara/choices"
CHOICES_LOADED=0
load_choices() {
    local key on i
    [[ -r "$CHOICES" ]] || return 0
    while IFS='=' read -r key on; do
        [[ "$on" == 0 || "$on" == 1 ]] || continue
        i="$(item_index "$key")" || continue
        ((ITEM_UNAVAILABLE[i])) && ITEM_ON[i]=0 || ITEM_ON[i]=$on
        CHOICES_LOADED=1
    done < "$CHOICES"
}

save_choices() {
    local i
    mkdir -p "$(dirname "$CHOICES")" || return 0
    for ((i=0; i<N; i++)); do printf '%s=%s\n' "${ITEM_KEY[i]}" "${ITEM_ON[i]}"; done > "$CHOICES" || true
}

# What the flags take out of a selection.
apply_flags() {
    local i
    for ((i=0; i<N; i++)); do
        if ((SKIP_APPS)) && [[ "$APP_KEYS" == *" ${ITEM_KEY[i]} "* ]]; then ITEM_ON[i]=0; fi
        if ((KEEP_OTHERS)) && [[ "${ITEM_KEY[i]}" == tilers ]]; then ITEM_ON[i]=0; fi
    done
}

# x when a category's items are on, - when only some are, a space when none are.
category_mark() {
    local c="$1" i on=0 total=0 need=0 need_on=0
    for ((i=0; i<N; i++)); do
        ((ITEM_CAT[i] == c)) || continue
        total=$((total+1)); ((ITEM_ON[i] == 0)) || on=$((on+1))
        if ((ITEM_PRESENT[i] == 0)); then need=$((need+1)); ((ITEM_ON[i] == 0)) || need_on=$((need_on+1)); fi
    done
    if ((on == 0)); then printf ' '
    elif ((need > 0 && need_on == need)) || ((need == 0 && on == total)); then printf x
    else printf -- -; fi
}

category_detail() {
    local c="$1" i on=0 total=0 need=0
    for ((i=0; i<N; i++)); do
        ((ITEM_CAT[i] == c)) || continue
        total=$((total+1)); ((ITEM_ON[i] == 0)) || on=$((on+1)); ((ITEM_PRESENT[i])) || need=$((need+1))
    done
    if [[ "$(category_mark "$c")" == - ]]; then printf 'your choice: %s of %s items' "$on" "$total"
    elif ((need == 0)); then printf 'already installed'
    else printf '%s' "${CAT_BLURB[c]}"; fi
}

selected_count() { local i n=0; for ((i=0; i<N; i++)); do n=$((n+ITEM_ON[i])); done; printf '%s' "$n"; }

# This computer, in one line: the distribution, GNOME, the session, the package manager.
SYSTEM_LINE="$(
    distro="Linux"
    if [[ -r /etc/os-release ]]; then distro="$(. /etc/os-release; printf '%s' "${PRETTY_NAME:-${NAME:-Linux}}")"; fi
    gnome="$(gnome-shell --version 2>/dev/null | sed -n 's/^GNOME Shell \([0-9]*\).*/GNOME \1/p' || true)"
    session="${XDG_SESSION_TYPE:-}"; [[ -z "$session" ]] || session="${session^}"
    line="$distro"
    for part in "$gnome" "$session" "${PM%-get}"; do [[ -z "$part" ]] || line="$line · $part"; done
    printf '%s' "$line"
)"

# The title and status lines over each screen; "compact" leaves out the logo.
banner() {
    if [[ "${1:-}" == compact ]]; then printf '\n'; else logo; fi
    printf '  %sInstall Ondara %s%s\n\n' "$BOLD" "$ONDARA_VERSION" "$RESET"
    printf '  %sSystem%s    %s\n' "$DIM" "$RESET" "$SYSTEM_LINE"
    printf '  %sSelected%s  %s of %s items' "$DIM" "$RESET" "$(selected_count)" "$N"
    ((CHOICES_LOADED == 0)) || printf '  %s(started from your last picks)%s' "$DIM" "$RESET"
    printf '\n\n'
}

draw_main() {
    local cursor="$1" c mark
    clear_screen; banner
    printf '  What should Ondara set up?\n\n'
    for ((c=0; c<${#CATS[@]}; c++)); do
        mark="$(category_mark "$c")"
        if ((c == cursor)); then printf '%s > [%s] %-12s %s%s\n' "$CYAN" "$mark" "${CATS[c]}" "$(category_detail "$c")" "$RESET"
        else printf '   [%s] %-12s %s%s%s\n' "$mark" "${CATS[c]}" "$DIM" "$(category_detail "$c")" "$RESET"; fi
    done
    printf '\n'
    if ((cursor == ${#CATS[@]})); then printf '%s >     %-12s %s%s\n' "$CYAN" "Advanced" "go through every item and turn each on or off" "$RESET"
    else printf '       %-12s %s%s%s\n' "Advanced" "$DIM" "go through every item and turn each on or off" "$RESET"; fi
    printf '\n  %s↑/↓ move · Space toggle · Enter review (on Advanced: open it) · q quit%s\n' "$DIM" "$RESET"
}

# The first screen. Returns 0 to review, 1 to quit.
main_menu() {
    local cursor=0 n=$((${#CATS[@]} + 1))
    while :; do
        draw_main "$cursor"
        read_key
        case "$KEY" in
            up) cursor=$(((cursor+n-1)%n)) ;;
            down) cursor=$(((cursor+1)%n)) ;;
            space)
                if ((cursor == n-1)); then advanced && return 0
                elif [[ "$(category_mark "$cursor")" == x ]]; then set_category "$cursor" 0
                else set_category "$cursor" 1; fi
                ;;
            enter|right) if ((cursor == n-1)); then advanced && return 0; elif [[ "$KEY" == enter ]]; then return 0; fi ;;
            a|A) advanced && return 0 ;;
            q|Q|escape) return 1 ;;
        esac
    done
}

# Advanced: every item under its category. LINE_ROWS holds each line's item,
# -1 for a heading (its text in LINE_TEXT), or -2 for a blank line.
LINE_ROWS=(); LINE_TEXT=(); LABEL_WIDTH=0
prev=-1
for ((i=0; i<N; i++)); do
    if ((ITEM_CAT[i] != prev)); then
        ((prev < 0)) || { LINE_ROWS+=(-2); LINE_TEXT+=(""); }
        prev=${ITEM_CAT[i]}
        LINE_ROWS+=(-1); LINE_TEXT+=("${CATS[ITEM_CAT[i]]}")
    fi
    LINE_ROWS+=("$i"); LINE_TEXT+=("")
    ((${#ITEM_LABEL[i]} <= LABEL_WIDTH)) || LABEL_WIDTH=${#ITEM_LABEL[i]}
done

draw_advanced() {
    local cursor="$1" total=${#LINE_ROWS[@]} rows cols height start=0 end n r line=0 check detail
    rows="$(term_rows)"; cols="$(term_cols)"
    clear_screen
    # Logo 8 lines, title and status 5, scroll marks 2, key hints 2.
    height=$((rows - 18))
    if ((height < total && height < 14)); then banner compact; height=$((rows - 10)); else banner; fi
    ((height >= 4)) || height=4
    for ((n=0; n<total; n++)); do [[ "${LINE_ROWS[n]}" != "$cursor" ]] || line=$n; done
    if ((total > height)); then
        start=$((line - height / 2)); ((start >= 0)) || start=0
        ((start <= total - height)) || start=$((total - height))
    fi
    end=$((start + height)); ((end <= total)) || end=$total
    if ((start > 0)); then printf '  %s↑ more%s\n' "$DIM" "$RESET"; else printf '\n'; fi
    for ((n=start; n<end; n++)); do
        r="${LINE_ROWS[n]}"
        if ((r == -2)); then printf '\n'; continue; fi
        if ((r == -1)); then printf '  %s%s%s\n' "$BOLD" "${LINE_TEXT[n]}" "$RESET"; continue; fi
        check=' '; ((ITEM_ON[r] == 0)) || check=x
        # One line each, so the list scrolls right.
        detail="${ITEM_DETAIL[r]}"
        ((cols - LABEL_WIDTH - 10 > 10)) && detail="${detail:0:$((cols - LABEL_WIDTH - 10))}"
        if ((r == cursor)); then printf '%s > [%s] %-*s  %s%s\n' "$CYAN" "$check" "$LABEL_WIDTH" "${ITEM_LABEL[r]}" "$detail" "$RESET"
        else printf '   [%s] %-*s  %s%s%s\n' "$check" "$LABEL_WIDTH" "${ITEM_LABEL[r]}" "$DIM" "$detail" "$RESET"; fi
    done
    if ((end < total)); then printf '  %s↓ more%s\n' "$DIM" "$RESET"; else printf '\n'; fi
    printf '\n  %s↑/↓ move · Space toggle · g category on/off · a all/none · Enter review · Esc back%s\n' "$DIM" "$RESET"
}

# Turns every item on, or off when all are on already. With a category, only its items.
toggle_items() {
    local i all=1 c="${1:--1}"
    for ((i=0; i<N; i++)); do ((c >= 0 && ITEM_CAT[i] != c)) || ((ITEM_ON[i])) || all=0; done
    for ((i=0; i<N; i++)); do ((c >= 0 && ITEM_CAT[i] != c)) || ITEM_ON[i]=$((1-all)); done
}

# Returns 0 to review, 1 to go back to the categories.
advanced() {
    local cursor=0
    while :; do
        draw_advanced "$cursor"
        read_key
        case "$KEY" in
            up) cursor=$(((cursor+N-1)%N)) ;;
            down) cursor=$(((cursor+1)%N)) ;;
            space) ITEM_ON[cursor]=$((1-ITEM_ON[cursor])) ;;
            g|G) toggle_items "${ITEM_CAT[cursor]}" ;;
            a|A) toggle_items ;;
            enter) return 0 ;;
            escape|left|q|Q) return 1 ;;
        esac
    done
}

# --- the review --------------------------------------------------------------------

details() {
    local i shown=-1
    clear_screen; logo
    printf '  %sWhat each selected item does%s\n' "$BOLD" "$RESET"
    for ((i=0; i<N; i++)); do
        ((ITEM_ON[i])) || continue
        ((ITEM_CAT[i] == shown)) || printf '\n  %s%s%s\n' "$DIM" "${CATS[ITEM_CAT[i]]}" "$RESET"
        shown=${ITEM_CAT[i]}
        printf '  %s·%s %s  %s%s%s\n' "$CYAN" "$RESET" "${ITEM_LABEL[i]}" "$DIM" "${ITEM_DETAIL[i]}" "$RESET"
    done
    pause review
}

restart_hint() {
    if [[ "${XDG_SESSION_TYPE:-}" == x11 ]]; then printf 'restart GNOME Shell (Alt+F2, type r, Enter)'
    else printf 'log out and back in, to load Ondara'; fi
}

# The review's rows, one "field<TAB>value" each, in REVIEW_FIELDS.
review_fields() {
    local c i width names picked present=() defaults=() off=0
    width=$(($(term_cols) - 22)); ((width <= 64)) || width=64; ((width >= 30)) || width=30
    REVIEW_FIELDS=()
    for ((c=0; c<${#CATS[@]}; c++)); do
        names=() picked=0
        for ((i=0; i<N; i++)); do
            ((ITEM_CAT[i] == c)) || continue
            if ((ITEM_ON[i] == 0)); then off=$((off+1)); continue; fi
            picked=1
            # Picked (last time, say) but installed already: nothing to do but the
            # square corners, which set themselves up again.
            if ((ITEM_PRESENT[i] == 0)) || [[ "${ITEM_KEY[i]}" == corners ]]; then names+=("${ITEM_LABEL[i]}"); fi
        done
        ((${#names[@]} == 0)) || REVIEW_FIELDS+=("${CATS[c]}${TAB}$(wrap_list "$width" "${names[@]}")")
        # What is here already in a category you picked.
        if ((picked)); then
            for ((i=0; i<N; i++)); do
                ((ITEM_CAT[i] != c || ITEM_PRESENT[i] == 0)) || [[ "${ITEM_KEY[i]}" == tilers || "${ITEM_DETAIL[i]}" == not\ built* ]] ||
                    { ((ITEM_ON[i])) && [[ "${ITEM_KEY[i]}" == corners ]]; } || present+=("${ITEM_LABEL[i]}")
            done
        fi
    done
    ((${#present[@]} == 0)) || REVIEW_FIELDS+=("Already here${TAB}$(wrap_list "$width" "${present[@]}")"$'\n'"(left as they are)")
    if item_on ondara && ((NODE_OK == 0)); then
        REVIEW_FIELDS+=("Builds with${TAB}Node.js and npm, installed first from $PM")
    fi
    ! item_on ghostty || defaults+=("Ghostty (terminal)")
    ! item_on chromium || defaults+=("Chromium (browser)")
    ((${#defaults[@]} == 0)) || REVIEW_FIELDS+=("Defaults${TAB}$(wrap_list "$width" "${defaults[@]}")"$'\n'"(uninstall.sh puts back what you had)")
    if item_on vscode && [[ "$PM" == apt-get || "$PM" == dnf || "$PM" == zypper ]] && ! pkg_available code; then
        REVIEW_FIELDS+=("Adds${TAB}Microsoft's package source for VS Code")
    fi
    if item_on ghostty && [[ "$PM" == dnf ]] && ! have_any ghostty && ! pkg_available ghostty; then
        REVIEW_FIELDS+=("Adds${TAB}the scottames/ghostty COPR, for Ghostty")
    fi
    if item_on chrome && [[ "$PM" != pacman ]]; then
        REVIEW_FIELDS+=("Adds${TAB}Google's package source, with Chrome")
    fi
    if item_on tilers; then
        REVIEW_FIELDS+=("Turns off${TAB}$(wrap_list "$width" $CONFLICTS)")
    elif [[ -n "$CONFLICTS" ]]; then
        REVIEW_FIELDS+=("Conflicts${TAB}$(wrap_list "$width" $CONFLICTS)"$'\n'"stay on, and will fight Ondara over windows and keys")
    fi
    ! any_needs_root || REVIEW_FIELDS+=("Asks you${TAB}your password, once, before it starts")
    ! item_on ondara || REVIEW_FIELDS+=("Afterwards${TAB}$(restart_hint)")
    ((off == 0)) || REVIEW_FIELDS+=("Not selected${TAB}$off $( ((off == 1)) && echo item || echo items)")
}

# A summary of what will happen, then Yes or "No, change it". Returns 0 to install.
review() {
    local answer
    review_fields
    while :; do
        clear_screen; logo
        printf "  Let's set up Ondara...\n\n"
        summary_table "${REVIEW_FIELDS[@]}"
        printf '\n  %sDoes this look right?%s\n\n' "$CYAN" "$RESET"
        buttons "Yes, install" "No, change it" && answer=0 || answer=$?
        case "$answer" in
            0) return 0 ;;
            3) details ;;
            *) return 1 ;;
        esac
    done
}

# --- installing ------------------------------------------------------------------

failed=()
todos=()
# Runs one step: <label> <command> [args...]. A failure goes in the summary,
# and so does every "TODO: " line it printed.
run() {
    local label="$1" status=0 line
    shift
    step "$label" "$@" || { status=$?; failed+=("$label"); }
    while IFS= read -r line; do [[ -z "$line" ]] || todos+=("$line"); done < <(step_todos)
    return $status
}

labels_of() {
    local key out=""
    for key in "$@"; do out="${out:+$out, }${ITEM_LABEL[$(item_index "$key")]}"; done
    printf '%s' "$out"
}

install_selected() {
    local key pkgs=() fallback
    if item_on ondara; then
        if ((NODE_OK == 0)); then run "Node.js and npm, to build Ondara" install_node || true; fi
        if run "Building Ondara" build_ondara; then
            run "Installing Ondara $ONDARA_VERSION" install_ondara || true
        fi
    fi
    # Distribution packages in one go; whatever this system doesn't package has its own step.
    for key in btop htop starship ghostty chromium git vim neovim; do
        if item_on "$key" && ! item_present "$key"; then
            case "$key" in
                ghostty) have_any ghostty || pkgs+=("$key") ;;
                starship) command -v starship >/dev/null || pkgs+=("$key") ;;
                chromium) chromium_present || pkgs+=("$key") ;;
                *) pkgs+=("$key") ;;
            esac
        fi
    done
    if ((${#pkgs[@]})); then
        run "Packages: $(labels_of "${pkgs[@]}")" install_packages "${pkgs[@]}" || true
        for fallback in ${PKG_FALLBACK[@]+"${PKG_FALLBACK[@]}"}; do
            case "$fallback" in
                ghostty) run "Ghostty, from $(case "$PM" in apt-get) echo "the ghostty-ubuntu .deb" ;; dnf) echo "the scottames/ghostty COPR" ;; *) echo "its snap" ;; esac)" install_ghostty || true ;;
                starship) run "Starship, from starship.rs into ~/.local/bin" install_starship || true ;;
                chromium) run "Chromium, from its snap" install_chromium || true ;;
                *) failed+=("$(labels_of "$fallback") (no package for it here)") ;;
            esac
        done
    fi
    if item_on chrome && ! item_present chrome; then run "Google Chrome" install_chrome || true; fi
    if item_on vscode && ! item_present vscode; then run "Visual Studio Code" install_vscode || true; fi
    if item_on font && ! font_present; then run "JetBrainsMono Nerd Font" install_font || true; fi
    # After the font, which Ghostty's config names.
    ! item_on ghostty || run "Ghostty as the default terminal" ghostty_setup || true
    ! item_on chromium || run "Chromium as the default browser" chromium_setup || true
    ! item_on starship || run "Starship prompt in the theme's colors" starship_setup || true
    ! item_on dock || run "Dock on the left" dock_setup || true
    # After the apps it themes.
    ! item_on themes || run "Themes and wallpapers" themes_setup || true
    ! item_on corners || run "Square window corners" corners_setup || true
    ! item_on tilers || run "Turning off other tilers" disable_tilers || true
    # After the themes, which put GNOME's own fonts back from older versions.
    if item_on ubuntufont && ! item_present ubuntufont; then run "Ubuntu Sans as GNOME's font" ubuntu_font_setup || true; fi
}

finish() {
    local i
    printf '\n'
    if ((${#failed[@]})); then
        printf '  %s✗ %s of the steps failed:%s %s\n' "$RED" "${#failed[@]}" "$RESET" "$(IFS=';'; echo "${failed[*]}" | sed 's/;/; /g')"
        printf '  %sRun ./install.sh again to retry; what is done already is skipped.%s\n' "$DIM" "$RESET"
    else
        printf '  %s✓ Ondara is set up%s\n' "$CYAN" "$RESET"
    fi
    printf '\n'
    if item_on ondara && [[ " ${failed[*]-} " != *" Installing Ondara"* && " ${failed[*]-} " != *" Building Ondara "* ]]; then
        printf '  %sNext%s      %s\n' "$DIM" "$RESET" "$(restart_hint)"
        printf '  %sThen%s      Super+Space opens the Super menu · Super+Enter a terminal\n' "$DIM" "$RESET"
    fi
    if item_on corners; then
        printf '  %sCorners%s   apps you open from now on have square corners\n' "$DIM" "$RESET"
    fi
    if item_on starship; then
        printf '  %sPrompt%s    Starship starts in terminals you open from now on\n' "$DIM" "$RESET"
    fi
    printf '  %sLog%s       %s\n' "$DIM" "$RESET" "$(short_path "$STEP_LOG")"
    printf '  %sRemove%s    ./uninstall.sh\n' "$DIM" "$RESET"
    if ((${#todos[@]})); then
        printf '\n  %sStill needs you%s\n' "$BOLD" "$RESET"
        for ((i=0; i<${#todos[@]}; i++)); do
            wrap_text 74 "${todos[i]}" | sed "1s/^/  $((i+1)). /; 1!s/^/     /"
        done
    fi
    printf '\n'
    ((${#failed[@]} == 0))
}

if ((ASSUME_YES)); then
    [[ -n "$ONLY_CATS" ]] || ONLY_CATS=core
    for key in ${ONLY_CATS//,/ }; do
        for ((c=0; c<${#CATS[@]}; c++)); do [[ "${CAT_KEYS[c]}" != "$key" ]] || set_category "$c" 1; done
    done
    apply_flags
    printf '\n  %sInstalling Ondara %s:%s %s\n\n' "$BOLD" "$ONDARA_VERSION" "$RESET" "${ONLY_CATS//,/, }"
else
    [[ -t 0 && -t 1 ]] || die "run this in a terminal, or pass --yes or --only."
    trap 'printf "\033[?25h"' EXIT
    set_category 0 1
    load_choices
    apply_flags
    while :; do
        main_menu || { clear_screen; printf '\n  Nothing changed.\n\n'; exit 0; }
        if (($(selected_count) == 0)); then continue; fi
        review && break
    done
    ((SKIP_APPS)) || save_choices
    clear_screen; logo
    printf '  Setting up Ondara...\n\n'
fi
(($(selected_count))) || { printf '\n  Nothing selected. Nothing changed.\n\n'; exit 0; }

STEP_LOG="$(mktemp "${TMPDIR:-/tmp}/ondara-install.XXXXXX")"
SUDO_KEEPALIVE=""
cleanup() {
    stop_tail
    [[ -z "$SUDO_KEEPALIVE" ]] || kill "$SUDO_KEEPALIVE" 2>/dev/null || true
    [[ ! -t 1 ]] || printf '\033[?25h'
}
trap cleanup EXIT

# Ask for the password once, here in the open, then keep it fresh. Every step
# runs sudo with -n (shell functions are exported to the scripts the steps run
# too), so a step that would ask again fails instead of waiting unseen.
if any_needs_root; then
    command -v sudo >/dev/null || die "installing software needs sudo, and it isn't here."
    if [[ -t 0 ]]; then
        lead="Your password is needed"
        while IFS=$'\t' read -r kind rest; do
            IFS=$'\t' read -r -a names <<<"$rest"
            case "$kind" in
                install) printf '  %s%s to install:%s\n' "$BOLD" "$lead" "$RESET" ;;
                default) printf '  %s%s to make these the system default:%s\n' "$BOLD" "$lead" "$RESET" ;;
            esac
            lead="And"
            wrap_list 70 "${names[@]}" | sed 's/^/    /'
            printf '\n'
        done < <(root_reasons)
        printf '\n'
        command sudo -v -p "  Your password: " || die "sudo didn't accept the password; nothing changed."
        printf '\n'
    elif ! command sudo -n true 2>/dev/null; then
        printf '  %sNo terminal to ask for your password: steps that need root will fail.%s\n\n' "$YELLOW" "$RESET"
    fi
    ( while kill -0 "$$" 2>/dev/null; do command sudo -n -v 2>/dev/null; sleep 50; done ) >/dev/null 2>&1 &
    SUDO_KEEPALIVE=$!
fi
sudo() { command sudo -n "$@"; }
export -f sudo

install_selected

status=0
finish || status=$?
exit "$status"
