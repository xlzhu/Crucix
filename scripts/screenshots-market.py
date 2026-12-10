"""T13 — verify the Macro + Markets panel renders the two new indexes.

Checks: localised names, no `$` prefix on index points, a quote timestamp on
each index card, and crypto still carries `$` (the grouping rule did not leak).
"""
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

PORT = sys.argv[1] if len(sys.argv) > 1 else "3119"
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else Path("../docs/screenshots")
LANG = sys.argv[3] if len(sys.argv) > 3 else "zh"
OUT.mkdir(parents=True, exist_ok=True)

result = {"port": PORT, "lang": LANG, "checks": {}, "cards": [], "errors": []}

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1680, "height": 1000}, device_scale_factor=2)
    page.on("console", lambda m: result["errors"].append(m.text) if m.type == "error" else None)
    page.goto(f"http://127.0.0.1:{PORT}/", wait_until="networkidle", timeout=90000)
    # The dashboard boots behind a full-screen terminal animation; wait for the
    # main grid and let the overlay fade before measuring anything.
    page.wait_for_selector("#main", timeout=60000)
    page.wait_for_timeout(7000)
    page.wait_for_selector(".lp-macro .metrics-row .mc", timeout=45000)
    page.wait_for_function(
        "() => [...document.querySelectorAll('.lp-macro .ml')]"
        ".some(e => /上证|SSE Composite/i.test(e.textContent))",
        timeout=45000,
    )

    rows = page.query_selector_all(".lp-macro .metrics-row")
    for row in rows:
        for card in row.query_selector_all(".mc"):
            result["cards"].append({
                "name": (card.query_selector(".ml").inner_text() if card.query_selector(".ml") else ""),
                "value": (card.query_selector(".mv").inner_text() if card.query_selector(".mv") else ""),
                "sub": (card.query_selector(".ms").inner_text() if card.query_selector(".ms") else ""),
                "title": card.get_attribute("title") or "",
            })

    def find(*needles):
        for c in result["cards"]:
            if any(n.lower() in c["name"].lower() for n in needles):
                return c
        return None

    sse = find("上证指数", "SSE Composite")
    hsi = find("恒生指数", "Hang Seng")
    btc = find("Bitcoin")
    spx = find("S&P 500")

    result["checks"]["sse_present"] = bool(sse)
    result["checks"]["hsi_present"] = bool(hsi)
    result["checks"]["sse_no_dollar"] = bool(sse) and not sse["value"].startswith("$")
    result["checks"]["hsi_no_dollar"] = bool(hsi) and not hsi["value"].startswith("$")
    result["checks"]["spx_no_dollar"] = bool(spx) and not spx["value"].startswith("$")
    result["checks"]["crypto_has_dollar"] = bool(btc) and btc["value"].startswith("$")
    result["checks"]["sse_has_time"] = bool(sse) and "·" in sse["sub"]
    result["checks"]["hsi_has_time"] = bool(hsi) and "·" in hsi["sub"]
    result["checks"]["sse_title"] = bool(sse) and bool(sse["title"])
    result["checks"]["no_console_errors"] = len(result["errors"]) == 0

    shot = OUT / f"dashboard-{LANG}-indexes.png"
    page.query_selector(".lp-macro").screenshot(path=str(shot))
    result["shot"] = str(shot)
    browser.close()

print(json.dumps(result, ensure_ascii=False, indent=1))
failed = [k for k, v in result["checks"].items() if not v]
print("ALL_PASS" if not failed else "FAILED: " + ", ".join(failed))
sys.exit(0 if not failed else 1)
