# Ondara

A scrollable-tiling window manager for GNOME Shell. Each workspace holds an
endless horizontal strip of columns, a column can hold several stacked
("tucked") windows, and the keyboard drives everything. It works the way
PaperWM and niri do, inside stock GNOME (46–50, Wayland first).

See [docs/SPEC.md](docs/SPEC.md) for the full product spec.

## Keys

| Keys | Action |
|---|---|
| Super+Left / Right | Focus the previous / next column |
| Super+Up / Down | Focus the tile above / below |
| Super+Shift+Left / Right | Move the window left / right, tucking it into neighbors and expelling it out of them |
| Super+Shift+Up / Down | Move the window up / down inside its column |
| Super+Plus / Minus | Make the column wider / narrower |
| Ctrl+Super+Plus / Minus | Make the tile taller / shorter |
| Ctrl+Super+Left / Right | Switch workspace (GNOME's own switcher) |
| Ctrl+Shift+Super+Left / Right | Move the window to the previous / next workspace |
| Super+1 … 9 | Switch to workspace N |
| Super+Shift+1 … 9 | Move the window to workspace N (and follow it) |
| Super+R | Cycle width presets (1/3, 1/2, 2/3, full) |
| Super+F | Toggle "maximize column" |
| Super+Shift+F | Toggle fullscreen |
| Super+C | Center the column |
| Super+T | Toggle floating |
| Super+0 | Reset column width and tile heights |
| Super+Home / End | Focus the first / last column |
| Super+Period / Comma | Focus the monitor on the right / left |
| Super+Shift+Alt+Left / Right | Move the window to the monitor on the left / right |
| Super+Enter | Open a new Ghostty window |
| Super+Shift+Enter | Open the default web browser |

You can rebind every key in the preferences window.

## Window modes

Open the Super menu with **Super+Space** and choose **Windows**:

- **Scrolling** (the default) tiles windows in columns on a scrolling strip.
- **Floating** gives every window back to GNOME as a normal floating window.
  Only Super+Space, Super+Enter and Super+Shift+Enter stay bound. GNOME's own
  Super+arrow keys and edge tiling come back.

The switch happens right away, with no need to log out. When you switch back
to Scrolling, your previous column layout comes back.

## Themes

Open the Super menu with **Super+Space** and choose **Appearance → Themes**.
The swatches show each palette. Press Enter or click a theme to apply it to
the menu, focus border, workspace numbers, and supported apps.

Ondara includes KAdomo's app color mappings from the Obuntu Linux port.
It sets the colors for btop, Ghostty, Vim, Neovim, and VS Code. htop uses
the selected terminal palette in Ghostty, the default GNOME Terminal or
Ptyxis profile, and VS Code's integrated terminal. VS Code uses its
`code` command to install a bundled color-theme extension. Vim picks up
the colors on its next launch or with `:colorscheme ondara`. btop draws
no background of its own, so the terminal's transparency shows through;
the installer sets this too, before you pick a theme.

GNOME Terminal's default profile also gets Ghostty's font face, font size and
transparency (JetBrainsMono Nerd Font 12 at 75% opacity unless your Ghostty
config says otherwise). Ondara sets each of these only while it is unset or still holds the
value Ondara last wrote, so changes you make in GNOME Terminal's preferences stay.

Picking a theme also sets GNOME's accent color, light or dark style, and
wallpaper.

Each theme remembers its own background. Pick one under **Appearance ›
Backgrounds** in the Super menu or in Preferences, or choose the theme's solid
color. Wallpapers live in `~/.local/share/ondara/backgrounds/<theme>/`; the
installer copies the bundled ones from `backgrounds/` there, leaving any files
you already have in place.
Use **Add Backgrounds…** in the menu to open that folder, or **Add Image…** in
Preferences to copy images into it.

### Omarchy themes

**Appearance › Import Omarchy Themes** in the Super menu brings in
[Omarchy](https://omarchy.org)'s themes: the official ones from Omarchy itself
(with their wallpapers) and the community themes listed in the Omarchy
manual's Extra Themes page. Import them all at once, or pick one under
**Official Themes** or **Community Themes**. **Refresh Theme List** checks for
new ones. Imported themes show up under Appearance › Themes like the bundled
ones. Each one's name starts with "Omarchy" (Omarchy Tokyo Night), and a
community theme that has the same name as an official one gets "(Community)"
after it, so nothing clashes.

Only a theme's colors (`colors.toml`, or `alacritty.toml` for older themes) and
its wallpapers are kept. Nothing from a theme's repository runs. The colors go
in `~/.local/share/ondara/themes/<id>/theme.json` and the wallpapers in
`~/.local/share/ondara/backgrounds/<id>/`. VS Code gets an extra
"Ondara Imported Theme" extension holding the imported theme you picked.

**Appearance › Uninstall Themes** removes one imported theme, or all of them
with **Uninstall All Themes**, along with their wallpapers. If the theme you're
using is removed, Ondara switches back to its default theme. The themes bundled
with Ondara can't be uninstalled.

## Numbered workspaces

By default Ondara gives you nine fixed, numbered workspaces. The top-bar
Activities dots become outlined numbers showing workspaces 1–5, the active
workspace, and every workspace with windows. Change the "always show" count in
the preferences. Click a number to switch to it, or click the active one to open
the overview. Super+1..9 take over from GNOME's "open the Nth dash app"
shortcuts. GNOME's workspace-switcher popup (the row of dots in the middle of
the screen) is hidden, since the top bar already shows where you are. Each of
these can be turned off in the preferences, and GNOME's original settings come
back when Ondara is disabled.

## Dock

The installer sets up a dock on the left edge of the screen that behaves like
Ubuntu's with "Auto-hide the Dock" on: it shows while the desktop has room for
it, and slides away when a window reaches it. Push the pointer against the left
edge to bring it back; in a virtual machine, where the pointer cannot push,
touching the edge is enough. With one centered column the dock stays up; once the
columns fill the screen it hides. The Show Apps button sits at the top of the
dock rather than the bottom.

Ubuntu already has Ubuntu Dock. Elsewhere (Debian, Fedora) the installer
installs Dash to Dock from your distro's packages and enables it; log out and
back in for it to appear. `--skip-apps` skips installing it. The installer sets
the dock's position, hiding and Show Apps placement on every run, so change them after it if you want
something else.

## Lock screen

GNOME turns the screen black almost as soon as it locks. Ondara keeps the lock
screen showing for 60 seconds first, and again for 60 seconds after any key
press or mouse move while locked. When the session goes idle (with GNOME's
"automatic screen lock delay" at 0), it locks and shows the lock screen
instead of fading to black. Change the delay in the preferences (Layout → Lock
screen); 0 brings back GNOME's behavior.

## Building

To install from a fresh clone:

```sh
./install.sh
```

This script installs Node.js only if you agree. Node is needed only to compile
the TypeScript; the installed extension doesn't use it. The script then builds
Ondara, installs it, sets up the dock (see [Dock](#dock)), and disables any
conflicting tiling extensions. If
Node.js 18+ is missing, it offers to install it with your package manager (apt,
dnf, pacman or zypper). Pass `--yes` to skip the question, or install Node.js
yourself first.

It always installs Ghostty when it's missing, since Super+Enter opens it, and
makes it the default terminal: first in `~/.config/xdg-terminals.list`, GNOME's
default-terminal setting, and on Debian and Ubuntu the system's
`x-terminal-emulator`. It also pins Ghostty to the dock. It does this once, so
a different terminal you pick afterwards stays, and so does Ghostty off the
dock if you unpin it. It offers to install the other terminal apps Ondara themes:
htop, btop, vim, Neovim and Starship. It uses your package manager where it can. Where Starship
isn't packaged it runs Starship's own installer into `~/.local/bin`, and where
Ghostty isn't packaged it installs the Ghostty snap if snap is available.

It also installs Google Chrome and Chromium when they're missing, makes
Chromium the default browser (in `~/.config/mimeapps.list`, and on Debian and
Ubuntu the system's `x-www-browser`) and puts it first in the dock. It does
this once, so a different browser you pick afterwards stays, and so does
Chromium off the dock if you unpin it. Chromium comes
from your distro's packages, or the snap on Ubuntu, which ships it only as a
snap. Chrome comes from Google's `.deb` (Debian, Ubuntu) or `.rpm` (Fedora,
openSUSE), which adds Google's repository so system updates keep it current.
On Arch it's built from the `google-chrome` AUR package, through paru or yay if
you have one, otherwise with `makepkg`. Chrome is x86_64 only.

It also installs JetBrainsMono Nerd Font 3.5.1 into
`~/.local/share/fonts/ondara-jetbrainsmono-nerd/` unless it's already installed,
after checking the download's SHA-256. Ghostty gets the Nerd Font at 12pt, a
20px background blur and 75% opacity. Each of these is set only when your
Ghostty config doesn't already set it, and GNOME Terminal follows Ghostty's
font. The top bar and the Super menu use the Nerd Font too; everything else
keeps Debian's own fonts. Pass `--skip-apps` to skip the apps, the browsers and the font.

To update after pulling or changing the code, run `./install.sh` again.
It rebuilds, replaces the installed copy, and keeps Ondara enabled. GNOME
Shell keeps extension code in memory, so log out and back in (Wayland) or
restart the shell with Alt+F2 → `r` (X11) to load the new version.

To uninstall:

```sh
./uninstall.sh
```

This turns Ondara off, which puts back the GNOME shortcuts and workspace
settings it changed, and deletes the extension and its settings. It takes
Ondara's themes back out of Ghostty, GNOME Terminal, Ptyxis, btop, Starship,
Vim, Neovim and VS Code, resets any GNOME font an older version set to the Nerd
Font if it still holds it, puts back the default terminal you had if it is still Ghostty and the default browser if it is still Chromium, takes Chromium back off the dock, and deletes Ondara's wallpapers, imported themes and
Nerd Font. Wallpapers you added yourself stay unless you pass `--purge`.

Every other setting Ondara changes goes back to what it was before Ondara
first changed it: GNOME's light or dark style, accent color and wallpaper, the
dock's position, hiding and transparency, GNOME Terminal's and Ptyxis's
colors, the lines Ondara set in Ghostty's, btop's and htop's configs (font,
size, blur, opacity, theme, background, color scheme) and VS Code's color
theme. Ondara records each one's earlier value in `~/.local/state/ondara/`
when it first changes it. A setting you have changed yourself since stays as
you set it. Settings changed by versions of Ondara from before it kept these
records stay as they are.

It then offers to remove the software `install.sh` installed. The installer
lists each package, snap and file it installs in
`~/.local/state/ondara/installed`, and only what is listed there is removed:
software that was already on your computer stays, and so does a listed package
that something you installed yourself depends on. On Debian and Ubuntu it also
finds what versions of the installer from before this list installed, from
apt's log (`/var/log/apt/history.log`): packages from transactions you ran
with exactly the installer's `apt-get install -y` command. Your settings and
data for the removed apps stay. Pass `--yes` to remove without being asked,
`--keep-apps` to keep the software, or `--dry-run` to see what would happen
without changing anything.

For development, you need Node.js 18+ with npm, `glib-compile-schemas`, and
`gnome-extensions`:

```sh
npm install
npm test             # unit tests for the pure layout engine (Vitest)
npm run typecheck    # tsc against @girs GNOME typings
npm run build        # compile to build/
npm run install-ext  # same as ./install.sh
npm run pack         # zip for extensions.gnome.org, written to dist/
```

On Wayland the Shell only loads a newly installed extension after you log
out and back in. After that:

```sh
gnome-extensions enable ondara@tmac2k.github.io
```

### Testing in a nested Shell

```sh
npm run install-ext
scripts/nested.sh
```

This starts `gnome-shell --devkit` on GNOME 49+, which needs the Mutter devkit
(Ubuntu package `mutter-dev-bin`), or `--nested --wayland` on 46–48. The
nested session keeps its settings in a separate dconf database, so it can't
change your real session. To follow the logs, run `journalctl -f -o cat /usr/bin/gnome-shell`.

## Conflicts

Other tiling extensions fight Ondara over windows and Super+arrow keys.
`./install.sh` disables any it finds enabled and prints how to turn
each back on: **Tiling Assistant** (on by default on Ubuntu), PaperWM, Forge,
Pop Shell, Tiling Shell and gTile. To leave them alone, run
`./install.sh --keep-other-tilers`. Ondara warns
you if one of them is still enabled, and won't start at all while PaperWM is
enabled.

On enable, Ondara does four things to GNOME's settings:

- Removes its own accelerators from any GNOME shortcut that uses them. For
  example, Super+Left is normally `toggle-tiled-left`.
- Adds Ctrl+Super+Left/Right to GNOME's `switch-to-workspace-*` keys, and
  Ctrl+Shift+Super+Left/Right to `move-to-workspace-*`.
- Turns off edge tiling.
- Saves a backup of everything it changed to its own GSettings.

On disable it restores all of it. It also restores leftover backups on the
next enable, in case the Shell crashed.

## Layout

```
src/
  extension.ts        enable()/disable()
  tiling.ts           TilingManager: wires Mutter events and keys to the model
  core/               pure: no gi:// imports, unit-tested in Node
    model.ts          Strip / Column / Tile, serialization
    ops.ts            focus, tuck/expel, swap, resize, insert/remove
    layout.ts         model + work area -> target rects + scroll; off-screen parking
    rules.ts          float rules, width specs
    accel.ts          accelerator normalization for conflict handling
  adapters/
    apply.ts          target rects -> move_resize_frame + actor translation animation
    windows.ts        window classification and signal tracking
    workspaces.ts     strips per workspace × monitor
    keybindings.ts    our keys, conflicts, workspace keys, edge tiling
    imported-themes.ts  Omarchy themes on disk and the cached list of importable ones
    overview.ts       workspace-switch animation and popup patches, overview/lock state
    lock-screen.ts    keeps the lock screen visible before the screen goes black
    settings.ts       typed GSettings
    compat.ts         feature-detected Mutter API differences
  ui/
    border.ts         focus border
    indicator.ts      optional top-bar minimap
  prefs.ts            libadwaita preferences
schemas/              GSettings schema
```

### Off-screen windows

Mutter keeps at least `clamp(width/4, 10, 75)` px of every window on screen.
Ondara handles this by "parking" a window whose target position Mutter would
clamp. The real frame stays inside the monitor and the window actor is
translated, so the window still appears where the layout wants it. A window
that's fully off-screen is hidden. A window that would spill onto a
neighboring monitor is clipped to its own monitor, and its frame never leaves
that monitor, so Mutter never reassigns it. Scrolling animates the actor
translation.

## Known limitations

- Window-capture screen sharing may show off-screen windows as black or stale.
- Restoring the layout after logging out and back in isn't implemented yet
  (v1.1). It is kept across disable/enable and screen locks.
- Tabbed columns (Super+W) and a custom overview layout are on the roadmap (§10).
