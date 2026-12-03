# Theme wallpaper generation — resume plan

Goal: 6 wallpapers per theme (33 themes, 198 images) generated in ChatGPT from the design brief
(`brief.md`), one new ChatGPT conversation per theme, saved as
`ondara-themes/themes/<theme>/backgrounds/<theme>-0N-<style>.jpg` at 3840×2160 (the shared theme repo
at /home/tmac2k/Code/ondara-themes; `process.py` writes there, and tmac2k is `neon` there).

| N | Style | file suffix |
|---|---|---|
| 01 | Geometric Minimalism | `geometric` |
| 02 | Atmospheric Pixel Art | `pixel-art` |
| 03 | Japanese Environmental Illustration | `anime-landscape` |
| 04 | Retro-Futurist Poster Art | `retro-poster` |
| 05 | Traditional Painterly Art | `painterly` |
| 06 | Cinematic Science Fiction | `cinematic-scifi` |

## Status (paused 2026-12-03, ChatGPT image limit reached)

**Done (21/33), released in ondara-themes 0.3.0:** ayu-mirage, catppuccin, dark, dracula, everforest,
github-dark, glacier, gruvbox, hackerman, kanagawa, palenight, monokai-pro, night-owl,
night-shift, nightfox, nord, one-dark, solaris-dark, solarized-dark, tmac2k, tokyo-night.

**Partial:** catppuccin-latte has 01–04. Resume it in its chat to make 05–06:
https://chatgpt.com/c/6b11ca66-46ec-83e9-b312-a14a2c9591af
(use `__run('catppuccin-latte', null, '', <its subjects from subjects.json>)`).

**To do (11), in this order:** everforest-light, flexoki-light, github-light, gruvbox-light,
kanagawa-lotus, one-light, rose-pine, solaris-light, solarized-light, tokyo-night-day, white.

**Optional redos:** catppuccin (copies Ayu Mirage's subjects) and palenight (repeats the
modernist-house, rover and Japanese-house motifs). Both were made before subjects were assigned.

**Subjects:** since monokai-pro, every wallpaper gets an assigned subject from `subjects.json`,
passed as the 4th argument to `__run`. This fixed ChatGPT's habit of repeating subjects across
chats. The avoid list is now short and lives in `localStorage.ondara_avoid`. Watch for similar
subjects within one theme (e.g. two night-time shopfronts).

## Files here

- `brief.md`: the design brief. `{{P}}` is replaced by the theme palette.
- `palettes.json`: palette text for each theme id.
- `subjects.json`: the assigned subject for each remaining theme's six wallpapers.
- `avoid.txt`: subjects already used. It is sent in each first message so ChatGPT doesn't repeat
  them. Add the new subjects after each theme.
- `driver.js`: the in-page automation (send prompts, catch each finished image, upload).
- `serve.py`: local receiver on `127.0.0.1:8765`. It saves uploads to `out/` and logs to
  `out/_log.txt`.
- `wait.sh THEME`: blocks until the theme's upload lands, or prints `TIMEOUT` after 20 min.
- `finish.sh THEME`: reports, writes `sheet.jpg` (a contact sheet to eyeball), and once all 6
  are in `out/`, runs `process.py` (Lanczos upscale to 3840×2160 plus light sharpen, JPG q92 into
  `backgrounds/<theme>/`). It then moves the raw PNGs to `raw/`.
- `raw/`: original 1672×941 PNGs from ChatGPT, kept so they can be re-processed.

## How to resume (Claude, in the desktop app's built-in browser)

1. Start the receiver (background): `python3 tools/wallpaper-gen/serve.py`
2. Open https://chatgpt.com/ in the built-in browser and make sure you're signed in.
3. Check `localStorage.ondara_brief` exists in the ChatGPT tab. It should, because the profile
   persists. If it's missing, set it to the text of `brief.md` with one javascript_tool call.
4. For each theme:
   - New theme: navigate to `https://chatgpt.com/`. Run the javascript_tool with the contents of
     `driver.js` plus `__run('<id>', <palettes.json[id] as a JS string>, localStorage.ondara_avoid, <subjects.json[id]>);`.
   - Resume (e.g. hackerman): navigate to the theme's chat URL. Run `driver.js` plus
     `__run('<id>', null, '');`. It collects the images already in the chat and continues.
   - Run `tools/wallpaper-gen/wait.sh <id>` in the background.
   - On notification, run `finish.sh <id>`:
     - `PROCESSED`: look at `sheet.jpg` and add its subjects to `avoid.txt`.
     - `ERR ...` line: open the chat URL from the log line and resume as above.
     - `TIMEOUT`: open the chat and look at what happened, then resume.
5. Delete the `[meta] theme=<id>` line from `out/_log.txt` before re-running a theme's
   `wait.sh`, or it will return immediately.

## Lessons learned (why the driver looks the way it does)

- **Page security rules (CSP):** ChatGPT blocks fetch to localhost and `eval`. Don't try to work
  around them. Images leave the page through a plain HTML form POST to `serve.py`, which the
  rules allow. The driver code must be pasted in full on every run.
- **Unloaded messages:** ChatGPT unloads older messages in long chats. Never count total images.
  Catch each new image as it finishes (same src for 20 s), and de-duplicate by blob size.
- **Sending:** native text insert plus an Enter key event, with a click on Send as a fallback.
  The "sent" check is unreliable, so `stuck` doesn't abort the run. The driver waits for the
  image and nudges once if nothing appears within about 2.5 min.
- **Early sends:** sending right after a page load can save the message without ever starting a
  reply. The driver waits 8 s after load.
- **Stale drafts:** ChatGPT restores old composer drafts. The driver clears them, falling back
  to a DOM-level clear when the pane isn't focused.
- **One image per reply:** ChatGPT won't make several images in one reply, so there is one
  message per wallpaper.
- **Repeated subjects:** ChatGPT repeats subjects across chats, hence the avoid list. It also
  drifts outside the palette (e.g. aurora greens on Dark), hence "strictly the supplied palette".
- **Image size:** ChatGPT returns 1672×941 (16:9). The 3840×2160 files are upscales, so they
  look softer than native 4K.
- **Usage limits:** none hit after about 55 images. They may appear later; if so, pause and
  resume after the cooldown.

## When all themes are done

- Spot-check a few full-size images, especially pixel art and fine detail.
- Decide whether to commit. About 1.1 MB per image, so about 220 MB for 198 images. `raw/` and
  `out/` should not be committed.
- Optionally update `docs/theme-palettes.md` "Existing wallpapers" lists.
