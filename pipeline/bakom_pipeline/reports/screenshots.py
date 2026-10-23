"""Phone-sized screenshot of a news article for the report thumbnails (Playwright + system Chrome, no browser download)."""
import logging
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
                for label in COOKIE_BUTTONS:  # best effort: first consent button that is visible
                    button = page.get_by_role("button", name=label, exact=True)
                    try:
                        if button.count() and button.first.is_visible():
                            button.first.click(timeout=1_500)
                            break
                    except Error:
                        continue
                kw = {"quality": 80} if out.suffix.lower() in (".jpg", ".jpeg") else {}
                page.screenshot(path=str(out), **kw)
            finally:
                browser.close()
    except Error as err:
        log.warning("screenshot %s: %s", url, err)
        return None
    return out
