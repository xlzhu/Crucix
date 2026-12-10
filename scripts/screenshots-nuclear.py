"""Nuclear Watch panel — localized site names.

Checks: every site row renders the established Chinese name (no leftover English
label), the numeric reading and CPM unit are untouched, rows do not overflow, and
the map popup subtitle is localized rather than hardcoded.
"""

import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

PORT = sys.argv[1] if len(sys.argv) > 1 else "3117"
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else Path("../docs/screenshots")
LANG = sys.argv[3] if len(sys.argv) > 3 else "zh"
OUT.mkdir(parents=True, exist_ok=True)

CJK = __import__("re").compile(r"[\u3400-\u4dbf\u4e00-\u9fff]")
EXPECTED_ZH = {
    "zaporizhzhia": "扎波罗热核电站",
    "chernobyl": "切尔诺贝利隔离区",
    "bushehr": "布什尔核电站",
    "yongbyon": "宁边核设施",
    "fukushima": "福岛第一核电站",
    "dimona": "迪莫纳核基地",
}
# Upstream English labels, used to prove nothing leaked into the zh panel.
ENGLISH_LABELS = [
    "Zaporizhzhia", "Chernobyl", "Bushehr", "Yongbyon", "Fukushima", "Dimona",
]

result = {"port": PORT, "lang": LANG, "checks": {}, "rows": [], "errors": []}

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1680, "height": 1000}, device_scale_factor=2)
    page.on("console", lambda m: result["errors"].append(m.text) if m.type == "error" else None)
    page.goto(f"http://127.0.0.1:{PORT}/", wait_until="networkidle", timeout=90000)
    # The dashboard boots behind a full-screen terminal animation.
    page.wait_for_selector("#main", timeout=60000)
    page.wait_for_timeout(7000)
    page.wait_for_selector(".site-row", timeout=45000)
    page.wait_for_function(
        "() => document.querySelectorAll('.site-row').length === 6",
        timeout=45000,
    )

    result["rows"] = page.evaluate(
        """() => [...document.querySelectorAll('.site-row')].map(r => {
             const spans = r.querySelectorAll('span');
             return {
               name: spans[0]?.textContent.trim() || '',
               value: spans[1]?.textContent.trim() || '',
               overflow: r.scrollWidth - r.clientWidth,
             };
           })"""
    )

    names = [r["name"] for r in result["rows"]]
    values = [r["value"] for r in result["rows"]]

    result["checks"]["six_rows"] = len(result["rows"]) == 6
    result["checks"]["all_rows_fit"] = all(r["overflow"] <= 1 for r in result["rows"])

    if LANG == "zh":
        result["checks"]["all_names_cjk"] = all(CJK.search(n) for n in names)
        result["checks"]["expected_names"] = all(
            any(zh in n for n in names) for zh in EXPECTED_ZH.values()
        )
        result["checks"]["no_english_leftover"] = not any(
            label in " ".join(names) for label in ENGLISH_LABELS
        )
        result["checks"]["no_data_localized"] = any("无数据" in v for v in values)
    else:
        joined = " ".join(names)
        result["checks"]["all_names_english"] = all(label in joined for label in ENGLISH_LABELS)

    # Units and readings must survive the label change untouched.
    result["checks"]["cpm_unit_kept"] = any(v.endswith("CPM") for v in values)
    result["checks"]["numeric_format"] = all(
        v == "无数据" or v == "No data" or (v.endswith(" CPM") and v.split(" ")[0].replace(".", "").isdigit())
        for v in values
    )
    result["checks"]["no_console_errors"] = len(result["errors"]) == 0

    # Match on the panel heading: "传感器矩阵" also contains the words 核设施/监测点,
    # so filtering on body text picks up two panels.
    heading = "Nuclear Watch" if LANG == "en" else "核设施监测"
    panel = page.locator("#leftRail .g-panel").filter(has=page.locator("h3", has_text=heading))
    shot = OUT / f"dashboard-{LANG}-nuclear.png"
    if panel.count():
        panel.first.screenshot(path=str(shot))
    else:
        page.query_selector("#leftRail").screenshot(path=str(shot))
    result["shot"] = str(shot)

    # The map popup subtitle comes from the server-injected locale. Checking the
    # rendered document text would also match the <script> source, so assert on the
    # runtime locale object the renderer actually reads.
    result["checks"]["runtime_locale_sites"] = page.evaluate(
        """() => {
             const loc = (window.__CRUCIX_LOCALE__ || {}).nuclear || {};
             const sites = loc.sites || {};
             return Object.keys(sites).length === 6
               && Object.values(sites).every(v => /[\\u4e00-\\u9fff]/.test(v));
           }"""
    ) if LANG == "zh" else page.evaluate(
        """() => Object.keys(((window.__CRUCIX_LOCALE__ || {}).nuclear || {}).sites || {}).length === 6"""
    )
    result["checks"]["runtime_locale_popup_subtitle"] = page.evaluate(
        """() => {
             const v = ((window.__CRUCIX_LOCALE__ || {}).nuclear || {}).radiationMonitoring;
             return typeof v === 'string' && v.length > 0 && !/Radiation Monitoring/.test(v);
           }"""
    ) if LANG == "zh" else True
    browser.close()

print(json.dumps(result, ensure_ascii=False, indent=1))
failed = [k for k, v in result["checks"].items() if not v]
print("ALL_PASS" if not failed else "FAILED: " + ", ".join(failed))
sys.exit(0 if not failed else 1)
