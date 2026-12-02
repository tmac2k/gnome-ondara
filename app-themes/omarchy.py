"""Import Omarchy's official and community themes into Ondara, and uninstall them.

    omarchy.py catalog                          refresh the list of themes you can import (JSON on stdout)
    omarchy.py import official <slug>... | --all
    omarchy.py import community <url>... | --all
    omarchy.py uninstall <id>... | --all

An imported theme is data only: ~/.local/share/ondara/themes/<id>/theme.json
holds its colors (from its colors.toml, or alacritty.toml for older themes),
and its wallpapers go to ~/.local/share/ondara/backgrounds/<id>/, where every
Ondara theme keeps them. Nothing else from a theme's repository is kept, so a
theme can recolor things but never run anything. Each theme's id and name
start with "omarchy" ("Omarchy Tokyo Night"), so they never clash with the
themes bundled with Ondara.

Official themes come from basecamp/omarchy (themes/) with their wallpapers
from omacom/omarchy-themes-backgrounds; community themes are the GitHub
repositories listed in the Omarchy manual's Extra Themes page, or any other
GitHub repository given by URL. The last line on stdout of import and
uninstall is a JSON summary for the extension; while importing, stderr carries
"ondara-progress {json}" lines it shows in its progress popup.
"""
import fcntl
import html
import io
import json
import os
from pathlib import Path
import re
import shutil
import sys
import tarfile
import time
import urllib.error
import urllib.parse
import urllib.request

DATA = Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local/share") / "ondara"
THEMES = DATA / "themes"
BACKGROUNDS = DATA / "backgrounds"
CACHE = Path(os.environ.get("XDG_CACHE_HOME") or Path.home() / ".cache") / "ondara"
CATALOG = CACHE / "omarchy-catalog.json"
STATE = Path(os.environ.get("XDG_STATE_HOME") or Path.home() / ".local/state") / "ondara"

OFFICIAL_REPO = "basecamp/omarchy"
OFFICIAL_BACKGROUNDS_REPO = "omacom/omarchy-themes-backgrounds"
COMMUNITY_PAGE = "https://learn.omacom.io/2/the-omarchy-manual/90/extra-themes"
GITHUB_REPO = re.compile(r"^https://github\.com/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+?)(?:\.git)?/?$")
USER_AGENT = "ondara-theme-import"

MAX_DOWNLOAD = 300 * 1024 * 1024
MAX_IMAGE = 50 * 1024 * 1024
MAX_TEXT = 256 * 1024
IMAGE_TYPES = {".jpg", ".jpeg", ".png", ".webp"}


# ---------------------------------------------------------------- network

def fetch(url, limit=MAX_DOWNLOAD):
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=60) as response:
        data = response.read(limit + 1)
    if len(data) > limit:
        raise ValueError(f"{url} is larger than {limit // (1024 * 1024)} MB")
    return data


def fetch_json(url):
    return json.loads(fetch(url, MAX_TEXT * 64))


def raw_url(repo, path):
    return f"https://raw.githubusercontent.com/{repo}/HEAD/{urllib.parse.quote(path)}"


def fetch_optional(url, limit):
    try:
        return fetch(url, limit)
    except urllib.error.HTTPError as error:
        if error.code == 404:
            return None
        raise


def progress(index, total, name, step):
    """One line the extension's progress popup reads: theme `index` (0-based) of `total`."""
    print("ondara-progress " + json.dumps({"index": index, "total": total, "name": name, "step": step}),
          file=sys.stderr, flush=True)


# ---------------------------------------------------------------- names

def display_name(slug):
    """"tokyo-night" -> "Tokyo Night"; a word with a digit stays as is (retro-82)."""
    return " ".join(w if re.search(r"\d", w) else w[:1].upper() + w[1:] for w in slug.split("-") if w)


def slugify(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:48] or "theme"


VALID_ID = re.compile(r"^omarchy-[a-z0-9][a-z0-9-]{0,80}$")


# ---------------------------------------------------------------- colors

def parse_colors_toml(text):
    values = {}
    for line in text.splitlines():
        m = re.match(r"""^\s*([a-z0-9_]+)\s*=\s*["']([^"'\n]{1,120})["']""", line)
        if m:
            values[m[1]] = m[2].strip()
    return values


ALACRITTY_SLOTS = ["black", "red", "green", "yellow", "blue", "magenta", "cyan", "white"]


