#!/usr/bin/env python3
"""Static checks for the website and repo config. Standard library only.

Checks every deployed HTML page (repo root and games/*) for: <html lang>, <title>, viewport,
meta description, and that local links, scripts, stylesheets, and images resolve to files.
Non-home pages must carry a BreadcrumbList whose last URL matches the canonical.
Also validates the JSON config files.
Run from the repository root: python3 scripts/check-site.py
"""
import json
import re
import sys
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT
SKIP = {"node_modules", "marketing", "output", "artifacts", ".git", ".github", ".playwright-cli", ".firebase"}
JSON_FILES = [".firebaserc", *(p.name for p in ROOT.glob("firebase*.json"))]


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.lang = False
        self.title = False
        self.viewport = False
        self.description = False
        self.refs = []
        self.links = []
        self.canonical = None
        self.og_url = None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "html" and a.get("lang"):
            self.lang = True
        if tag == "title":
            self.title = True
        if tag == "link" and a.get("rel") == "canonical":
            self.canonical = a.get("href")
        if tag == "meta":
            if a.get("name") == "viewport":
                self.viewport = True
            if a.get("name") == "description" and a.get("content"):
                self.description = True
            if a.get("property") == "og:url":
                self.og_url = a.get("content")
        if tag == "a" and a.get("href"):
            self.links.append(a["href"])
        for attr in ("href", "src"):
            if tag in ("a", "link", "script", "img", "source") and a.get(attr):
                self.refs.append(a[attr])


def local_target(site: Path, page: Path, ref: str):
    parsed = urlparse(ref)
    if parsed.scheme or parsed.netloc or ref.startswith(("#", "mailto:", "tel:", "data:")):
        return None
    path = parsed.path
    if not path:
        return None
    base = site if path.startswith("/") else page.parent
    target = (base / path.lstrip("/")).resolve()
    if target.is_dir():
        target = target / "index.html"
    return target


APP_STORE = "https://apps.apple.com/us/app/modulo-squares/id6783995654"
SITEMAP_NS = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}
ORIGIN = "https://nelsongrey.com"
HOME_URL = f"{ORIGIN}/"
JSON_LD_RE = re.compile(r'<script type="application/ld\+json">(.*?)</script>', re.S)
CANONICAL_RE = re.compile(r'<link rel="canonical" href="([^"]+)"\s*/?>')

# Breadcrumb labels for non-home pages. Game hubs use GAME_NAMES; every other slug uses PAGE_NAMES.
GAME_NAMES = {
    "modulo-squares": "Modulo Squares",
    "intercept-echo": "Intercept Echo",
    "memory-survival": "Memory Survival",
}
PAGE_NAMES = {
    "plans": "Services",
    "deliverables": "Deliverables",
    "privacy": "Privacy",
    "results": "Experience",
    "solutions": "Solutions",
    "support": "Support",
    "terms": "Terms",
    "contact": "Contact",
    "cookies": "Cookies",
    "games": "Games",
    "how-to-play": "How to Play",
    "modular-arithmetic-explained": "Modular Arithmetic",
    "strategy-guide": "Strategy Guide",
    "mission": "The Mission",
    "operations": "Operations",
    "modes": "Ways to Play",
    "system": "The System",
}


def trailing_slash_url(url: str) -> bool:
    path = urlparse(url).path or ""
    return path != "/" and path.endswith("/")


def check_sitemap() -> list[str]:
    path = ROOT / "sitemap.xml"
    if not path.is_file():
        return ["sitemap.xml: missing"]
    errors = []
    try:
        root = ET.parse(path).getroot()
    except ET.ParseError as exc:
        return [f"sitemap.xml: invalid XML ({exc})"]
    locs = [(node.text or "").strip() for node in root.findall("sm:url/sm:loc", SITEMAP_NS)]
    if "https://nelsongrey.com/games" not in locs:
        errors.append("sitemap.xml: missing https://nelsongrey.com/games")
    if "https://nelsongrey.com/deliverables" not in locs:
        errors.append("sitemap.xml: missing https://nelsongrey.com/deliverables")
    for loc in locs:
        if trailing_slash_url(loc):
            errors.append(f"sitemap.xml: trailing slash in {loc}")
    return errors


def site_pages():
    return sorted(p for p in ROOT.rglob("*.html") if not SKIP & set(p.relative_to(ROOT).parts))


