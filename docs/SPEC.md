# Ondara — Product Spec

**Status:** Draft v0.2 · 2026-11-27
**One-liner:** A scrollable-tiling window manager for GNOME. Windows live on an endless horizontal strip per workspace, columns can hold stacked ("tucked") windows, and the whole thing is driven from the keyboard.

---

## 1. Background and goals

GNOME's window management is float-first with half-screen snapping. Tiling users either leave GNOME (Hyprland, Sway, niri) or bolt on extensions that fight the shell. Ondara brings the **scrolling-columns** model (PaperWM, niri, Omarchy's Hyprland scrolling setup, OmniWM on macOS) to stock GNOME, without giving up GNOME's shell, settings, accessibility, and app ecosystem.

### Goals
1. **Scrolling layout:** every workspace is a horizontal strip of columns that can be wider than the monitor. The viewport scrolls to keep the focused window visible.
2. **Stacked columns ("tucking"):** a column can hold several windows stacked vertically. Windows move into and out of columns with the same keys that move them sideways, like OmniWM and niri's consume/expel.
3. **Keyboard-first navigation** with the four key groups in §4.
4. **Feels native to GNOME:** works with the Activities overview, Alt+Tab, dynamic workspaces, multi-monitor, the lock screen, and GNOME Settings, and doesn't break any of them.
5. **Keep GNOME's workspace switcher:** workspaces stay GNOME's own `Meta.Workspace`s, switched by GNOME's own code (switcher popup, which Ondara hides by default, slide animation, overview thumbnails, top-bar workspace dots, touchpad swipes). Ondara only attaches a strip to each workspace and makes **Ctrl+Super+Right/Left** a GNOME workspace-switch key (§5.1).
6. **Runs on any supported GNOME:** stock GNOME Shell on any distro (Fedora, Ubuntu, Debian, Arch, openSUSE, RHEL-likes), installable from extensions.gnome.org.

### Non-goals (v1)
- Replacing Mutter or running as a standalone compositor.
- Supporting non-GNOME desktops (KDE, wlroots compositors, Cinnamon, Budgie, and so on).
- A bar or panel replacement. GNOME's top bar stays.
- A custom workspace model or workspace switcher. Ondara doesn't add, remove, rename, or animate workspaces itself. (The numbered workspaces of §5.2 are a view and key wiring on top of GNOME's own workspaces, plus GNOME's own fixed-workspace setting.)
- Dwindle / BSP auto-tiling as the main layout. It is a possible v2 per-workspace mode (§10).

---

## 2. Core concepts

```
 Workspace 1 (strip)                         Workspace 2 (strip)
┌──────────────── viewport (monitor) ───────────────┐
│ ┌────────┐ ┌──────────────┐ ┌────────┐            │ ┌──────┐ ┌──────┐ ...
│ │ Col A  │ │   Col B      │ │ Col C  │            │ │      │ │      │
│ │ win 1  │ │   win 3      │ │ win 4  │  ┌──────┐  │ │      │ │      │
│ ├────────┤ │  (focused)   │ │        │  │Col D │  │ │      │ │      │
│ │ win 2  │ │              │ │        │  │(off- │  │ │      │ │      │
│ └────────┘ └──────────────┘ └────────┘  │screen)  │ └──────┘ └──────┘
└───────────────────────────────────────────┴──────┘┘
   ◄── SUPER+LEFT/RIGHT scrolls within strip ──►   ◄─ CTRL+SUPER+RIGHT ─►
```

| Term | Definition |
|---|---|
| **Strip** | The ordered list of columns on one (workspace × monitor). It has no width limit. |
| **Column** | A vertical container with 1..N windows. It has one width, and its windows share its height. |
| **Tile** | One window inside a column. It has a height weight (equal split by default). |
| **Viewport** | The visible part of a strip, which is the monitor's work area minus gaps. |
| **Floating window** | Managed by GNOME as usual and not part of the strip (dialogs, popups, opted-out apps). |
| **Focus** | Exactly one tile is focused per strip. The active strip's focus is the GNOME focus window. |

