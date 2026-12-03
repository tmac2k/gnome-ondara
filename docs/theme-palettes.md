# Ondara Theme Palettes — Wallpaper Design Brief

All 33 themes bundled with Ondara, with the exact colors each one uses, for designing new wallpapers that match.

## Specs

- **Resolution:** 3840 × 2160 (4K, 16:9). Deliver as PNG (flat/gradient art) or high-quality JPG (illustrations/photo-like art).
- **Naming:** `<n>-<short-description>.<ext>`, e.g. `5-misty-pines.jpg`. The number orders them in the wallpaper picker.
- **Delivery:** one folder per theme, named with the theme's **id** below (e.g. `tokyo-night/`); wallpapers live in ondara-themes at `themes/<id>/backgrounds/`.
- **Readability:** windows, the top bar and the menu sit over the wallpaper. Keep the overall image close to the theme's **Background** tones and avoid busy, high-contrast detail behind the center of the screen.
- **Light themes** need light wallpapers; **dark themes** need dark ones.

### Existing wallpaper series

Most themes already have a set in these styles; new work can extend a series or start a new one:

| # | Style |
|---|---|
| 0 | plain — solid background color |
| 1 | glow — soft radial glow in the accent color |
| 2 | horizon — gradient horizon band |
| 3 | drift — soft abstract shapes |
| 4 | sweep — diagonal color sweep |
| 5 | scenic illustration matching the theme's mood |
| 6 | low-poly illustration |
| 7 | cyber / tech illustration |
| `<id>-01`…`06` | six-style set made with ChatGPT: geometric, pixel-art, anime-landscape, retro-poster, painterly, cinematic-scifi (listed after the numbered files) |

## How to read the palettes

| Role | Meaning |
|---|---|
| Background | Main window/desktop background — the theme's dominant tone |
| Darker / Dark background | Deeper shades (panels, sidebars) |
| Lighter background | Raised surfaces, hover states |
| Selection | Highlighted/selected items |
| Muted | Secondary text, comments |
| Foreground | Main text color |
| Accent | The theme's signature color |
| Window border | Active-window border; two values = a gradient from first to second |
| Hues | The theme's red/orange/yellow/green/cyan/blue/magenta palette; "bright" variants shown when different |

## Overview