def parse_alacritty_toml(text):
    """Older Omarchy themes have only alacritty.toml: map it onto colors.toml's keys."""
    values, section = {}, ""
    for line in text.splitlines():
        line = line.split("#", 1)[0] if not re.search(r"""["']#""", line) else line
        header = re.match(r"^\s*\[([^\]]+)\]", line)
        if header:
            section = header[1].strip()
            continue
        m = re.match(r"""^\s*([a-z_]+)\s*=\s*["']?(?:#|0x)([0-9a-fA-F]{6})["']?""", line)
        if not m:
            continue
        key, color = m[1], "#" + m[2].lower()
        if section == "colors.primary" and key in ("background", "foreground"):
            values[key] = color
        elif section == "colors.cursor" and key == "cursor":
            values["cursor"] = color
        elif section == "colors.selection" and key == "background":
            values["selection"] = color
        elif section in ("colors.normal", "colors.bright") and key in ALACRITTY_SLOTS:
            values[f"color{ALACRITTY_SLOTS.index(key) + (8 if section == 'colors.bright' else 0)}"] = color
    return values


HEX = re.compile(r"^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$")


def clean_values(values, light):
    """Keep colors (and mode) only; refuse a theme without a background and foreground."""
    out = {k: v for k, v in values.items() if HEX.match(v) or (k == "mode" and v in ("dark", "light"))}
    if light and "mode" not in out:
        out["mode"] = "light"
    if not (out.get("background") and out.get("foreground")) and not out.get("color0"):
        raise ValueError("no colors.toml or alacritty.toml colors found")
    return out


def image_ok(name, data):
    ext = Path(name).suffix.lower()
    if ext not in IMAGE_TYPES or not data or len(data) > MAX_IMAGE:
        return False
    if ext in (".jpg", ".jpeg"):
        return data[:3] == b"\xff\xd8\xff"
    if ext == ".png":
        return data[:8] == b"\x89PNG\r\n\x1a\n"
    return data[:4] == b"RIFF" and data[8:12] == b"WEBP"


def safe_file_name(name):
    base = os.path.basename(name)
    return bool(base) and not base.startswith(".") and "\n" not in base and len(base) <= 200


# ---------------------------------------------------------------- storing

def store_theme(theme_id, name, source, values, images):
    """Write theme.json atomically, and add wallpapers that aren't there yet."""
    if not VALID_ID.match(theme_id):
        raise ValueError(f"bad theme id {theme_id!r}")
    THEMES.mkdir(parents=True, exist_ok=True)
    stage = THEMES / f".{theme_id}.new.{os.getpid()}"
    shutil.rmtree(stage, ignore_errors=True)
    stage.mkdir()
    (stage / "theme.json").write_text(json.dumps(
        {"id": theme_id, "name": name, "source": source, "imported": int(time.time()), "values": values}, indent=2) + "\n")
    target = THEMES / theme_id
    shutil.rmtree(target, ignore_errors=True)
    stage.rename(target)
    if images:
        folder = BACKGROUNDS / theme_id
        folder.mkdir(parents=True, exist_ok=True)
        for file_name, data in images:
            path = folder / os.path.basename(file_name)
            if not path.exists():
                path.write_bytes(data)


def installed():
    """Imported themes: [{id, name, source}] in name order."""
    themes = []
    for path in sorted(THEMES.glob("omarchy-*/theme.json")):
        try:
            data = json.loads(path.read_text())
            themes.append({"id": data["id"], "name": data["name"], "source": data.get("source", "")})
        except (OSError, ValueError, KeyError):
            continue
    return sorted(themes, key=lambda t: t["name"].lower())


# ---------------------------------------------------------------- catalog

def official_list():
    entries = fetch_json(f"https://api.github.com/repos/{OFFICIAL_REPO}/contents/themes")
    slugs = sorted(e["name"] for e in entries if e.get("type") == "dir" and re.match(r"^[a-z0-9][a-z0-9._-]*$", e["name"]))
    return [{"slug": s, "id": f"omarchy-{slugify(s)}", "name": "Omarchy " + display_name(s)} for s in slugs]


LINK = re.compile(r'<a[^>]+href="(https://github\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/?)"[^>]*>([^<]{1,80})</a>')


