#!/usr/bin/env python3
"""Capture dashboard screenshots for the zh/en view matrix (T5 verification).

Usage: python3 scripts/screenshots.py <lang> [outdir]
Requires: playwright (python) with chromium installed.
"""
import sys
import os
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

lang = sys.argv[1] if len(sys.argv) > 1 else "zh"
outdir = Path(sys.argv[2] if len(sys.argv) > 2 else "docs/screenshots")
outdir.mkdir(parents=True, exist_ok=True)
base = "http://127.0.0.1:3117"

console_errors = []
result = {"lang": lang, "shots": [], "console_errors": [], "probe": {}}

with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=1)
    page = ctx.new_page()
    page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: console_errors.append(f"pageerror: {e}"))

    page.goto(base, wait_until="domcontentloaded", timeout=60000)
    page.wait_for_selector("#main", timeout=60000)
    page.wait_for_timeout(6000)  # let panels render / fonts settle

    result["probe"]["title"] = page.title()
    result["probe"]["html_lang"] = page.evaluate("document.documentElement.lang")
    result["probe"]["brand"] = page.inner_text(".brand") if page.query_selector(".brand") else None
    result["probe"]["guide_btn"] = page.inner_text(".guide-btn") if page.query_selector(".guide-btn") else None

    shot = outdir / f"dashboard-{lang}-desktop.png"
    page.screenshot(path=str(shot), full_page=False)
    result["shots"].append(str(shot))

    # Signal guide overlay
    if page.query_selector(".guide-btn"):
        page.click(".guide-btn")
        page.wait_for_timeout(1200)
        shot = outdir / f"guide-{lang}-desktop.png"
        page.screenshot(path=str(shot), full_page=False)
        result["shots"].append(str(shot))
        result["probe"]["guide_title"] = page.inner_text("#guideTitle")
        result["probe"]["guide_first_term"] = page.inner_text(".glossary-term strong")
        result["probe"]["guide_first_label"] = page.inner_text(".glossary-line .glossary-label")
        page.click("#guideClose")
        page.wait_for_timeout(400)

    # Map popup: click the first nuclear site row if present (popup text is localized)
    page.evaluate("""() => {
        const rows = document.querySelectorAll('.site-row');
        return rows.length;
    }""")

    ctx.close()

    # Mobile viewport
    ctx2 = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                               is_mobile=True, has_touch=True)
    page2 = ctx2.new_page()
    page2.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
    page2.goto(base, wait_until="domcontentloaded", timeout=60000)
    page2.wait_for_selector("#main", timeout=60000)
    page2.wait_for_timeout(5000)
    shot = outdir / f"dashboard-{lang}-mobile.png"
    page2.screenshot(path=str(shot), full_page=False)
    result["shots"].append(str(shot))
    result["probe"]["mobile_scroll_width"] = page2.evaluate("document.documentElement.scrollWidth")
    result["probe"]["mobile_client_width"] = page2.evaluate("document.documentElement.clientWidth")
    ctx2.close()
    browser.close()

result["console_errors"] = console_errors
print(json.dumps(result, ensure_ascii=False, indent=2))