def breadcrumb_items(rel: Path) -> list[dict] | None:
    """Expected BreadcrumbList items for a public page.

    Home, the 404 page, and the separate redirect site do not get a trail.
    """
    if "redirect-sites" in rel.parts or rel.name == "404.html" or rel == Path("index.html"):
        return None
    segments = list(rel.parent.parts) if rel.name == "index.html" else list(rel.with_suffix("").parts)
    if not segments:
        return None
    crumbs = [("Home", HOME_URL)]
    if segments[0] == "games":
        crumbs.append(("Games", f"{ORIGIN}/games"))
        if len(segments) >= 2:
            game = segments[1]
            if game not in GAME_NAMES:
                raise ValueError(f"unknown game {game}")
            crumbs.append((GAME_NAMES[game], f"{ORIGIN}/games/{game}"))
        if len(segments) == 3:
            slug = segments[2]
            if slug not in PAGE_NAMES:
                raise ValueError(f"unknown page {slug}")
            crumbs.append((PAGE_NAMES[slug], f"{ORIGIN}/games/{segments[1]}/{slug}"))
        elif len(segments) > 3:
            raise ValueError(f"unexpected path depth {'/'.join(segments)}")
    else:
        if len(segments) != 1 or segments[0] not in PAGE_NAMES:
            raise ValueError(f"unknown page {'/'.join(segments)}")
        slug = segments[0]
        crumbs.append((PAGE_NAMES[slug], f"{ORIGIN}/{slug}"))
    return [
        {"@type": "ListItem", "position": index, "name": name, "item": url}
        for index, (name, url) in enumerate(crumbs, 1)
    ]


def check_breadcrumbs() -> list[str]:
    errors = []
    for page in site_pages():
        rel = page.relative_to(ROOT)
        text = page.read_text(encoding="utf-8")
        parsed = []
        for raw in JSON_LD_RE.findall(text):
            try:
                parsed.append(json.loads(raw))
            except json.JSONDecodeError as exc:
                errors.append(f"{rel}: invalid JSON-LD ({exc})")
        crumbs = [data for data in parsed if isinstance(data, dict) and data.get("@type") == "BreadcrumbList"]
        try:
            expected = breadcrumb_items(rel)
        except ValueError as exc:
            errors.append(f"{rel}: {exc}")
            continue
        if expected is None:
            if crumbs:
                errors.append(f"{rel}: unexpected BreadcrumbList")
            continue
        if len(crumbs) != 1:
            errors.append(f"{rel}: expected one BreadcrumbList, found {len(crumbs)}")
            continue
        data = crumbs[0]
        if data.get("@context") != "https://schema.org":
            errors.append(f"{rel}: BreadcrumbList @context must be https://schema.org")
        items = data.get("itemListElement")
        if items != expected:
            errors.append(f"{rel}: BreadcrumbList does not match the expected trail")
            continue
        canonical = CANONICAL_RE.search(text)
        canonical_url = canonical.group(1) if canonical else None
        if canonical_url != expected[-1]["item"]:
            errors.append(f"{rel}: breadcrumb URL {expected[-1]['item']} does not match canonical {canonical_url}")
        for item in expected:
            if trailing_slash_url(item["item"]):
                errors.append(f"{rel}: breadcrumb URL has a trailing slash ({item['item']})")
    return errors


def check_modulo_squares() -> list[str]:
    errors = []
    directory = ROOT / "games" / "modulo-squares"
    for page in sorted(directory.glob("*.html")):
        text = page.read_text(encoding="utf-8")
        rel = page.relative_to(ROOT)
        if 'name="apple-itunes-app"' not in text or "app-id=6783995654" not in text:
            errors.append(f"{rel}: missing apple-itunes-app app-id=6783995654")
        if "aggregateRating" in text:
            errors.append(f"{rel}: do not add aggregateRating")
        if re.search(r"\bnine buckets\b", text, re.I):
            errors.append(f"{rel}: still says nine buckets")
        if "Remove Ads" in text:
            errors.append(f"{rel}: still calls the purchase Remove Ads")
        for match in re.finditer(r'<script type="application/ld\+json">(.*?)</script>', text, re.S):
            try:
                data = json.loads(match.group(1))
            except json.JSONDecodeError as exc:
                errors.append(f"{rel}: invalid JSON-LD ({exc})")
                continue
            if data.get("@type") != "MobileApplication" or data.get("name") != "Modulo Squares":
                continue
            offers = data.get("offers") or {}
            if str(offers.get("price")) not in {"0", "0.0", "0.00"} or offers.get("priceCurrency") != "USD":
                errors.append(f"{rel}: MobileApplication offers must be price 0 USD")
            if data.get("url") != APP_STORE or data.get("sameAs") != APP_STORE:
                errors.append(f"{rel}: MobileApplication url and sameAs must point at the App Store listing")
    return errors


COOKIE_PAGES = [
    Path("cookies.html"),
    Path("games/modulo-squares/cookies.html"),
    Path("games/intercept-echo/cookies.html"),
    Path("games/memory-survival/cookies.html"),
]


