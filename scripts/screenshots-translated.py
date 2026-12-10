#!/usr/bin/env python3
"""Capture the translated (zh) dashboard for the T10 delivery report.

Verifies in a real browser that:
  1. the ticker / OSINT cards render Chinese when the round carries translations,
  2. the 译 badge flips a card back to its original text and back again,
  3. no console errors are raised by the incremental translation path.

Usage: python3 scripts/screenshots-translated.py [port] [outdir]
"""
import json
import sys
import re
from pathlib import Path

from playwright.sync_api import sync_playwright

port = sys.argv[1] if len(sys.argv) > 1 else "3118"
outdir = Path(sys.argv[2] if len(sys.argv) > 2 else "docs/screenshots")
outdir.mkdir(parents=True, exist_ok=True)
base = f"http://127.0.0.1:{port}"

CJK = re.compile(r"[\u4e00-\u9fff]")
console_errors = []
result = {"base": base, "shots": [], "console_errors": [], "probe": {}}


def first_ticker_text(page):
    return page.evaluate(
        """() => {
            const el = document.querySelector('.tk-card .tk-head') || document.querySelector('.tk-card');
            return el ? el.innerText.trim() : null;
        }"""
    )


with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=1)
    page = ctx.new_page()
    page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: console_errors.append(f"pageerror: {e}"))

    page.goto(base, wait_until="domcontentloaded", timeout=60000)
    page.wait_for_selector("#main", timeout=60000)
    page.wait_for_timeout(7000)

    result["probe"]["badges"] = page.evaluate("() => document.querySelectorAll('.tk-mt').length")
    result["probe"]["rawBadges"] = page.evaluate("() => document.querySelectorAll('.tk-mt.is-raw').length")
    text = first_ticker_text(page)
    result["probe"]["first_ticker"] = text
    result["probe"]["first_ticker_is_zh"] = bool(text and CJK.search(text))

    shot = outdir / "dashboard-zh-translated.png"
    page.screenshot(path=str(shot))
    result["shots"].append(str(shot))

    # Toggle the first badge: Chinese → original → Chinese. The ticker animates
    # continuously, so a real mouse click never sees a "stable" element: click via JS.
    if page.query_selector(".tk-mt"):
        before = page.evaluate("() => document.querySelector('.tk-mt').getAttribute('data-orig')")
        page.evaluate("() => document.querySelector('.tk-mt').click()")
        page.wait_for_timeout(600)
        result["probe"]["after_toggle_1"] = first_ticker_text(page)
        result["probe"]["toggle_shows_original"] = result["probe"]["after_toggle_1"] == (before or "").strip()
        shot = outdir / "dashboard-zh-toggle-original.png"
        page.screenshot(path=str(shot))
        result["shots"].append(str(shot))

        page.evaluate("() => document.querySelector('.tk-mt').click()")
        page.wait_for_timeout(600)
        result["probe"]["after_toggle_2"] = first_ticker_text(page)
        result["probe"]["toggle_back_is_zh"] = bool(CJK.search(result["probe"]["after_toggle_2"] or ""))

    # OSINT panel close-up (right column) — the second place translations appear.
    panel = page.query_selector("#osint") or page.query_selector(".panel-right")
    if panel:
        shot = outdir / "osint-zh-translated.png"
        panel.screenshot(path=str(shot))
        result["shots"].append(str(shot))
        result["probe"]["osint_badges"] = panel.evaluate("el => el.querySelectorAll('.tk-mt').length")

    ctx.close()
    browser.close()

result["console_errors"] = console_errors
print(json.dumps(result, ensure_ascii=False, indent=2))