| Theme | id | Mode | Background | Foreground | Accent | Window border |
|---|---|---|---|---|---|---|
| [Ayu Mirage](#ayu-mirage) | `ayu-mirage` | dark | `#1f2430` | `#cccac2` | `#ffcc66` | `#ffcc66` → `#73d0ff` |
| [Catppuccin](#catppuccin) | `catppuccin` | dark | `#1e1e2e` | `#cdd6f4` | `#89b4fa` | `#cba6f7` → `#89b4fa` |
| [Dark](#dark) | `dark` | dark | `#1e1e1e` | `#dcdcdc` | `#d4706a` | `#8c8c8c` → `#555555` |
| [Dracula](#dracula) | `dracula` | dark | `#282a36` | `#f8f8f2` | `#bd93f9` | `#bd93f9` → `#ff79c6` |
| [Everforest](#everforest) | `everforest` | dark | `#2c353a` | `#d3c6aa` | `#7fbbb3` | `#7fbbb3` → `#a7c080` |
| [GitHub Dark](#github-dark) | `github-dark` | dark | `#0d1117` | `#e6edf3` | `#58a6ff` | `#58a6ff` → `#bc8cff` |
| [Glacier](#glacier) | `glacier` | dark | `#0e1018` | `#c8d0e0` | `#80c8e0` | `#80c8e0` → `#b0a0d8` |
| [Gruvbox](#gruvbox) | `gruvbox` | dark | `#282828` | `#ebdbb2` | `#d79921` | `#fabd2f` → `#fe8019` |
| [Hackerman](#hackerman) | `hackerman` | dark | `#0b0c16` | `#ddf7ff` | `#82fb9c` | `#26a269` → `#2ec27e` |
| [Kanagawa](#kanagawa) | `kanagawa` | dark | `#1f1f28` | `#dcd7ba` | `#7e9cd8` | `#7e9cd8` → `#957fb8` |
| [Material Palenight](#palenight) | `palenight` | dark | `#292d3e` | `#a6accd` | `#c792ea` | `#c792ea` → `#82aaff` |
| [Monokai Pro](#monokai-pro) | `monokai-pro` | dark | `#2d2a2e` | `#fcfcfa` | `#ffd866` | `#ffd866` → `#ff6188` |
| [Night Owl](#night-owl) | `night-owl` | dark | `#011627` | `#d6deeb` | `#82aaff` | `#82aaff` → `#c792ea` |
| [Night Shift](#night-shift) | `night-shift` | dark | `#0f1619` | `#d0d8d7` | `#3a9e9e` | `#4fb8b8` → `#1f5a6a` |
| [Nightfox](#nightfox) | `nightfox` | dark | `#192330` | `#cdcecf` | `#719cd6` | `#719cd6` → `#63cdcf` |
| [Nord](#nord) | `nord` | dark | `#2e3440` | `#d8dee9` | `#88c0d0` | `#88c0d0` → `#81a1c1` |
| [One Dark](#one-dark) | `one-dark` | dark | `#282c34` | `#abb2bf` | `#61afef` | `#61afef` → `#c678dd` |
| [Solaris - Dark](#solaris-dark) | `solaris-dark` | dark | `#1b1226` | `#ddd3e8` | `#b48ee6` | `#b48ee6` → `#6a5acd` |
| [Solarized Dark](#solarized-dark) | `solarized-dark` | dark | `#002b36` | `#839496` | `#268bd2` | `#268bd2` → `#2aa198` |
| [Neon](#neon) | `neon` | dark | `#000000` | `#d1d1d1` | `#ba5aff` | `#ba5aff` → `#5ac8ff` |
| [Tokyo Night](#tokyo-night) | `tokyo-night` | dark | `#1a1b26` | `#c0caf5` | `#7aa2f7` | `#7aa2f7` → `#bb9af7` |
| [Catppuccin Latte](#catppuccin-latte) | `catppuccin-latte` | light | `#eff1f5` | `#4c4f69` | `#1e66f5` | `#8839ef` → `#1e66f5` |
| [Everforest Light](#everforest-light) | `everforest-light` | light | `#fdf6e3` | `#5c6a72` | `#3a94c5` | `#3a94c5` → `#8da101` |
| [Flexoki Light](#flexoki-light) | `flexoki-light` | light | `#fffcf0` | `#100f0f` | `#205ea6` | `#205ea6` → `#5e409d` |
| [GitHub Light](#github-light) | `github-light` | light | `#ffffff` | `#1f2328` | `#0969da` | `#0969da` → `#8250df` |
| [Gruvbox Light](#gruvbox-light) | `gruvbox-light` | light | `#fbf1c7` | `#3c3836` | `#b57614` | `#b57614` → `#af3a03` |
| [Kanagawa Lotus](#kanagawa-lotus) | `kanagawa-lotus` | light | `#f2ecbc` | `#545464` | `#4d699b` | `#4d699b` → `#624c83` |
| [One Light](#one-light) | `one-light` | light | `#fafafa` | `#383a42` | `#4078f2` | `#4078f2` → `#a626a4` |
| [Rosé Pine](#rose-pine) | `rose-pine` | light | `#faf4ed` | `#575279` | `#d7827e` | `#d7827e` → `#907aa9` |
| [Solaris - Light](#solaris-light) | `solaris-light` | light | `#faf4ed` | `#575279` | `#907aa9` | `#907aa9` → `#c4a7e7` |
| [Solarized Light](#solarized-light) | `solarized-light` | light | `#fdf6e3` | `#657b83` | `#268bd2` | `#268bd2` → `#2aa198` |
| [Tokyo Night Day](#tokyo-night-day) | `tokyo-night-day` | light | `#e1e2e7` | `#3760bf` | `#2e7de9` | `#2e7de9` → `#9854f1` |
| [White](#white) | `white` | light | `#f2f2ef` | `#222222` | `#c8401a` | `#c8401a` → `#a3a9ad` |

---

<a id="ayu-mirage"></a>

## Ayu Mirage

**id:** `ayu-mirage` · **mode:** dark

| Role | Hex |
|---|---|
| Background | `#1f2430` |
| Darker background | `#13161d` |
| Dark background | `#191e2a` |
| Lighter background | `#242936` |
| Selection | `#33415e` |
| Muted | `#6c7a8b` |
| Foreground | `#cccac2` |
| Accent | `#ffcc66` |
| Window border | `#ffcc66` → `#73d0ff` |

| Hue | Normal | Bright |
|---|---|---|
| Red | `#f28779` | `#f4998d` |
| Orange | `#ffad66` | — |
| Yellow | `#ffd173` | `#ffd888` |
| Green | `#d5ff80` | `#dbff93` |
| Cyan | `#95e6cb` | `#a5ead3` |
| Blue | `#73d0ff` | `#88d7ff` |
| Magenta | `#dfbfff` | `#e4c9ff` |

**Existing wallpapers (14):** `0-plain.png`, `1-glow.png`, `2-horizon.png`, `3-drift.png`, `4-sweep.png`, `5-desert-mirage.jpg`, `6-lowpoly-desert-road.jpg`, `7-cyber-satellite-dishes.jpg`, `ayu-mirage-01-geometric.jpg`, `ayu-mirage-02-pixel-art.jpg`, `ayu-mirage-03-anime-landscape.jpg`, `ayu-mirage-04-retro-poster.jpg`, `ayu-mirage-05-painterly.jpg`, `ayu-mirage-06-cinematic-scifi.jpg`

---

<a id="catppuccin"></a>

## Catppuccin

**id:** `catppuccin` · **mode:** dark

| Role | Hex |
|---|---|
| Background | `#1e1e2e` |
| Darker background | `#11111b` |
| Dark background | `#181825` |
| Lighter background | `#313244` |
| Selection | `#45475a` |
| Muted | `#585b70` |
| Foreground | `#cdd6f4` |
| Accent | `#89b4fa` |
| Window border | `#cba6f7` → `#89b4fa` |

| Hue | Normal | Bright |
|---|---|---|
| Red | `#f38ba8` | — |
| Orange | `#fab387` | — |
| Yellow | `#f9e2af` | — |
| Green | `#a6e3a1` | — |
| Cyan | `#94e2d5` | — |
| Blue | `#89b4fa` | — |
| Magenta | `#f5c2e7` | — |
| Brown | `#f2cdcd` | — |

**Existing wallpapers (11):** `0-glow.png`, `1-horizon.png`, `2-drift.png`, `6-lowpoly-stargazing-cat.jpg`, `7-cyber-robot.jpg`, `catppuccin-01-geometric.jpg`, `catppuccin-02-pixel-art.jpg`, `catppuccin-03-anime-landscape.jpg`, `catppuccin-04-retro-poster.jpg`, `catppuccin-05-painterly.jpg`, `catppuccin-06-cinematic-scifi.jpg`

---

<a id="dark"></a>

## Dark

**id:** `dark` · **mode:** dark

| Role | Hex |
|---|---|
| Background | `#1e1e1e` |
| Darker background | `#121212` |
| Dark background | `#181818` |
| Lighter background | `#2a2a2a` |
| Selection | `#3a3a3a` |
| Muted | `#8e8e8e` |
| Foreground | `#dcdcdc` |
| Accent | `#d4706a` |
| Window border | `#8c8c8c` → `#555555` |

| Hue | Normal | Bright |
|---|---|---|
| Red | `#c25b55` | `#d4706a` |
| Orange | `#e08a5c` | `#eba077` |
| Yellow | `#dcb36f` | `#ecc98a` |
| Green | `#a9b48a` | `#bcc69f` |
| Cyan | `#cdb9a5` | `#ddcdbd` |
| Blue | `#e6a27f` | `#f0bc9e` |
| Magenta | `#c27d96` | `#d991aa` |
| Brown | `#8a6a55` | — |

**Existing wallpapers (9):** `0-plain.png`, `6-lowpoly-coral-peak.jpg`, `7-cyber-mainframe.jpg`, `dark-01-geometric.jpg`, `dark-02-pixel-art.jpg`, `dark-03-anime-landscape.jpg`, `dark-04-retro-poster.jpg`, `dark-05-painterly.jpg`, `dark-06-cinematic-scifi.jpg`

---

<a id="dracula"></a>

## Dracula

**id:** `dracula` · **mode:** dark

| Role | Hex |
|---|---|
| Background | `#282a36` |
| Darker background | `#181920` |
| Dark background | `#21222c` |
| Lighter background | `#44475a` |
| Selection | `#44475a` |
| Muted | `#6272a4` |
| Foreground | `#f8f8f2` |
| Accent | `#bd93f9` |
| Window border | `#bd93f9` → `#ff79c6` |

| Hue | Normal | Bright |
|---|---|---|
| Red | `#ff5555` | `#ff6f6f` |
| Orange | `#ffb86c` | — |
| Yellow | `#f1fa8c` | `#f3fb9d` |
| Green | `#50fa7b` | `#6afb8f` |
| Cyan | `#8be9fd` | `#9cecfd` |
| Blue | `#bd93f9` | `#c7a3fa` |
| Magenta | `#ff79c6` | `#ff8dcf` |

**Existing wallpapers (14):** `0-plain.png`, `1-glow.png`, `2-horizon.png`, `3-drift.png`, `4-sweep.png`, `5-moonlit-castle.jpg`, `6-lowpoly-crane-dusk.jpg`, `7-cyber-retro-computer.jpg`, `dracula-01-geometric.jpg`, `dracula-02-pixel-art.jpg`, `dracula-03-anime-landscape.jpg`, `dracula-04-retro-poster.jpg`, `dracula-05-painterly.jpg`, `dracula-06-cinematic-scifi.jpg`

---

<a id="everforest"></a>

## Everforest

**id:** `everforest` · **mode:** dark

| Role | Hex |
|---|---|
| Background | `#2c353a` |
| Darker background | `#1b2023` |
| Dark background | `#242b2f` |
| Lighter background | `#343f44` |
| Selection | `#3a515d` |
| Muted | `#7a8478` |
| Foreground | `#d3c6aa` |
| Accent | `#7fbbb3` |
| Window border | `#7fbbb3` → `#a7c080` |

| Hue | Normal | Bright |
|---|---|---|
| Red | `#e67e80` | `#ec9ea0` |
| Orange | `#e69875` | `#ecb298` |
| Yellow | `#dbbc7f` | `#e4cd9f` |
| Green | `#a7c080` | `#bdd0a0` |
| Cyan | `#83c092` | `#a2d0ad` |
| Blue | `#7fbbb3` | `#9fccc6` |
| Magenta | `#d699b6` | `#e0b3c8` |
| Brown | `#9c7d52` | — |

**Existing wallpapers (9):** `0-plain.png`, `6-lowpoly-forest-waterfall.jpg`, `7-cyber-circuit-city.jpg`, `everforest-01-geometric.jpg`, `everforest-02-pixel-art.jpg`, `everforest-03-anime-landscape.jpg`, `everforest-04-retro-poster.jpg`, `everforest-05-painterly.jpg`, `everforest-06-cinematic-scifi.jpg`

---

<a id="github-dark"></a>

## GitHub Dark

**id:** `github-dark` · **mode:** dark

| Role | Hex |
|---|---|
| Background | `#0d1117` |
| Darker background | `#080a0e` |
| Dark background | `#010409` |
| Lighter background | `#161b22` |
| Selection | `#1f3a5f` |
| Muted | `#8b949e` |
| Foreground | `#e6edf3` |
| Accent | `#58a6ff` |
| Window border | `#58a6ff` → `#bc8cff` |

| Hue | Normal | Bright |
|---|---|---|
| Red | `#ff7b72` | `#ff8f87` |
| Orange | `#ffa657` | — |
| Yellow | `#d29922` | `#d9a843` |
| Green | `#3fb950` | `#5cc46a` |
| Cyan | `#39c5cf` | `#57ced6` |
| Blue | `#58a6ff` | `#71b3ff` |
| Magenta | `#bc8cff` | `#c69dff` |

**Existing wallpapers (14):** `0-plain.png`, `1-glow.png`, `2-horizon.png`, `3-drift.png`, `4-sweep.png`, `5-nebula.jpg`, `6-lowpoly-observatory.jpg`, `7-cyber-chip.jpg`, `github-dark-01-geometric.jpg`, `github-dark-02-pixel-art.jpg`, `github-dark-03-anime-landscape.jpg`, `github-dark-04-retro-poster.jpg`, `github-dark-05-painterly.jpg`, `github-dark-06-cinematic-scifi.jpg`

---

<a id="glacier"></a>

## Glacier

**id:** `glacier` · **mode:** dark

| Role | Hex |
|---|---|
| Background | `#0e1018` |
| Darker background | `#07080d` |
| Dark background | `#0a0c12` |
| Lighter background | `#1e2430` |
| Selection | `#1e2430` |
| Muted | `#4a5468` |
| Foreground | `#c8d0e0` |
| Accent | `#80c8e0` |
| Window border | `#80c8e0` → `#b0a0d8` |

| Hue | Normal | Bright |
|---|---|---|
| Red | `#c46c78` | `#d88898` |
| Orange | `#d0a888` | — |
| Yellow | `#d4b878` | `#e0c888` |
| Green | `#90c8a0` | `#a8d8b4` |
| Cyan | `#78b8b0` | `#90d0c8` |
| Blue | `#80c8e0` | `#98d8f0` |
| Magenta | `#b0a0d8` | `#c4b4e8` |
| Brown | `#d0909c` | — |

**Existing wallpapers (27):** `0-dark-teal-vignette.jpg`, `0-glow.png`, `0-wall.png`, `1-glow.png`, `1-horizon.png`, `2-drift.png`, `6-lowpoly-icebergs-orca.jpg`, `7-cyber-shield.jpg`, `ai-waves-01.png`, `ai-waves-02.png`, `ai-waves-03.png`, `cinematic-teal-blurred-city-05.png`, `cinematic-teal-concrete-wall-04.png`, `cinematic-teal-diagonal-01.png`, `cinematic-teal-light-bars-03.png`, `cinematic-teal-lobby-wallpaper.png`, `cinematic-teal-particle-wave-08.png`, `cinematic-teal-rainy-street-06.png`, `glacier-01-geometric.jpg`, `glacier-02-pixel-art.jpg`, `glacier-03-anime-landscape.jpg`, `glacier-04-retro-poster.jpg`, `glacier-05-painterly.jpg`, `glacier-06-cinematic-scifi.jpg`, `midnight-blue-gradient.jpeg`, `navy-glow-gradient.jpg`, `teal-grunge-spotlight.jpg`

---

<a id="gruvbox"></a>

## Gruvbox

**id:** `gruvbox` · **mode:** dark

| Role | Hex |
|---|---|
| Background | `#282828` |
| Darker background | `#141617` |
| Dark background | `#1d2021` |
| Lighter background | `#3c3836` |
| Selection | `#504945` |
| Muted | `#928374` |
| Foreground | `#ebdbb2` |
| Accent | `#d79921` |
| Window border | `#fabd2f` → `#fe8019` |

| Hue | Normal | Bright |
|---|---|---|
| Red | `#cc241d` | `#fb4934` |
| Orange | `#d65d0e` | — |
| Yellow | `#d79921` | `#fabd2f` |
| Green | `#98971a` | `#b8bb26` |
| Cyan | `#689d6a` | `#8ec07c` |
| Blue | `#458588` | `#83a598` |
| Magenta | `#b16286` | `#d3869b` |
| Brown | `#a96b2c` | — |

**Existing wallpapers (11):** `0-glow.png`, `1-horizon.png`, `2-drift.png`, `6-lowpoly-bear-ridge.jpg`, `7-cyber-mainframe.jpg`, `gruvbox-01-geometric.jpg`, `gruvbox-02-pixel-art.jpg`, `gruvbox-03-anime-landscape.jpg`, `gruvbox-04-retro-poster.jpg`, `gruvbox-05-painterly.jpg`, `gruvbox-06-cinematic-scifi.jpg`

---

<a id="hackerman"></a>

## Hackerman

**id:** `hackerman` · **mode:** dark

| Role | Hex |
|---|---|
| Background | `#0b0c16` |
| Darker background | `#06060c` |
| Dark background | `#080910` |
| Lighter background | `#151828` |
| Selection | `#1f253a` |
| Muted | `#2d3450` |
| Foreground | `#ddf7ff` |
| Accent | `#82fb9c` |
| Window border | `#26a269` → `#2ec27e` |

| Hue | Normal | Bright |
|---|---|---|
| Red | `#50f872` | `#85ff9d` |
| Orange | `#50f7a3` | — |
| Yellow | `#50f7d4` | `#a4ffec` |
| Green | `#4fe88f` | `#9cf7c2` |
| Cyan | `#7cf8f7` | `#d1fffe` |
| Blue | `#829dd4` | `#c4d2ed` |
| Magenta | `#86a7df` | `#cddbf4` |
| Brown | `#287b51` | — |

**Existing wallpapers (24):** `0-dark-teal-vignette.jpg`, `0-wall.png`, `1-glow.png`, `6-lowpoly-neon-grid-city.jpg`, `7-cyber-hacker.jpg`, `ai-waves-01.png`, `ai-waves-02.png`, `ai-waves-03.png`, `cinematic-teal-blurred-city-05.png`, `cinematic-teal-concrete-wall-04.png`, `cinematic-teal-diagonal-01.png`, `cinematic-teal-light-bars-03.png`, `cinematic-teal-lobby-wallpaper.png`, `cinematic-teal-particle-wave-08.png`, `cinematic-teal-rainy-street-06.png`, `hackerman-01-geometric.jpg`, `hackerman-02-pixel-art.jpg`, `hackerman-03-anime-landscape.jpg`, `hackerman-04-retro-poster.jpg`, `hackerman-05-painterly.jpg`, `hackerman-06-cinematic-scifi.jpg`, `midnight-blue-gradient.jpeg`, `navy-glow-gradient.jpg`, `teal-grunge-spotlight.jpg`

---

<a id="kanagawa"></a>

## Kanagawa

**id:** `kanagawa` · **mode:** dark

| Role | Hex |
|---|---|
| Background | `#1f1f28` |
| Darker background | `#131318` |
| Dark background | `#16161d` |
| Lighter background | `#2a2a37` |
| Selection | `#2d4f67` |
| Muted | `#727169` |
| Foreground | `#dcd7ba` |
| Accent | `#7e9cd8` |
| Window border | `#7e9cd8` → `#957fb8` |

| Hue | Normal | Bright |
|---|---|---|
| Red | `#c34043` | `#cc5d5f` |
| Orange | `#ffa066` | — |
| Yellow | `#c0a36e` | `#c9b184` |
| Green | `#76946a` | `#8ba480` |
| Cyan | `#6a9589` | `#80a59b` |
| Blue | `#7e9cd8` | `#91abde` |
| Magenta | `#957fb8` | `#a592c3` |

**Existing wallpapers (14):** `0-plain.png`, `1-glow.png`, `2-horizon.png`, `3-drift.png`, `4-sweep.png`, `5-dusk-wave.jpg`, `6-lowpoly-temple-swell.jpg`, `7-cyber-fiber-river.jpg`, `kanagawa-01-geometric.jpg`, `kanagawa-02-pixel-art.jpg`, `kanagawa-03-anime-landscape.jpg`, `kanagawa-04-retro-poster.jpg`, `kanagawa-05-painterly.jpg`, `kanagawa-06-cinematic-scifi.jpg`

---

<a id="palenight"></a>

## Material Palenight

**id:** `palenight` · **mode:** dark

| Role | Hex |
|---|---|
| Background | `#292d3e` |
| Darker background | `#191b25` |
| Dark background | `#202331` |
| Lighter background | `#34324a` |
| Selection | `#444267` |
| Muted | `#676e95` |
| Foreground | `#a6accd` |
| Accent | `#c792ea` |
| Window border | `#c792ea` → `#82aaff` |

| Hue | Normal | Bright |
|---|---|---|
| Red | `#f07178` | `#f2868c` |
| Orange | `#f78c6c` | — |
| Yellow | `#ffcb6b` | `#ffd381` |
| Green | `#c3e88d` | `#cceb9e` |
| Cyan | `#89ddff` | `#9be2ff` |
| Blue | `#82aaff` | `#95b7ff` |
| Magenta | `#c792ea` | `#cfa2ed` |

**Existing wallpapers (14):** `0-plain.png`, `1-glow.png`, `2-horizon.png`, `3-drift.png`, `4-sweep.png`, `5-lavender-clouds.jpg`, `6-lowpoly-deer-lake.jpg`, `7-cyber-keyboard-landscape.jpg`, `palenight-01-geometric.jpg`, `palenight-02-pixel-art.jpg`, `palenight-03-anime-landscape.jpg`, `palenight-04-retro-poster.jpg`, `palenight-05-painterly.jpg`, `palenight-06-cinematic-scifi.jpg`

---

<a id="monokai-pro"></a>

## Monokai Pro

**id:** `monokai-pro` · **mode:** dark

| Role | Hex |
|---|---|
| Background | `#2d2a2e` |
| Darker background | `#1b191c` |
| Dark background | `#221f22` |
| Lighter background | `#403e41` |
| Selection | `#5b595c` |
| Muted | `#727072` |
| Foreground | `#fcfcfa` |
| Accent | `#ffd866` |
| Window border | `#ffd866` → `#ff6188` |

| Hue | Normal | Bright |
|---|---|---|
| Red | `#ff6188` | `#ff799a` |
| Orange | `#fc9867` | — |
| Yellow | `#ffd866` | `#ffde7d` |
| Green | `#a9dc76` | `#b6e18b` |
| Cyan | `#78dce8` | `#8ce1eb` |
| Blue | `#78dce8` | `#8ce1eb` |
| Magenta | `#ab9df2` | `#b8acf4` |

**Existing wallpapers (14):** `0-plain.png`, `1-glow.png`, `2-horizon.png`, `3-drift.png`, `4-sweep.png`, `5-retro-sunset.jpg`, `6-lowpoly-desert-sunset.jpg`, `7-cyber-retro-computer.jpg`, `monokai-pro-01-geometric.jpg`, `monokai-pro-02-pixel-art.jpg`, `monokai-pro-03-anime-landscape.jpg`, `monokai-pro-04-retro-poster.jpg`, `monokai-pro-05-painterly.jpg`, `monokai-pro-06-cinematic-scifi.jpg`

---

<a id="night-owl"></a>

## Night Owl

**id:** `night-owl` · **mode:** dark

| Role | Hex |
|---|---|
| Background | `#011627` |
| Darker background | `#010d17` |
| Dark background | `#010e1a` |
| Lighter background | `#0b2942` |
| Selection | `#1d3b53` |
| Muted | `#637777` |
| Foreground | `#d6deeb` |
| Accent | `#82aaff` |
| Window border | `#82aaff` → `#c792ea` |

| Hue | Normal | Bright |
|---|---|---|
| Red | `#ef5350` | `#f16d6a` |
| Orange | `#f78c6c` | — |
| Yellow | `#ecc48d` | `#efcd9e` |
| Green | `#addb67` | `#b9e07e` |
| Cyan | `#7fdbca` | `#92e0d2` |
| Blue | `#82aaff` | `#95b7ff` |
| Magenta | `#c792ea` | `#cfa2ed` |

**Existing wallpapers (14):** `0-plain.png`, `1-glow.png`, `2-horizon.png`, `3-drift.png`, `4-sweep.png`, `5-midnight-owl.jpg`, `6-lowpoly-owl-moon.jpg`, `7-cyber-network-globe.jpg`, `night-owl-01-geometric.jpg`, `night-owl-02-pixel-art.jpg`, `night-owl-03-anime-landscape.jpg`, `night-owl-04-retro-poster.jpg`, `night-owl-05-painterly.jpg`, `night-owl-06-cinematic-scifi.jpg`

---

<a id="night-shift"></a>

## Night Shift

**id:** `night-shift` · **mode:** dark

| Role | Hex |
|---|---|
| Background | `#0f1619` |
| Darker background | `#070b0d` |
| Dark background | `#0b1114` |
| Lighter background | `#18252a` |
| Selection | `#1d3a3e` |
| Muted | `#55707a` |
| Foreground | `#d0d8d7` |
| Accent | `#3a9e9e` |
| Window border | `#4fb8b8` → `#1f5a6a` |

| Hue | Normal | Bright |
|---|---|---|
| Red | `#c8484c` | `#e06a6e` |
| Orange | `#c98a5e` | `#e0a67e` |
| Yellow | `#c9b07a` | `#e0cb98` |
| Green | `#6fa58a` | `#8fc4a8` |
| Cyan | `#3fa7a7` | `#7fd0cc` |
| Blue | `#5a7fd6` | `#7f9ee6` |
| Magenta | `#8a7fc0` | `#a79ddb` |
| Brown | `#6e5444` | — |

**Existing wallpapers (24):** `0-dark-teal-vignette.jpg`, `0-wall.png`, `1-glow.png`, `6-lowpoly-night-train.jpg`, `7-cyber-server-corridor.jpg`, `ai-waves-01.png`, `ai-waves-02.png`, `ai-waves-03.png`, `cinematic-teal-blurred-city-05.png`, `cinematic-teal-concrete-wall-04.png`, `cinematic-teal-diagonal-01.png`, `cinematic-teal-light-bars-03.png`, `cinematic-teal-lobby-wallpaper.png`, `cinematic-teal-particle-wave-08.png`, `cinematic-teal-rainy-street-06.png`, `midnight-blue-gradient.jpeg`, `navy-glow-gradient.jpg`, `night-shift-01-geometric.jpg`, `night-shift-02-pixel-art.jpg`, `night-shift-03-anime-landscape.jpg`, `night-shift-04-retro-poster.jpg`, `night-shift-05-painterly.jpg`, `night-shift-06-cinematic-scifi.jpg`, `teal-grunge-spotlight.jpg`

---

<a id="nightfox"></a>

## Nightfox

**id:** `nightfox` · **mode:** dark

| Role | Hex |
|---|---|
| Background | `#192330` |
| Darker background | `#0f151d` |
| Dark background | `#131a24` |
| Lighter background | `#29394f` |
| Selection | `#2b3b51` |
| Muted | `#738091` |
| Foreground | `#cdcecf` |
| Accent | `#719cd6` |
| Window border | `#719cd6` → `#63cdcf` |

| Hue | Normal | Bright |
|---|---|---|
| Red | `#c94f6d` | `#d16983` |
| Orange | `#f4a261` | — |
| Yellow | `#dbc074` | `#e0c989` |
| Green | `#81b29a` | `#94bea9` |
| Cyan | `#63cdcf` | `#7ad5d6` |
| Blue | `#719cd6` | `#86abdc` |
| Magenta | `#9d79d6` | `#ac8ddc` |

**Existing wallpapers (14):** `0-plain.png`, `1-glow.png`, `2-horizon.png`, `3-drift.png`, `4-sweep.png`, `5-misty-pines.jpg`, `6-lowpoly-fox-pines.jpg`, `7-cyber-drone.jpg`, `nightfox-01-geometric.jpg`, `nightfox-02-pixel-art.jpg`, `nightfox-03-anime-landscape.jpg`, `nightfox-04-retro-poster.jpg`, `nightfox-05-painterly.jpg`, `nightfox-06-cinematic-scifi.jpg`

---

<a id="nord"></a>

## Nord

**id:** `nord` · **mode:** dark

| Role | Hex |
|---|---|
| Background | `#2e3440` |
| Darker background | `#1c1f26` |
| Dark background | `#272c36` |
| Lighter background | `#3b4252` |
| Selection | `#434c5e` |
| Muted | `#616e88` |
| Foreground | `#d8dee9` |
| Accent | `#88c0d0` |
| Window border | `#88c0d0` → `#81a1c1` |

| Hue | Normal | Bright |
|---|---|---|
| Red | `#bf616a` | `#c97980` |
| Orange | `#d08770` | — |
| Yellow | `#ebcb8b` | `#eed39c` |
| Green | `#a3be8c` | `#b1c89d` |
| Cyan | `#88c0d0` | `#9ac9d7` |
| Blue | `#81a1c1` | `#94afca` |
| Magenta | `#b48ead` | `#bf9fb9` |

**Existing wallpapers (14):** `0-plain.png`, `1-glow.png`, `2-horizon.png`, `3-drift.png`, `4-sweep.png`, `5-arctic-fjord.jpg`, `6-lowpoly-wolf-aurora.jpg`, `7-cyber-satellite.jpg`, `nord-01-geometric.jpg`, `nord-02-pixel-art.jpg`, `nord-03-anime-landscape.jpg`, `nord-04-retro-poster.jpg`, `nord-05-painterly.jpg`, `nord-06-cinematic-scifi.jpg`

---

<a id="one-dark"></a>

## One Dark

**id:** `one-dark` · **mode:** dark

| Role | Hex |
|---|---|
| Background | `#282c34` |
| Darker background | `#181a1f` |
| Dark background | `#21252b` |
| Lighter background | `#2c313a` |
| Selection | `#3e4451` |
| Muted | `#5c6370` |
| Foreground | `#abb2bf` |
| Accent | `#61afef` |
| Window border | `#61afef` → `#c678dd` |

| Hue | Normal | Bright |
|---|---|---|
| Red | `#e06c75` | `#e5828a` |
| Orange | `#d19a66` | — |
| Yellow | `#e5c07b` | `#e9c98f` |
| Green | `#98c379` | `#a7cc8d` |
| Cyan | `#56b6c2` | `#6fc1cb` |
| Blue | `#61afef` | `#79bbf1` |
| Magenta | `#c678dd` | `#cf8ce2` |

**Existing wallpapers (14):** `0-plain.png`, `1-glow.png`, `2-horizon.png`, `3-drift.png`, `4-sweep.png`, `5-glass-planes.jpg`, `6-lowpoly-layered-ridges.jpg`, `7-cyber-node-network.jpg`, `one-dark-01-geometric.jpg`, `one-dark-02-pixel-art.jpg`, `one-dark-03-anime-landscape.jpg`, `one-dark-04-retro-poster.jpg`, `one-dark-05-painterly.jpg`, `one-dark-06-cinematic-scifi.jpg`

---

<a id="solaris-dark"></a>

## Solaris - Dark

**id:** `solaris-dark` · **mode:** dark

| Role | Hex |
|---|---|
| Background | `#1b1226` |
| Darker background | `#100a17` |
| Dark background | `#150e1e` |
| Lighter background | `#2a1f38` |
| Selection | `#3e2d55` |
| Muted | `#7a6a8f` |
| Foreground | `#ddd3e8` |
| Accent | `#b48ee6` |
| Window border | `#b48ee6` → `#6a5acd` |

| Hue | Normal | Bright |
|---|---|---|
| Red | `#e0707f` | `#f0909c` |
| Orange | `#e09a6a` | `#f0b48a` |
| Yellow | `#e3c47a` | `#f0d898` |
| Green | `#8fbf8f` | `#aad6aa` |
| Cyan | `#7cc4c4` | `#9edcdc` |
| Blue | `#8a9be8` | `#a8b6f4` |
| Magenta | `#c39be8` | `#d8b8f4` |
| Brown | `#a07a5a` | — |

**Existing wallpapers (18):** `0-glow.png`, `1-horizon.png`, `2-drift.png`, `3-cde-bricks.png`, `4-cde-mauve.png`, `6-lowpoly-ringed-planet.jpg`, `7-cyber-chip.jpg`, `solaris-dark-01-geometric.jpg`, `solaris-dark-02-pixel-art.jpg`, `solaris-dark-03-anime-landscape.jpg`, `solaris-dark-04-retro-poster.jpg`, `solaris-dark-05-painterly.jpg`, `solaris-dark-06-cinematic-scifi.jpg`, `Solaris_03_Purple_Cyberpunk_Skyline_4K_3840x2160.png`, `Solaris_07_Framed_Futuristic_Skyline_4K_3840x2160.png`, `Solaris_08_Purple_Nebula_4K_3840x2160.png`, `Solaris_09_Minimalist_Violet_Horizon_4K_3840x2160.png`, `Solaris_Purple_Sunset_01_4K_3840x2160.png`

---

<a id="solarized-dark"></a>

## Solarized Dark

**id:** `solarized-dark` · **mode:** dark

| Role | Hex |
|---|---|
| Background | `#002b36` |
| Darker background | `#001a20` |
| Dark background | `#00212b` |
| Lighter background | `#073642` |
| Selection | `#0a4555` |
| Muted | `#586e75` |
| Foreground | `#839496` |
| Accent | `#268bd2` |
| Window border | `#268bd2` → `#2aa198` |

| Hue | Normal | Bright |
|---|---|---|
| Red | `#dc322f` | `#e1514e` |
| Orange | `#cb4b16` | — |
| Yellow | `#b58900` | `#c09b26` |
| Green | `#859900` | `#97a826` |
| Cyan | `#2aa198` | `#4aafa7` |
| Blue | `#268bd2` | `#479cd9` |
| Magenta | `#d33682` | `#da5495` |

**Existing wallpapers (14):** `0-plain.png`, `1-glow.png`, `2-horizon.png`, `3-drift.png`, `4-sweep.png`, `5-deep-ocean.jpg`, `6-lowpoly-lighthouse.jpg`, `7-cyber-server-corridor.jpg`, `solarized-dark-01-geometric.jpg`, `solarized-dark-02-pixel-art.jpg`, `solarized-dark-03-anime-landscape.jpg`, `solarized-dark-04-retro-poster.jpg`, `solarized-dark-05-painterly.jpg`, `solarized-dark-06-cinematic-scifi.jpg`

---

<a id="neon"></a>

## Neon

**id:** `neon` · **mode:** dark

| Role | Hex |
|---|---|
| Background | `#000000` |
| Darker background | `#000000` |
| Dark background | `#000000` |
| Lighter background | `#2f2f2f` |
| Selection | `#2f2f2f` |
| Muted | `#707070` |
| Foreground | `#d1d1d1` |
| Accent | `#ba5aff` |
| Window border | `#ba5aff` → `#5ac8ff` |

| Hue | Normal | Bright |
|---|---|---|
| Red | `#ba5aff` | — |
| Orange | `#905aff` | — |
| Yellow | `#685aff` | — |
| Green | `#905aff` | — |
| Cyan | `#5ac8ff` | — |
| Blue | `#5c78ff` | — |
| Magenta | `#5ea2ff` | — |
| Brown | `#685aff` | — |

**Existing wallpapers (23):** `0-wallpaper_6_4k_3840x2160.png`, `1-neon-noir-overlook-with-sports-car.png`, `2-neon-waterfront-skyline-at-dusk.png`, `3-neon-rain-city-street.png`, `4-neon-magenta-cosmic-haze.png`, `6-lowpoly-eagle.jpg`, `7-cyber-hacker.jpg`, `Neon Reflections Over the Cyberpunk Skyline-2.png`, `Neon Skyline Over Reflective Terrace-1.png`, `neon-01-geometric.jpg`, `neon-02-pixel-art.jpg`, `neon-03-anime-landscape.jpg`, `neon-04-retro-poster.jpg`, `neon-05-painterly.jpg`, `neon-06-cinematic-scifi.jpg`, `Neon_Cyberpunk_Skyline_4K_3840x2160.png`, `Neon_Skyline_Terrace_4K_3840x2160.png`, `Rainy_Cyberpunk_Walkway_4K_3840x2160.png`, `UNIX_cyberpunk_wallpaper_4K_3840x2160.png`, `wallpaper_02_glass_pavilion_4k_3840x2160.png`, `wallpaper_05_4K_3840x2160.png`, `wallpaper_7_4k_3840x2160.png`, `wallpaper_10_4k_3840x2160.png`

---

<a id="tokyo-night"></a>

## Tokyo Night

**id:** `tokyo-night` · **mode:** dark

| Role | Hex |
|---|---|
| Background | `#1a1b26` |
| Darker background | `#101017` |
| Dark background | `#16161e` |
| Lighter background | `#292e42` |
| Selection | `#33467c` |
| Muted | `#565f89` |
| Foreground | `#c0caf5` |
| Accent | `#7aa2f7` |
| Window border | `#7aa2f7` → `#bb9af7` |

| Hue | Normal | Bright |
|---|---|---|
| Red | `#f7768e` | `#f88b9f` |
| Orange | `#ff9e64` | — |
| Yellow | `#e0af68` | `#e5bb7f` |
| Green | `#9ece6a` | `#add580` |
| Cyan | `#7dcfff` | `#91d6ff` |
| Blue | `#7aa2f7` | `#8eb0f8` |
| Magenta | `#bb9af7` | `#c5a9f8` |

**Existing wallpapers (14):** `0-plain.png`, `1-glow.png`, `2-horizon.png`, `3-drift.png`, `4-sweep.png`, `5-neon-rain.jpg`, `6-lowpoly-pagoda-moon.jpg`, `7-cyber-cyber-skyline.jpg`, `tokyo-night-01-geometric.jpg`, `tokyo-night-02-pixel-art.jpg`, `tokyo-night-03-anime-landscape.jpg`, `tokyo-night-04-retro-poster.jpg`, `tokyo-night-05-painterly.jpg`, `tokyo-night-06-cinematic-scifi.jpg`

---

<a id="catppuccin-latte"></a>

## Catppuccin Latte

**id:** `catppuccin-latte` · **mode:** light

| Role | Hex |
|---|---|
| Background | `#eff1f5` |
| Darker background | `#dce0e8` |
| Dark background | `#e6e9ef` |
| Lighter background | `#ccd0da` |
| Selection | `#acb0be` |
| Muted | `#9ca0b0` |
| Foreground | `#4c4f69` |
| Accent | `#1e66f5` |
| Window border | `#8839ef` → `#1e66f5` |

| Hue | Normal | Bright |
|---|---|---|
| Red | `#d20f39` | — |
| Orange | `#fe640b` | — |
| Yellow | `#df8e1d` | — |
| Green | `#40a02b` | — |
| Cyan | `#179299` | — |
| Blue | `#1e66f5` | — |
| Magenta | `#ea76cb` | — |
| Brown | `#dd7878` | — |

**Existing wallpapers (9):** `0-glow.png`, `1-horizon.png`, `2-drift.png`, `6-lowpoly-hill-village.jpg`, `7-cyber-robot.jpg`, `catppuccin-latte-01-geometric.jpg`, `catppuccin-latte-02-pixel-art.jpg`, `catppuccin-latte-03-anime-landscape.jpg`, `catppuccin-latte-04-retro-poster.jpg`

---

<a id="everforest-light"></a>

## Everforest Light

**id:** `everforest-light` · **mode:** light

| Role | Hex |
|---|---|
| Background | `#fdf6e3` |
| Darker background | `#989488` |
| Dark background | `#f4f0d9` |
| Lighter background | `#e6e2cc` |
| Selection | `#e6e2cc` |
| Muted | `#939f91` |
| Foreground | `#5c6a72` |
| Accent | `#3a94c5` |
| Window border | `#3a94c5` → `#8da101` |

| Hue | Normal | Bright |
|---|---|---|
| Red | `#f85552` | `#d34846` |
| Orange | `#f57d26` | — |
| Yellow | `#dfa000` | `#be8800` |
| Green | `#8da101` | `#788901` |
| Cyan | `#35a77c` | `#2d8e69` |
| Blue | `#3a94c5` | `#317ea7` |
| Magenta | `#df69ba` | `#be599e` |

**Existing wallpapers (8):** `0-plain.png`, `1-glow.png`, `2-horizon.png`, `3-drift.png`, `4-sweep.png`, `5-forest-meadow.jpg`, `6-lowpoly-canoe-lake.jpg`, `7-cyber-circuit-city.jpg`

---

<a id="flexoki-light"></a>

## Flexoki Light

**id:** `flexoki-light` · **mode:** light

| Role | Hex |
|---|---|
| Background | `#fffcf0` |
| Darker background | `#999790` |
| Dark background | `#f2f0e5` |
| Lighter background | `#e6e4d9` |
| Selection | `#dad8ce` |
| Muted | `#878580` |
| Foreground | `#100f0f` |
| Accent | `#205ea6` |
| Window border | `#205ea6` → `#5e409d` |

| Hue | Normal | Bright |
|---|---|---|
| Red | `#af3029` | `#952923` |
| Orange | `#bc5215` | — |
| Yellow | `#ad8301` | `#936f01` |
| Green | `#66800b` | `#576d09` |
| Cyan | `#24837b` | `#1f6f69` |
| Blue | `#205ea6` | `#1b508d` |
| Magenta | `#a02f6f` | `#88285e` |

**Existing wallpapers (8):** `0-plain.png`, `1-glow.png`, `2-horizon.png`, `3-drift.png`, `4-sweep.png`, `5-ink-hills.jpg`, `6-lowpoly-lone-tree.jpg`, `7-cyber-keyboard-landscape.jpg`

---

<a id="github-light"></a>

## GitHub Light

**id:** `github-light` · **mode:** light

| Role | Hex |
|---|---|
| Background | `#ffffff` |
| Darker background | `#999999` |
| Dark background | `#f6f8fa` |
| Lighter background | `#d0d7de` |
| Selection | `#b6e3ff` |
| Muted | `#6e7781` |
| Foreground | `#1f2328` |
| Accent | `#0969da` |
| Window border | `#0969da` → `#8250df` |

| Hue | Normal | Bright |
|---|---|---|
| Red | `#cf222e` | `#b01d27` |
| Orange | `#bc4c00` | — |
| Yellow | `#9a6700` | `#835800` |
| Green | `#1a7f37` | `#166c2f` |
| Cyan | `#1b7c83` | `#17696f` |
| Blue | `#0969da` | `#0859b9` |
| Magenta | `#8250df` | `#6f44be` |

**Existing wallpapers (8):** `0-plain.png`, `1-glow.png`, `2-horizon.png`, `3-drift.png`, `4-sweep.png`, `5-white-peaks.jpg`, `6-lowpoly-swallows.jpg`, `7-cyber-chip.jpg`

---

<a id="gruvbox-light"></a>

## Gruvbox Light

**id:** `gruvbox-light` · **mode:** light

| Role | Hex |
|---|---|
| Background | `#fbf1c7` |
| Darker background | `#979177` |
| Dark background | `#f2e5bc` |
| Lighter background | `#ebdbb2` |
| Selection | `#d5c4a1` |
| Muted | `#928374` |
| Foreground | `#3c3836` |
| Accent | `#b57614` |
| Window border | `#b57614` → `#af3a03` |

| Hue | Normal | Bright |
|---|---|---|
| Red | `#9d0006` | `#850005` |
| Orange | `#af3a03` | — |
| Yellow | `#b57614` | `#9a6411` |
| Green | `#79740e` | `#67630c` |
| Cyan | `#427b58` | `#38694b` |
| Blue | `#076678` | `#065766` |
| Magenta | `#8f3f71` | `#7a3660` |

**Existing wallpapers (8):** `0-plain.png`, `1-glow.png`, `2-horizon.png`, `3-drift.png`, `4-sweep.png`, `5-golden-fields.jpg`, `6-lowpoly-autumn-windmill.jpg`, `7-cyber-retro-computer.jpg`

---

<a id="kanagawa-lotus"></a>

## Kanagawa Lotus

**id:** `kanagawa-lotus` · **mode:** light

| Role | Hex |
|---|---|
| Background | `#f2ecbc` |
| Darker background | `#918e71` |
| Dark background | `#e5ddb0` |
| Lighter background | `#dcd5ac` |
| Selection | `#c9cbd1` |
| Muted | `#8a8980` |
| Foreground | `#545464` |
| Accent | `#4d699b` |
| Window border | `#4d699b` → `#624c83` |

| Hue | Normal | Bright |
|---|---|---|
| Red | `#c84053` | `#aa3647` |
| Orange | `#cc6d00` | — |
| Yellow | `#77713f` | `#656036` |
| Green | `#6f894e` | `#5e7442` |
| Cyan | `#597b75` | `#4c6963` |
| Blue | `#4d699b` | `#415984` |
| Magenta | `#b35b79` | `#984d67` |

**Existing wallpapers (8):** `0-plain.png`, `1-glow.png`, `2-horizon.png`, `3-drift.png`, `4-sweep.png`, `5-lotus-pond.jpg`, `6-lowpoly-heron-lotus.jpg`, `7-cyber-fiber-river.jpg`

---

<a id="one-light"></a>

## One Light

**id:** `one-light` · **mode:** light

| Role | Hex |
|---|---|
| Background | `#fafafa` |
| Darker background | `#969696` |
| Dark background | `#f0f0f0` |
| Lighter background | `#e5e5e6` |
| Selection | `#d4dcf5` |
| Muted | `#a0a1a7` |
| Foreground | `#383a42` |
| Accent | `#4078f2` |
| Window border | `#4078f2` → `#a626a4` |

| Hue | Normal | Bright |
|---|---|---|
| Red | `#e45649` | `#c2493e` |
| Orange | `#986801` | — |
| Yellow | `#c18401` | `#a47001` |
| Green | `#50a14f` | `#448943` |
| Cyan | `#0184bc` | `#0170a0` |
| Blue | `#4078f2` | `#3666ce` |
| Magenta | `#a626a4` | `#8d208b` |

**Existing wallpapers (8):** `0-plain.png`, `1-glow.png`, `2-horizon.png`, `3-drift.png`, `4-sweep.png`, `5-paper-waves.jpg`, `6-lowpoly-cliffs-sailboat.jpg`, `7-cyber-node-network.jpg`

---

<a id="rose-pine"></a>

## Rosé Pine

**id:** `rose-pine` · **mode:** light

| Role | Hex |
|---|---|
| Background | `#faf4ed` |
| Darker background | `#dfdad9` |
| Dark background | `#f2e9e1` |
| Lighter background | `#fffaf3` |
| Selection | `#dfdad9` |
| Muted | `#9893a5` |
| Foreground | `#575279` |
| Accent | `#d7827e` |
| Window border | `#d7827e` → `#907aa9` |

| Hue | Normal | Bright |
|---|---|---|
| Red | `#b4637a` | — |
| Orange | `#d7827e` | — |
| Yellow | `#ea9d34` | — |
| Green | `#286983` | — |
| Cyan | `#d7827e` | — |
| Blue | `#56949f` | — |
| Magenta | `#907aa9` | — |
| Brown | `#9a6a54` | — |

**Existing wallpapers (5):** `0-glow.png`, `1-horizon.png`, `2-drift.png`, `6-lowpoly-dawn-pines.jpg`, `7-cyber-network-globe.jpg`

---

<a id="solaris-light"></a>

## Solaris - Light

**id:** `solaris-light` · **mode:** light

| Role | Hex |
|---|---|
| Background | `#faf4ed` |
| Darker background | `#e9e0f3` |
| Dark background | `#f2e9e1` |
| Lighter background | `#fffaf3` |
| Selection | `#e6dcf0` |
| Muted | `#9893a5` |
| Foreground | `#575279` |
| Accent | `#907aa9` |
| Window border | `#907aa9` → `#c4a7e7` |

| Hue | Normal | Bright |
|---|---|---|
| Red | `#b4637a` | — |
| Orange | `#d7827e` | — |
| Yellow | `#ea9d34` | — |
| Green | `#286983` | — |
| Cyan | `#56949f` | — |
| Blue | `#56949f` | — |
| Magenta | `#907aa9` | `#a58bc4` |
| Brown | `#9a6a54` | — |

**Existing wallpapers (12):** `0-lavender.jpg`, `1-dawn.jpg`, `2-lilac.jpg`, `3-lavender-glow.jpg`, `4-dawn-glow.jpg`, `5-horizon.jpg`, `6-dawn-to-dusk.jpg`, `6-lowpoly-peak-above-clouds.jpg`, `7-cyber-satellite.jpg`, `7-iris-fade.jpg`, `8-petal.jpg`, `9-drift.jpg`

---

<a id="solarized-light"></a>

## Solarized Light

**id:** `solarized-light` · **mode:** light

| Role | Hex |
|---|---|
| Background | `#fdf6e3` |
| Darker background | `#989488` |
| Dark background | `#eee8d5` |
| Lighter background | `#e4ddc8` |
| Selection | `#e4ddc8` |
| Muted | `#93a1a1` |
| Foreground | `#657b83` |
| Accent | `#268bd2` |
| Window border | `#268bd2` → `#2aa198` |

| Hue | Normal | Bright |
|---|---|---|
| Red | `#dc322f` | `#bb2b28` |
| Orange | `#cb4b16` | — |
| Yellow | `#b58900` | `#9a7400` |
| Green | `#859900` | `#718200` |
| Cyan | `#2aa198` | `#248981` |
| Blue | `#268bd2` | `#2076b3` |
| Magenta | `#d33682` | `#b32e6f` |

**Existing wallpapers (8):** `0-plain.png`, `1-glow.png`, `2-horizon.png`, `3-drift.png`, `4-sweep.png`, `5-morning-dunes.jpg`, `6-lowpoly-camel-dunes.jpg`, `7-cyber-satellite-dishes.jpg`

---

<a id="tokyo-night-day"></a>

## Tokyo Night Day

**id:** `tokyo-night-day` · **mode:** light

| Role | Hex |
|---|---|
| Background | `#e1e2e7` |
| Darker background | `#87888b` |
| Dark background | `#d0d5e3` |
| Lighter background | `#c4c8da` |
| Selection | `#b7c1e3` |
| Muted | `#848cb5` |
| Foreground | `#3760bf` |
| Accent | `#2e7de9` |
| Window border | `#2e7de9` → `#9854f1` |

| Hue | Normal | Bright |
|---|---|---|
| Red | `#f52a65` | `#d02456` |
| Orange | `#b15c00` | — |
| Yellow | `#8c6c3e` | `#775c35` |
| Green | `#587539` | `#4b6330` |
| Cyan | `#007197` | `#006080` |
| Blue | `#2e7de9` | `#276ac6` |
| Magenta | `#9854f1` | `#8147cd` |

**Existing wallpapers (8):** `0-plain.png`, `1-glow.png`, `2-horizon.png`, `3-drift.png`, `4-sweep.png`, `5-rooftop-morning.jpg`, `6-lowpoly-torii-lake.jpg`, `7-cyber-cyber-skyline.jpg`

---

<a id="white"></a>

## White

**id:** `white` · **mode:** light

| Role | Hex |
|---|---|
| Background | `#f2f2ef` |
| Darker background | `#dddcd7` |
| Dark background | `#e9e9e5` |
| Lighter background | `#fafaf8` |
| Selection | `#d5dade` |
| Muted | `#9a9c9b` |
| Foreground | `#222222` |
| Accent | `#c8401a` |
| Window border | `#c8401a` → `#a3a9ad` |

| Hue | Normal | Bright |
|---|---|---|
| Red | `#b02e26` | `#c93a30` |
| Orange | `#c8401a` | `#de4f22` |
| Yellow | `#9a7300` | `#b08600` |
| Green | `#4d7537` | `#5c8742` |
| Cyan | `#2e7378` | `#38868b` |
| Blue | `#3c6683` | `#4a7896` |
| Magenta | `#86486a` | `#9c587d` |
| Brown | `#6b5a4a` | — |

**Existing wallpapers (9):** `0-linen.png`, `1-dawn.png`, `2-sand.png`, `3-blush.png`, `4-dusk.png`, `5-mist.png`, `6-lowpoly-pier.jpg`, `6-meters.png`, `7-cyber-shield.jpg`