def check_consent() -> list[str]:
    """GA4 is installed once, in consent.js, on every page this site serves."""
    errors = []
    path = ROOT / "consent.js"
    if not path.is_file():
        return ["consent.js: missing"]
    text = path.read_text(encoding="utf-8")
    for token in (
        'var GA_ID = "G-1EY4G3KS4F"',
        'gtag("config", GA_ID)',
        'gtag("event", "app_store_click"',
        'transport_type: "beacon"',
        'send_to: GA_ID',
        'analytics_storage: "denied"',
        'ad_storage: "denied"',
        "GTM-N7NQ6PMN",
        "&l=gtmDataLayer",
        'STORAGE_KEY = "ng-consent"',
    ):
        if token not in text:
            errors.append(f"consent.js: missing {token}")
    if len(re.findall(r"(?<!function )loadGTM\(", text)) != 2:
        errors.append("consent.js: GTM should load only for a stored grant and for Accept")
    if 'gtag("config", GA_ID)' not in text:
        errors.append("consent.js: GA4 config is missing")
    if "firebase.modulosquares.json" in text:
        errors.append("consent.js: do not couple analytics to the redirect site config")
    for page in site_pages():
        rel = page.relative_to(ROOT)
        if "redirect-sites" in rel.parts:
            continue
        if 'src="/consent.js"' not in page.read_text(encoding="utf-8"):
            errors.append(f"{rel}: missing /consent.js")
    for rel in COOKIE_PAGES:
        page = ROOT / rel
        body = page.read_text(encoding="utf-8") if page.is_file() else ""
        if rel == Path("cookies.html"):
            for disclosure in (
                "Google Analytics",
                "Analytics cookies are disabled unless you accept",
                "limited usage information without using analytics cookies",
                "Additional analytics tools load only after you accept",
                'id="cookie-manage"',
            ):
                if disclosure not in body:
                    errors.append(f"{rel}: missing public consent disclosure or control: {disclosure}")
            for detail in ("G-1EY4G3KS4F", "GTM-N7NQ6PMN", "ng-consent", "ng_env_gate_email"):
                if detail in body:
                    errors.append(f"{rel}: avoid exposing implementation identifiers in policy copy")
        else:
            if "G-1EY4G3KS4F" not in body:
                errors.append(f"{rel}: cookie policy should name the GA4 measurement ID")
            if "Google Tag Manager loads only after you accept" not in body:
                errors.append(f"{rel}: cookie policy should keep GTM behind Accept")
    privacy = (ROOT / "privacy.html").read_text(encoding="utf-8")
    if "Google Analytics" not in privacy:
        errors.append("privacy.html: should describe Google Analytics")
    return errors


def main() -> int:
    errors = []
    pages = 0
    site = SITE
    if True:
        for page in sorted(p for p in site.rglob("*.html") if not SKIP & set(p.relative_to(ROOT).parts)):
            pages += 1
            rel = page.relative_to(ROOT)
            parser = Page()
            parser.feed(page.read_text(encoding="utf-8"))
            for ok, label in ((parser.lang, "<html lang>"), (parser.title, "<title>"), (parser.viewport, "viewport meta")):
                if not ok:
                    errors.append(f"{rel}: missing {label}")
            if page.name != "404.html" and not parser.description:
                errors.append(f"{rel}: missing meta description")
            # Games are direct-access sites, not part of advisory navigation.
            for link in parser.links:
                parsed = urlparse(link)
                if parsed.netloc and parsed.netloc != urlparse(ORIGIN).netloc:
                    continue
                target = local_target(site, page, parsed.path if parsed.netloc else link)
                if target is None:
                    continue
                games_root = site / "games"
                if target == games_root or target == games_root / "index.html" or (
                    rel.parent == Path(".") and target.is_relative_to(games_root)
                ):
                    errors.append(f"{rel}: game sites must be accessed directly, not via {link!r}")
            for ref in parser.refs:
                parsed_ref = urlparse(ref)
                if not parsed_ref.scheme and not parsed_ref.netloc and parsed_ref.path.endswith(".html"):
                    errors.append(f"{rel}: use a clean URL instead of {ref!r}")
                target = local_target(site, page, ref)
                if target is None:
                    continue
                if not target.exists():
                    # clean URLs: /about resolves to about.html
                    clean = target.with_name(target.name + ".html") if not target.suffix else target
                    if not clean.exists():
                        errors.append(f"{rel}: broken local reference {ref!r}")
            for label, url in (("canonical", parser.canonical), ("og:url", parser.og_url)):
                if url and trailing_slash_url(url):
                    errors.append(f"{rel}: {label} should not use a trailing slash ({url})")
    if not (ROOT / "404.html").is_file():
        errors.append("404.html: missing custom 404 page")
    errors.extend(check_sitemap())
    errors.extend(check_modulo_squares())
    errors.extend(check_breadcrumbs())
    errors.extend(check_consent())
    for name in JSON_FILES:
        path = ROOT / name
        if path.exists():
            try:
                data = json.loads(path.read_text(encoding="utf-8"))
            except json.JSONDecodeError as exc:
                errors.append(f"{name}: invalid JSON ({exc})")
                continue
            hosting = data.get("hosting") if isinstance(data, dict) else None
            if isinstance(hosting, dict):
                for rewrite in hosting.get("rewrites") or []:
                    if rewrite.get("destination") == "/index.html":
                        errors.append(f"{name}: rewrite to /index.html serves the homepage for unknown URLs")
    if pages == 0:
        errors.append("no HTML pages found ")
    for line in errors:
        print(f"ERROR {line}")
    print(f"checked {pages} pages, {len(errors)} problem(s)")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