def community_list(official_names):
    page = fetch(COMMUNITY_PAGE, MAX_TEXT * 16).decode("utf-8", "replace")
    themes, seen = [], set()
    for url, label in LINK.findall(page):
        url = url.rstrip("/")
        if not GITHUB_REPO.match(url) or url.lower() in seen:
            continue
        seen.add(url.lower())
        label = html.unescape(label).strip()
        name = "Omarchy " + label
        if name.lower() in official_names:
            name += " (Community)"
        theme_id, n = f"omarchy-community-{slugify(label)}", 2
        while any(t["id"] == theme_id for t in themes):
            theme_id, n = f"omarchy-community-{slugify(label)}-{n}", n + 1
        themes.append({"url": url, "id": theme_id, "name": name})
    return themes


def refresh_catalog():
    """Fetch both lists. A list that can't be fetched keeps its last good copy."""
    old = read_catalog()
    errors = []
    try:
        official = official_list()
    except (OSError, ValueError, KeyError) as error:
        official = old.get("official", [])
        errors.append(f"official themes: {error}")
    try:
        community = community_list({t["name"].lower() for t in official})
    except (OSError, ValueError) as error:
        community = old.get("community", [])
        errors.append(f"community themes: {error}")
    catalog = {"fetched": int(time.time()), "official": official, "community": community, "errors": errors}
    CACHE.mkdir(parents=True, exist_ok=True)
    tmp = CATALOG.with_suffix(".tmp")
    tmp.write_text(json.dumps(catalog, indent=2) + "\n")
    tmp.replace(CATALOG)
    return catalog


def read_catalog():
    try:
        return json.loads(CATALOG.read_text())
    except (OSError, ValueError):
        return {}


def catalog_or_refresh():
    catalog = read_catalog()
    if not catalog.get("official") and not catalog.get("community"):
        catalog = refresh_catalog()
    return catalog


# ---------------------------------------------------------------- importing

_background_tree = None


def official_backgrounds(slug):
    """The wallpapers for one official theme, from Omarchy's backgrounds repository."""
    global _background_tree
    if _background_tree is None:
        tree = fetch_json(f"https://api.github.com/repos/{OFFICIAL_BACKGROUNDS_REPO}/git/trees/HEAD?recursive=1")
        _background_tree = [e["path"] for e in tree.get("tree", []) if e.get("type") == "blob"]
    images = []
    for path in _background_tree:
        folder, _, name = path.rpartition("/")
        if folder == slug and safe_file_name(name) and Path(name).suffix.lower() in IMAGE_TYPES:
            data = fetch(raw_url(OFFICIAL_BACKGROUNDS_REPO, path), MAX_IMAGE)
            if image_ok(name, data):
                images.append((name, data))
    return images


def import_official(entry, step=lambda _: None):
    slug = entry["slug"]
    base = f"themes/{slug}"
    colors = fetch_optional(raw_url(OFFICIAL_REPO, f"{base}/colors.toml"), MAX_TEXT)
    if colors is not None:
        values = parse_colors_toml(colors.decode("utf-8", "replace"))
    else:
        alacritty = fetch_optional(raw_url(OFFICIAL_REPO, f"{base}/alacritty.toml"), MAX_TEXT)
        if alacritty is None:
            raise ValueError("no colors.toml or alacritty.toml")
        values = parse_alacritty_toml(alacritty.decode("utf-8", "replace"))
    light = fetch_optional(raw_url(OFFICIAL_REPO, f"{base}/light.mode"), MAX_TEXT) is not None
    values = clean_values(values, light)
    step("Downloading wallpapers…")
    try:
        images = official_backgrounds(slug)
    except (OSError, ValueError) as error:
        print(f"{entry['name']}: no wallpapers ({error})", file=sys.stderr)
        images = []
    store_theme(entry["id"], entry["name"], f"https://github.com/{OFFICIAL_REPO}/tree/master/{base}", values, images)


