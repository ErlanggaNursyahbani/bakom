"""Screenshots of news articles for the reports (Playwright + system Chrome, no browser download): a phone-sized page
(capture) or a short desktop crop from the headline down (capture_headline, headline_shots for a batch)."""
import base64
import logging
import os
import tempfile
from concurrent.futures import ThreadPoolExecutor, wait
from pathlib import Path

log = logging.getLogger(__name__)
TIMEOUT_MS = 20_000
BLOCKED_HOSTS = ("doubleclick.net", "googlesyndication.com", "google-analytics.com", "googletagmanager.com",
                 "googletagservices.com", "adservice.google", "amazon-adsystem.com", "criteo", "taboola.com",
                 "outbrain.com", "mgid.com", "dable.io", "facebook.net", "scorecardresearch.com", "hotjar.com",
                 "chartbeat", "quantserve.com", "teads.tv", "innity", "adnxs.com", "pubmatic.com", "rubiconproject.com")
COOKIE_BUTTONS = ("Terima", "Setuju", "Saya setuju", "Accept", "Accept all", "Agree", "Izinkan", "Mengerti", "OK")
MOBILE_UA = ("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 "
             "(KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1")
CHROME = ("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/opt/google/chrome/chrome")  # channel="chrome"


def enabled() -> bool:
    """BAKOM_REPORTS_SCREENSHOTS=0/1 switches capture off/on (tests, CI); unset = on when system Chrome is installed."""
    flag = os.environ.get("BAKOM_REPORTS_SCREENSHOTS", "").strip()
    return flag != "0" if flag else any(Path(c).exists() for c in CHROME)


def _route(route):
    req = route.request
    if req.resource_type == "media" or any(h in req.url for h in BLOCKED_HOSTS):
        return route.abort()
    return route.continue_()


def capture(url: str, out_path: str | Path) -> Path | None:
    """Save a 390x844 (2x) screenshot of `url` to out_path (.jpg or .png); None when the page cannot be captured."""
    from playwright.sync_api import Error, sync_playwright

    out = Path(out_path)
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(channel="chrome")
            try:
                ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                                          is_mobile=True, has_touch=True, user_agent=MOBILE_UA, locale="id-ID")
                ctx.set_default_timeout(TIMEOUT_MS)
                ctx.route("**/*", _route)
                page = ctx.new_page()
                page.goto(url, wait_until="domcontentloaded", timeout=TIMEOUT_MS)
                try:  # heavy pages may never reach "load"; take what has rendered by then
                    page.wait_for_load_state("load", timeout=8_000)
                except Error:
                    pass
                _consent(page)
                kw = {"quality": 80} if out.suffix.lower() in (".jpg", ".jpeg") else {}
                page.screenshot(path=str(out), **kw)
            finally:
                browser.close()
    except Error as err:
        log.warning("screenshot %s: %s", url, err)
        return None
    return out


# Hides fixed/sticky overlays (ads, consent, app banners), then returns the viewport box of the visible <h1> that
# shares the most words with `title` (page coordinates) and that share (0..1); null when the page has no visible <h1>.
HEADLINE_JS = """(title) => {
  for (const el of document.querySelectorAll('body *')) {
    const pos = getComputedStyle(el).position;
    if (pos === 'fixed' || pos === 'sticky') el.style.setProperty('display', 'none', 'important');
  }
  document.documentElement.style.overflow = document.body.style.overflow = 'visible';
  const words = s => new Set((s || '').toLowerCase().match(/[\\p{L}\\p{N}]{4,}/gu) || []);
  const want = words(title);
  let best = null, score = -1;
  for (const h of document.querySelectorAll('h1')) {
    const r = h.getBoundingClientRect();
    if (r.width < 50 || r.height < 10) continue;
    const got = words(h.innerText), hit = [...want].filter(w => got.has(w)).length / Math.max(want.size, 1);
    if (hit > score) { best = h; score = hit; }
  }
  if (!best) return null;
  const r = best.getBoundingClientRect();
  return {x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height, match: score};
}"""


def capture_headline(url: str, out_path: str | Path, title: str | None = None, timeout_ms: int = 15_000,
                     width: int = 1024, aspect: float = 3.8) -> Path | None:
    """Desktop JPEG crop (aspect width:height) from the article headline down, for a short card; None when the page
    cannot be loaded or shows no <h1> sharing at least half its words with `title` (consent wall, paywall, home page)."""
    from playwright.sync_api import Error, sync_playwright

    out = Path(out_path)
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(channel="chrome")
            try:
                ctx = browser.new_context(viewport={"width": width, "height": 800}, locale="id-ID")
                ctx.set_default_timeout(timeout_ms)
                ctx.route("**/*", _route)
                page = ctx.new_page()
                page.goto(url, wait_until="domcontentloaded", timeout=timeout_ms)
                try:
                    page.wait_for_load_state("load", timeout=min(5_000, timeout_ms))
                except Error:
                    pass
                _consent(page)
                box = page.evaluate(HEADLINE_JS, title or "")
                if not box or (title and box["match"] < 0.5):
                    log.info("screenshot %s: judul tidak ditemukan di halaman", url)
                    return None
                x = max(0, box["x"] - 24)
                w = min(width - x, max(box["width"] + 48, 640))
                page.screenshot(path=str(out), type="jpeg", quality=70, full_page=True,
                                clip={"x": x, "y": max(0, box["y"] - 16), "width": w, "height": round(w / aspect)})
            finally:
                browser.close()
    except Error as err:
        log.warning("screenshot %s: %s", url, err)
        return None
    return out


def _consent(page) -> None:
    """Best effort: click the first visible consent button."""
    from playwright.sync_api import Error

    for label in COOKIE_BUTTONS:
        button = page.get_by_role("button", name=label, exact=True)
        try:
            if button.count() and button.first.is_visible():
                button.first.click(timeout=1_500)
                return
        except Error:
            continue


def headline_shots(items: list[tuple[str | None, str]], budget_s: float = 90, workers: int = 4,
                   timeout_ms: int = 15_000) -> list[str | None]:
    """JPEG data URIs of capture_headline for (url, title) items, in order, `workers` pages at a time. None for an item
    without a url, one that failed, or one not done within budget_s for the whole batch (the caller keeps its text crop).
    All None when enabled() is off. A page past the budget is left to its own Playwright timeouts in the background."""
    out: list[str | None] = [None] * len(items)
    todo = [i for i, (url, _) in enumerate(items) if url]
    if not todo or not enabled():
        return out
    ex = ThreadPoolExecutor(workers)
    jobs = {ex.submit(_headline_uri, items[i][0], items[i][1], timeout_ms): i for i in todo}
    done, late = wait(jobs, timeout=budget_s)
    ex.shutdown(wait=False, cancel_futures=True)
    for job in done:
        try:
            out[jobs[job]] = job.result()
        except Exception as err:  # noqa: BLE001 - any failure (no Chrome, disk, ...) falls back to the text crop
            log.warning("screenshot %s: %s", items[jobs[job]][0], err)
    if late:
        log.warning("%d tangkapan layar melewati batas %s detik", len(late), budget_s)
    return out


def _headline_uri(url: str, title: str, timeout_ms: int) -> str | None:
    with tempfile.TemporaryDirectory() as tmp:
        path = capture_headline(url, Path(tmp) / "shot.jpg", title, timeout_ms)
        return "data:image/jpeg;base64," + base64.b64encode(path.read_bytes()).decode() if path else None