### Layout rules
- Columns are laid out left to right with a configurable **gap** (default 16 px) and **outer margin** (default 16 px).
- Column width comes from a **preset** (default presets: 1/3, 1/2, 2/3, full) or a custom pixel/percentage value. A new column defaults to 1/2. This is configurable.
- Tiles in a column split its height by weight. Default weights are equal.
- **Scroll policy** (setting): `center-focused` | `minimal` (scroll only enough to bring the focused column fully into view, as in niri and PaperWM) | `center-on-overflow`. The default is `minimal`.
- **Center a single column** (setting `center-single-column`, default on): when a strip has exactly one column and it is narrower than the usable width, it is centered horizontally instead of sitting at the left margin. Once a second column exists, the normal scroll policy applies and columns lay out from the left.
- When a window can't honor its assigned size (minimum size, terminal cell size hints), the layout centers it in its slot and does not reflow the strip.

### Focus border
The focused tile always has a border drawn around it, Omarchy/Hyprland style. The defaults match the PaperWM setup on the development machine (a `.paperwm-selection` override in `~/.config/paperwm/user.css` plus `selection-border-size 3`):

| Property | Default | Notes |
|---|---|---|
| Width | 3 px | Setting `border-width`. 0 turns the border off. |
| Color | GNOME accent color (`-st-accent-color`) | Follows Settings → Appearance → Accent color live. Setting `border-color` overrides it with a fixed color. |
| Fill | Transparent | Only a line, with no tinted fill behind the window (unlike PaperWM's stock `tile-preview` look). |
| Shadow | None | |
| Corner radius | 0 px | Setting `border-radius`. Users with rounded libadwaita windows may want ~12 px so it hugs the corners. |
| Placement | Just outside the window's **frame rect**, sitting in the gap | It never covers window content and never changes the window's size. The gap must be at least the border width. |

Behavior:
- **Exactly one** border per monitor: on the focused tile of the active strip. When focus is on another monitor, the border on this monitor's last-focused tile is shown dimmed (≈55% opacity, as PaperWM does), so you can see where focus will land.
- The border **moves with the window** during scroll, move, tuck, and resize animations. It doesn't jump ahead of the window or lag behind it.
- **Hidden** for floating windows (setting: show it), fullscreen windows, the maximized-column state (setting), in the Activities overview, and on the lock screen.
- A single tile's border is drawn around that tile only, not the whole column.

---

## 3. Window lifecycle

| Event | Behavior |
|---|---|
| New normal window | Opens as a new column **directly to the right of the focused column**, takes focus, and the viewport scrolls to show it. (Setting: insert at end of strip instead.) |
| Dialog / transient / modal / utility / splash | Floats, centered on its parent. It is never tiled. |
| Window closed | Its column closes up. If the column is now empty, it is removed. Focus goes to the neighbor in the same column first, then to the column on the left, then to the column on the right. |
| Window minimized | Removed from the strip (setting: keep its slot). Restoring it puts it back where it was. |
| App requests fullscreen | Leaves the strip temporarily and covers the monitor. It returns to its slot on exit. |
| App requests maximize (double-click titlebar, Super+Up in other WMs) | Turns into **"maximize column"**: the column temporarily becomes full width. It does not leave the strip. |
| Window moved to another workspace (via GNOME UI) | Removed from the old strip and appended to the new strip after that strip's focused column. |
| User drags a window with the mouse | v1: it becomes floating while dragged. Dropping it on a column edge or slot inserts it there (drop targets are highlighted). |
| Always-on-top, PiP, sticky (all workspaces) windows | Float. |

**Float rules:** a list of rules in settings, matched on WM_CLASS / app-id and title (regex), with options `float`, `tile`, and `default-width`. It ships with sensible defaults (for example, the GNOME Calculator, Picture-in-Picture windows, and password prompts float).

---

## 4. Keybindings (defaults, all rebindable)

### 4.1 Required (from the brief)

| Keys | Action | Notes |
|---|---|---|
| **Ctrl+Super+Right / Left** | Switch to next / previous GNOME workspace | Handled by **GNOME's own switcher**, not by Ondara: the accelerators are added to GNOME's `switch-to-workspace-right/left` keys (§5.1), so the switcher popup, slide animation, and dynamic-workspace behavior are stock GNOME. Going right from the last used workspace lands on the empty trailing one, as in stock GNOME. No wrap-around. |
| **Super+Up / Down** | Focus the tile above / below in the current column | If there's no tile in that direction: no-op (setting: wrap). |
| **Super+Right / Left** | Focus the next / previous column | Scrolls the viewport per the scroll policy. Keeps the remembered row per column. At the strip's end: no-op (setting: continue onto the adjacent workspace or monitor). |
| **Super+Shift+Right / Left** | Move window right / left, **tucking** into neighbors | See §4.3. |
| **Super+Shift+Up / Down** | Move window up / down within its column | Swaps with the tile above or below. At the column edge: no-op. |
| **Super+Plus / Minus** | Make the focused window larger / smaller | Grows or shrinks the **column width** by `resize-step` (default 10% of the viewport width), clamped between the window's minimum size and the full viewport width. The viewport re-scrolls so the window stays fully visible. Bound to `<Super>equal`, `<Super>plus`, and `<Super>KP_Add` / `<Super>minus` and `<Super>KP_Subtract`, so it works with or without Shift and on the numpad. |

### 4.2 Recommended additional bindings (proposed)

| Keys | Action |
|---|---|
| Ctrl+Super+Shift+Right / Left | Move the focused window to the next / previous workspace (and follow it). Also delegated to GNOME, via its `move-to-workspace-right/left` keys (§5.1). The window joins the destination strip per §3. |
| Super+R | Cycle the focused column through the width presets |
| Super+F | Toggle "maximize column" (full viewport width) |
| Super+Shift+F | Toggle true fullscreen |
| Super+C | Center the focused column |
| Super+T | Toggle the focused window floating / tiled |
| Ctrl+Super+Plus / Minus | Grow / shrink the focused tile's **height** inside a stacked column (the other tiles absorb the difference). Not Super+Shift, because on US layouts Super+Shift+= is Super+Plus. |
| Super+0 | Reset the column to the default width and the tiles to equal heights |
| Super+Home / End | Focus the first / last column |
| Super+Period / Comma | Focus the monitor to the right / left. (Not Super+Alt+Right/Left: GNOME uses those for workspace switching, and they stay GNOME's.) |
| Super+W | Toggle tabbed mode for the column (v1.1, see §10) |

### 4.3 "Tuck" movement semantics (Super+Shift+arrows)

This uses the same consume/expel model as OmniWM and niri. Let *W* be the focused window, *C* its column, and *L/R* the neighboring columns.

**Super+Shift+Left**
1. If *C* has **more than one tile**, W is **expelled** from C into a **new single-window column** placed directly left of C.
2. Else, if *C* has only W and *L* exists, W is **consumed** into L as its bottom tile (setting: insert at the same row index instead). C is removed.
3. Else (W is alone and C is the first column), nothing happens.

Super+Shift+Right works the same way in the other direction.

So pressing Super+Shift+Left repeatedly walks a window through the layout: *own column → tucked into the left neighbor → expelled into its own column left of that → tucked into the next one...* You can reach any position by pressing one key over and over.

**Super+Shift+Up / Down** reorder W inside its column. They never move a window between columns.

**Swap-only alternative** (setting `move-mode: swap`): Super+Shift+Left/Right swap whole columns with no tucking, like PaperWM's default. This is for users who want that.

Focus stays on W through every move, and the viewport follows it.

### 4.4 Example walkthrough

```
Start:      [A] [B] [C*]            (* = focused)
S+Sh+Left:  [A] [B / C*]           C tucked under B
S+Sh+Left:  [A] [C*] [B]           C expelled to a new column left of B
S+Sh+Left:  [A / C*] [B]           C tucked under A
S+Sh+Up:    [C* / A] [B]           C moved above A
S+Sh+Right: [A] [C*] [B]           C expelled right
```

---

## 5. Workspaces and monitors

- **One strip per workspace per monitor.** GNOME workspaces cover all monitors by default, but `workspaces-only-on-primary` is `true` by default, which means secondary monitors don't switch. Ondara respects whatever the user has set:
  - only-on-primary = true: secondary monitors have one fixed strip each that doesn't change with workspaces.
  - only-on-primary = false: every monitor has a strip per workspace.
- **Dynamic workspaces** (GNOME default): an empty strip counts as an empty workspace, so GNOME's add/remove-on-demand keeps working.
- **Fixed workspaces:** supported as is.
- **Workspace switch animation:** use GNOME's own horizontal workspace slide, so that touchpad 3/4-finger swipes and the keyboard look the same.
- **Strips follow GNOME, not the other way round.** Ondara listens to `workspace-switched`, `workspace-added`, and `workspace-removed` on `global.workspace_manager` and shows / creates / drops strips to match. It never calls `activate()` on a workspace in response to its own keybindings.
- **Monitor hotplug / resolution / scale change:** re-layout every strip. When a monitor is removed, its strips move onto the primary's strip for the same workspace, appended in order. Remember the original monitor (by connector + EDID) so reconnecting the monitor restores them (v1.1).

### 5.1 Keeping GNOME's workspace switcher

Everything GNOME does with workspaces keeps working unchanged:

| Kept as is | Notes |
|---|---|
| Workspace switcher popup (OSD) | Shown on keyboard switches, as in stock GNOME. |
| Horizontal slide animation | GNOME's, shared with touchpad swipes. |
| Overview workspace thumbnails and the top-bar workspace indicator | Clicking them switches workspaces the GNOME way. Ondara just shows the matching strip. |
| Dynamic / fixed workspaces | GNOME decides when workspaces are added or removed (§5). |
| GNOME's existing switch keys | Super+Page Up/Down, Super+Alt+Left/Right, and anything else the user set stay bound and keep working. |

**How Ctrl+Super+Right/Left is wired:** Ondara doesn't register its own handler for workspace switching. On `enable()` it **appends** `<Control><Super>Right` / `<Control><Super>Left` to `org.gnome.desktop.wm.keybindings switch-to-workspace-right` / `switch-to-workspace-left`, and `<Control><Shift><Super>Right` / `Left` to `move-to-workspace-right` / `left`, if they aren't already there. It records which entries it added, and on `disable()` removes only those, leaving any the user had before. (On the development machine all of these are already present, so Ondara adds nothing there.) Setting `manage-workspace-keys` (default true) turns this off for users who want to bind workspace keys themselves.

If another binding already owns one of these accelerators (for example, a tiling extension), it is handled like any other conflict in §12.2.

### 5.2 Numbered workspaces

Three independent settings, all on by default, all built on GNOME's real workspaces:

| Setting | What it does |
|---|---|
| `numbered-workspace-indicator` | Hides the top-bar Activities button (the workspace dots) and puts numbered buttons (rounded-square outlines) in its place: workspaces 1..`always-shown-workspaces` (default 5), the active workspace, and every workspace with windows (ignoring skip-taskbar and sticky windows). Clicking a number calls `Meta.Workspace.activate()`, like the stock indicator and overview thumbnails do. Clicking the active number toggles the overview, so the Activities click still works. Scrolling over it goes through `Main.wm.handleWorkspaceScroll()`. The panel re-shows Activities on every session-mode change, so Ondara hides it again on `Main.sessionMode` `updated`, and hides its own buttons while the screen is locked. On disable, Activities comes back. |
| `numbered-workspace-keys` | Appends `<Super>N` to GNOME's `switch-to-workspace-N` and `<Shift><Super>N` to `move-to-workspace-N` (N = 1..9; Super+0 stays reset-size), the same way §5.1 appends the directional keys. GNOME's own handler does the switch, so a number beyond the workspace count does nothing. Super+1..9 are cleared from GNOME's dash (`switch-to-application-N`) and from Dash to Dock through the normal conflict path (§12.2), and restored on disable. |
| `fixed-workspaces`, `workspace-count` | Sets `org.gnome.mutter dynamic-workspaces` to false and `org.gnome.desktop.wm.preferences num-workspaces` to the count (default 9). The user's values are saved to `workspace-prefs-backup` before the first change and restored on disable, like edge tiling. |

---

## 6. GNOME integration requirements

| Area | Requirement |
|---|---|
| **Activities overview** | Window thumbnails should reflect the strip. At minimum, off-screen windows must not look broken or stacked in a pile. v1: let GNOME lay out thumbnails itself. v1.1: a custom overview layout in strip order. |
| **Alt+Tab / clicking a dock icon / notification activation** | Focusing a window that isn't in view (for any reason) scrolls the strip to it. |
| **"Window is ready" / urgent windows** | Don't steal focus. Optionally show an edge indicator on the side where the urgent off-screen window is. |
| **Lock screen / suspend** | Layout must survive locking. GNOME **disables extensions on lock** unless they declare the `unlock-dialog` session mode. Decision: declare it and stay inactive while locked, and also persist state (see §7). |
| **Top bar** | Numbered workspace buttons in place of the Activities dots (§5.2), on by default. Optional indicator showing a minimap of the strip (dots for columns, highlight for the viewport), off by default. |
| **Settings** | libadwaita preferences window (gaps, presets, scroll policy, keybindings, float rules, animations). |
| **Animations** | Respect `org.gnome.desktop.interface enable-animations` and the Reduce Motion accessibility setting. |
| **Accessibility** | Keyboard-only use is a goal anyway. Focus changes must announce through the normal GNOME focus path so Orca works, and nothing should break the magnifier. |
| **Native tiling** | Turn off GNOME edge tiling (`org.gnome.mutter edge-tiling`) while the extension is on, and restore it on disable. |

---

## 7. Persistence

- State: per workspace/monitor, the ordered columns → tiles → (window identity, width, height weight), plus the scroll offset and focus.
- **In-session:** kept in memory, and also serialized on `disable()` so that a disable/enable cycle (lock screen, extension updates, a Shell restart on X11) restores the layout exactly. Windows are matched by `Meta.Window.get_stable_sequence()`, which stays the same for the whole session.
- **Across logins (v1.1):** best-effort restore by app-id + title heuristics when windows reappear. There is no Wayland session-restore protocol in GNOME today, so this is heuristic only.

---

## 8. Configuration (GSettings schema `org.gnome.shell.extensions.ondara`)

| Key | Type | Default |
|---|---|---|
| `gap`, `outer-margin` | int (px) | 16, 16 |
| `width-presets` | as | `['0.333','0.5','0.667','1.0']` |
| `default-column-width` | s | `'0.5'` |
| `scroll-policy` | enum | `minimal` |
| `center-single-column` | b | true |
| `new-window-position` | enum | `after-focused` |
| `move-mode` | enum | `tuck` (`swap`) |
| `focus-wrap`, `overflow-to-workspace` | b | false, false |
| `animation-duration-ms` | int | 200 |
| `resize-step` | d (fraction of viewport) | 0.1 |
| `border-width` | int (px) | 3 |
| `border-color` | s (`'accent'` or CSS color) | `'accent'` |
| `border-radius` | int (px) | 0 |
| `border-inactive-opacity` | d | 0.55 |
| `border-on-floating` | b | false |
| `manage-workspace-keys` | b | true (§5.1) |
| `numbered-workspace-indicator`, `numbered-workspace-keys` | b | true, true (§5.2) |
| `always-shown-workspaces` | i | 5, range 0–12 (§5.2) |
| `fixed-workspaces`, `workspace-count` | b, int (1–12) | true, 9 (§5.2) |
| `float-rules` | a{sv} / JSON string | shipped defaults |
| `keybinding-*` | as | per §4 (workspace switch/move keys excluded: they live in GNOME's own `org.gnome.desktop.wm.keybindings`, §5.1) |

---

## 9. Non-functional requirements

- **Performance:** a focus or move animation keeps up with the monitor's refresh rate (60–165 Hz) with 30+ windows on a strip. Layout computation is O(columns) and takes under 1 ms.
- **Robustness:** an exception in a signal handler must never take down the Shell. Wrap every handler, log errors, and degrade to "unmanage this window".
- **Clean disable:** `disable()` restores every window to a sensible floating position on-screen, removes all actors, signal handlers, and keybindings, and restores every GNOME setting it changed. This is required for extensions.gnome.org review.
- **Supported versions:** GNOME Shell **46–50** at launch (see §11.2). Wayland first. X11 only for versions that still ship it (≤ 48 on most distros).

---

## 10. Roadmap

| Milestone | Scope |
|---|---|
| **M0: Spike** (1–2 wks) | Prove the risky parts: placing windows off-screen without Mutter clamping them back (§12.1), smooth scroll animation, and taking over Super+arrow keys. |
| **M1: MVP** | One monitor, strip layout, all §4.1 bindings (including Super+Plus/Minus resize), tuck semantics, focus border, float rules, clean disable. |
| **M2: Daily driver** | Multi-monitor, the §4.2 bindings, prefs UI, persistence across disable/enable, Alt+Tab/overview correctness, width presets. |
| **M3: Polish** | Mouse drag-to-insert, touchpad gesture to scroll the strip (e.g., Super+two-finger scroll), minimap indicator, publish on extensions.gnome.org. |
| **v2 ideas** | Tabbed columns (tucked windows shown as tabs, one visible). A per-workspace dwindle/BSP layout mode. Per-app default widths. A D-Bus / CLI control API for scripting (`ondaractl focus right`). |

---

## 11. Technology recommendation

### 11.1 It has to be a GNOME Shell extension

On GNOME Wayland, **Mutter is the compositor and the window manager in the same process.** There's no protocol that lets an outside program move or resize other apps' windows: GNOME doesn't implement wlr-foreign-toplevel or any layout protocols, and X11 tricks like xdotool and wmctrl don't work on Wayland. Every working tiling solution for GNOME (PaperWM, Forge, Pop Shell, Tiling Shell) is a **GNOME Shell extension** running inside `gnome-shell`. The only way to "work anywhere GNOME works" is an extension.

### 11.2 Stack

| Layer | Choice | Why |
|---|---|---|
| Language | **TypeScript**, compiled to **ES modules** for GJS | Shell's runtime is GJS (SpiderMonkey). Types catch a lot of Mutter/Clutter API mistakes. Pop Shell and others ship TypeScript successfully. |
| Types | `@girs/gnome-shell`, `@girs/meta-*`, `@girs/clutter-*`, `@girs/st-*` | Generated GObject-introspection typings that track each GNOME version. |
| Build | `tsc` (or esbuild) → plain `.js` with **no bundling of shell imports** (`resource:///org/gnome/shell/...` and `gi://` imports stay external) | extensions.gnome.org reviewers want readable output. Keep it unminified. |
| Platform APIs | `Meta` (windows, workspaces, display), `Clutter` (animation and actors), `St` (UI widgets), `Shell` (keybinding action modes), `Gio.Settings` | These are the only real choices. |
| Prefs UI | GTK4 + **libadwaita** (`prefs.js`, `ExtensionPreferences`) | Required style for modern GNOME. |
| Config | GSettings schema, compiled with `glib-compile-schemas` | Native to GNOME. Changes apply live through `changed::` signals. |
| Tests | Keep the **layout engine pure** (no `gi://` imports) and unit-test it with **Vitest** in Node. Run integration smoke tests in a nested/devkit Shell. | You can't unit-test inside a running Shell easily. Most of the logic (tuck/expel, focus traversal, scroll math) is pure data. |
| Packaging | `gnome-extensions pack`, then submit to extensions.gnome.org. Optionally also publish distro packages (AUR, COPR). | EGO is how people actually install extensions. |

**Minimum version: GNOME 46.** GNOME 45 moved extensions to ES modules, so pre-45 support would need a second codebase. 46 covers Ubuntu 24.04 LTS. 47 = RHEL 10, 48 = Debian 13, 49/50 = current Fedora/Ubuntu interim releases. Add each new release to `metadata.json` `shell-version` only after testing it.

### 11.3 Architecture

```
src/
  extension.ts        enable()/disable(); wires everything, owns lifecycle
  core/               PURE: no gi imports, fully unit-tested
    model.ts          Strip / Column / Tile data structures
    ops.ts            focusLeft/Right/Up/Down, moveTuck, moveUpDown, resize...
    layout.ts         model + viewport geometry → target rects + scroll offset
  adapters/
    windows.ts        Meta.Window tracking: create/destroy/workspace/monitor signals
    apply.ts          target rects → move_resize_frame + Clutter animation
    keybindings.ts    Main.wm.addKeybinding, conflict override/restore
    workspaces.ts     workspace manager signals, switching
    overview.ts       Alt+Tab/overview/focus → scroll-into-view hooks
    settings.ts       GSettings wrapper
  ui/
    border.ts         focus border (St.Widget tracking the focused window actor)
    indicator.ts      optional minimap
prefs.ts              libadwaita preferences
schemas/              org.gnome.shell.extensions.ondara.gschema.xml
```

The data flow goes one way: **Mutter event or keybinding → `core/ops` mutates the model → `core/layout` computes target geometry → `adapters/apply` animates the real windows toward it.** Never read window geometry back into the model, except when a window refuses its assigned size.

---

## 12. GNOME gotchas and integration risks

### 12.1 Off-screen windows (highest risk, prove it in M0)
Mutter's placement constraints (`constrain_partially_onscreen` and related) can pull windows back on-screen. A scrolling WM needs windows well outside the monitor. Approaches to test:
- Move windows with `move_resize_frame(false, …)` (not a user op) and check that the positions hold on every target version.
- Fall back to what PaperWM does: animate **Clutter clones or actor translations** during scrolling, and only give the real frame its final position at the end.
- Columns that are fully off-screen and stuck at the edge: hide their actor (`opacity 0` / clone) so they don't show at the monitor edge.
- Check what multi-monitor setups do. A window that's "off-screen" to the right of monitor 1 is **on monitor 2**. Mutter will then assign it to that monitor, which changes which workspace or strip it belongs to and can show it there. This is the hardest multi-monitor problem. Possible fixes: clamp off-screen windows into a thin strip at the edge and hide them, or move them on the vertical axis away from neighboring monitors.

### 12.2 Keybinding conflicts
GNOME's default bindings (as of 46–50; check at runtime by scanning the schemas) take most of the keys:
- `Super+Left/Right` → `org.gnome.mutter.keybindings toggle-tiled-left/right`
- `Super+Up` → `org.gnome.desktop.wm.keybindings maximize`. `Super+Down` → `unmaximize`
- `Super+Shift+Left/Right/Up/Down` → `move-to-monitor-*`
- `Super+Alt+Left/Right`, `Ctrl+Alt+Left/Right`, `Super+Page_Up/Down` → workspace switching. Leave these alone. Ondara must not bind any of them, so GNOME's switcher keeps all its keys.
- `Ctrl+Super+Left/Right` and `Ctrl+Shift+Super+Left/Right` → not bound in stock GNOME, but often added to `switch-to-workspace-*` / `move-to-workspace-*` by users (as on the development machine) or grabbed by tiling extensions. Ondara wants them on GNOME's workspace keys (§5.1), so it only clears them from *other* owners.
- **Ubuntu's Tiling Assistant** (on by default on Ubuntu 23.10+) also grabs Super+arrows. It's installed on the development machine.
- **PaperWM** (also installed on the development machine) binds Super+Minus, Super+Shift+Minus, Super+R, Super+F, and Super+arrows. You can't run both at once. Disable PaperWM while developing Ondara, or detect it and refuse to enable.
- **Plus/Minus keys depend on the layout.** "Plus" is Shift+Equal on US layouts and its own key on others (for example, German). Bind the keysyms `equal`, `plus`, `KP_Add`, `minus`, and `KP_Subtract` rather than one accelerator. GNOME's magnifier uses Alt+Super+= / Alt+Super+- for zoom, so leave Alt combinations out.

On `enable()`: save the user's current values, clear the conflicting ones, and register ours (everything in §4 except the workspace keys, which go to GNOME per §5.1) with `Main.wm.addKeybinding(..., Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW, ...)`. On `disable()`: restore exactly what was saved. Save the backup to GSettings so a crash doesn't lose the user's bindings. Detect other tiling extensions (Tiling Assistant, Forge, PaperWM, Pop Shell, Tiling Shell) and warn in prefs or a notification instead of fighting them.

### 12.3 Lock screen disables extensions
GNOME calls `disable()` when locking and `enable()` when unlocking unless `metadata.json` declares `"session-modes": ["user", "unlock-dialog"]`. Without that, every lock means a full teardown and rebuild of the layout. Either declare it (and explain why in the EGO review notes) or make serialize/restore perfect. Do both.

### 12.4 Wayland development loop
On Wayland you can't restart the Shell (Alt+F2 `r` is X11 only), so testing changes in your real session means logging out. Use a nested session instead:
- GNOME 49+: `dbus-run-session gnome-shell --devkit` (needs the `mutter-devkit` package)
- GNOME 46–48: `dbus-run-session -- gnome-shell --nested --wayland`
- Logs: `journalctl -f -o cat /usr/bin/gnome-shell`. Inspector: Looking Glass (`lg`).

### 12.5 X11 is going away
GNOME 49 turned off the X11 session by default and 50 removes it. Develop and test on Wayland. Still test XWayland apps (Steam, older Electron apps, JetBrains IDEs, Wine) because they behave differently: size hints, odd frame extents, and no client-side decorations.

### 12.6 Frame rect vs. buffer rect
Apps with client-side decorations (GTK4/libadwaita) draw their shadows outside the visible frame. Do all layout math with `get_frame_rect()` and never with the actor or buffer size, or the gaps will look uneven between CSD and SSD apps.

### 12.7 Windows that won't do what they're told
- Minimum sizes (Settings, some Electron apps), fixed-size windows (`allows_resize() == false`), and terminals that snap to cell sizes. Center the window in its slot. Treat fixed-size windows as float candidates.
- Resizes are **asynchronous** on Wayland. The client acknowledges the size later. Animate toward the target and listen for `size-changed` instead of assuming it already happened.
- Apps that re-maximize themselves or restore their own saved geometry when they start (Firefox, Chrome, VS Code). Override after `first-frame` on the window actor, not on `window-created`, because at creation time the window has no geometry yet.

### 12.8 Window types to skip
Only tile windows with `Meta.WindowType.NORMAL` and no transient parent. Never tile override-redirect windows, `skip_taskbar` windows, the desktop-icons extension's window, Conky-style widgets, or the Shell's own windows.

### 12.9 Focus rules
- Wayland focus-stealing prevention (`xdg-activation`): apps can't always focus themselves. GNOME shows "X is ready" instead. Don't scroll for windows that didn't get focus.
- Respect `focus-mode` (click / sloppy / mouse). With sloppy focus, scrolling the strip under a stationary pointer changes focus. Ignore pointer-driven focus changes for a short time after a scroll.

### 12.10 Overview, Alt+Tab, and docks
GNOME's overview arranges thumbnails from real window positions. Dash to Dock and Ubuntu Dock activate windows directly. Hook `global.display`'s `notify::focus-window` (or patch `Main.activateWindow`) so any activation scrolls the strip to the window. Avoid monkey-patching Shell internals where possible, because those patches break between versions. Where patching is needed, keep it in `adapters/` behind a version check.

### 12.11 Mutter API changes every release
Mutter and Shell APIs change in small ways every six months (for example, the maximize/tiling APIs changed in 49, and actor/workspace helpers move around). Keep every Mutter call in `adapters/`, use feature detection (`if ('foo' in win)`) instead of version numbers, and run a smoke test per supported version in CI using containers or VMs with each Shell version.

### 12.12 extensions.gnome.org review rules
- Create nothing in the constructor or at import time. Everything goes in `enable()` and is fully undone in `disable()`.
- No synchronous subprocesses and no blocking file I/O on the main loop.
- Ship readable JS, not minified. Don't include `node_modules`.
- Explain why you need `unlock-dialog` if you declare it.

### 12.13 Drawing the focus border
- **How it's built:** an `St.Widget` with a CSS border, inserted into `global.window_group` **directly above the focused window's `Meta.WindowActor`** in stacking order. Its position is bound to the actor so it moves with the window during Clutter animations. PaperWM does something similar, parenting its `.paperwm-selection` widget to its own window clones.
- **Frame vs. actor geometry:** CSD windows have invisible shadow areas, so the actor is bigger than the visible window. Position the border from `get_frame_rect()`, converted into actor-relative coordinates, never from the actor's size (see §12.6).
- **Stacking:** when another window, a dialog, or a floating window is above the focused tile, the border must stay underneath it. Re-stack on `restacked` and hide the border while a modal dialog of the tile is open, or draw it around the dialog.
- **Accent color:** `-st-accent-color` and `St.Settings` accent support exist from GNOME **47**. On 46, fall back to a fixed blue default and the `border-color` setting.
- **Live resizes:** a Wayland client confirms new sizes asynchronously. Re-sync the border on `size-changed` and `position-changed` so it doesn't outline a size the window hasn't reached yet.
- **Screenshots and screencasts:** the border is a Shell actor, so it shows in full-screen screenshots, but not in single-window captures. That's expected.
- **Performance:** use one widget per monitor that gets moved around, not one per window, and don't redraw it every frame unless it's animating.

### 12.14 Other things that touch window management
- **GNOME touchpad gestures:** 3-finger horizontal swipe switches workspaces, which is fine. If you add a gesture for scrolling the strip, use a modifier (Super+scroll) or 4 fingers so it doesn't clash.
- **Fractional scaling and mixed DPI:** do layout in logical pixels, and handle `monitors-changed` and per-monitor scale.
- **Screen sharing and screenshots:** off-screen windows show up as black or stale in some window-capture portals. Note it as a known limitation.
- **Games and fullscreen apps:** don't tile them, and don't animate while a fullscreen window is unredirected.
- **Super key alone** opens the overview (`overlay-key`). Super+arrow combos don't trigger it, so leave it as is.

---

## 13. Open questions
1. If a workspace has a stacked column and the user switches tiles with Super+Up/Down, should the column scroll vertically like niri (tiles taller than the column) or always split the height evenly? **Proposal:** always split evenly in v1.
2. Should Super+Right at the end of the strip move to the next workspace? **Proposal:** a setting, off by default.
3. Moving windows across monitors: Super+Shift+Left/Right no longer goes to the neighboring monitor. **Proposal:** at the strip's edge, Super+Shift+Left/Right moves the window onto the neighboring monitor's strip. Also bind Super+Shift+Alt+arrows explicitly.
4. Tabbed tucking (OmniWM / niri tabbed columns) vs. split tucking: v1 ships split only. Is tabbed needed for v1?