def import_community(entry, step=lambda _: None):
    m = GITHUB_REPO.match(entry["url"])
    if not m:
        raise ValueError("not a GitHub repository URL")
    owner, repo = m[1], m[2]
    data = fetch(f"https://codeload.github.com/{owner}/{repo}/tar.gz/HEAD")
    # Read the files we want straight out of the archive; nothing is extracted.
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as archive:
        files = {}
        for member in archive.getmembers():
            if not member.isfile():
                continue
            parts = member.name.split("/")[1:]  # drop GitHub's "<repo>-<sha>/" folder
            if parts and all(p and p not in (".", "..") for p in parts):
                files["/".join(parts)] = member
        # The theme folder: the shallowest one with colors.toml (or alacritty.toml).
        candidates = sorted((p for p in files if p.split("/")[-1] in ("colors.toml", "alacritty.toml")),
                            key=lambda p: (p.count("/"), not p.endswith("colors.toml")))
        if not candidates:
            raise ValueError("no colors.toml or alacritty.toml in the repository")
        root = candidates[0].rpartition("/")[0]
        prefix = root + "/" if root else ""

        def read(rel, limit=MAX_TEXT):
            member = files.get(prefix + rel)
            if member is None or member.size > limit:
                return None
            return archive.extractfile(member).read()

        colors = read("colors.toml")
        if colors is not None:
            values = parse_colors_toml(colors.decode("utf-8", "replace"))
        else:
            values = parse_alacritty_toml((read("alacritty.toml") or b"").decode("utf-8", "replace"))
        values = clean_values(values, (prefix + "light.mode") in files)
        step("Saving wallpapers…")
        images = []
        for rel in sorted(files):
            if rel.startswith(prefix + "backgrounds/") and rel.count("/") == prefix.count("/") + 1:
                name = rel.rpartition("/")[2]
                if safe_file_name(name):
                    blob = read(rel[len(prefix):], MAX_IMAGE)
                    if blob and image_ok(name, blob):
                        images.append((name, blob))
    store_theme(entry["id"], entry["name"], entry["url"], values, images)


def run_imports(kind, wanted):
    catalog = catalog_or_refresh()
    entries = catalog.get(kind, [])
    if wanted != ["--all"]:
        key = "slug" if kind == "official" else "url"
        chosen = []
        for value in wanted:
            value = value.rstrip("/")
            match = next((e for e in entries if e[key].rstrip("/").lower() == value.lower()), None)
            if match is None and kind == "community" and GITHUB_REPO.match(value):
                # A repository that isn't in the manual's list.
                owner, repo = GITHUB_REPO.match(value).groups()
                label = display_name(slugify(re.sub(r"(?i)^omarchy-|-theme$|-omarchy$", "", repo)))
                theme_id = f"omarchy-community-{slugify(label)}"
                if any(e["id"] == theme_id for e in entries):
                    # Another theme from the list has this name: keep both.
                    theme_id = f"omarchy-community-{slugify(owner)}-{slugify(label)}"
                match = {"url": f"https://github.com/{owner}/{repo}", "id": theme_id, "name": "Omarchy " + label}
            if match is None:
                print(f"{value}: not in the Omarchy theme list", file=sys.stderr)
                continue
            chosen.append(match)
        entries = chosen
    imported, failed = [], []
    for i, entry in enumerate(entries):
        def step(text, i=i, entry=entry):
            progress(i, len(entries), entry["name"], text)
        step("Downloading…")
        try:
            (import_official if kind == "official" else import_community)(entry, step)
            imported.append(entry["id"])
            print(f"Imported {entry['name']}", file=sys.stderr)
        except (OSError, ValueError, KeyError, tarfile.TarError, EOFError) as error:
            failed.append({"name": entry["name"], "error": str(error)})
            print(f"{entry['name']}: {error}", file=sys.stderr)
    return {"imported": imported, "failed": failed}


def uninstall(wanted):
    ids = [t["id"] for t in installed()] if wanted == ["--all"] else wanted
    removed = []
    for theme_id in ids:
        if not VALID_ID.match(theme_id) or not (THEMES / theme_id).is_dir():
            continue
        shutil.rmtree(THEMES / theme_id, ignore_errors=True)
        shutil.rmtree(BACKGROUNDS / theme_id, ignore_errors=True)
        removed.append(theme_id)
    return {"removed": removed}


def main():
    args = sys.argv[1:]
    if args == ["catalog"]:
        print(json.dumps(refresh_catalog()))
        return
    if args == ["installed"]:
        print(json.dumps(installed()))
        return
    STATE.mkdir(parents=True, exist_ok=True)
    with (STATE / "omarchy-import.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if len(args) >= 3 and args[0] == "import" and args[1] in ("official", "community"):
            print(json.dumps(run_imports(args[1], args[2:])))
        elif len(args) >= 2 and args[0] == "uninstall":
            print(json.dumps(uninstall(args[1:])))
        else:
            sys.exit(__doc__)


if __name__ == "__main__":
    main()
