"""Check the review board, PGN placeholders, and keyboard controls in Chromium."""
import os
import re
from playwright.sync_api import expect, sync_playwright

root = os.environ.get("CHESSLENS_TEST_URL", "http://127.0.0.1:4188/chesslens/")
labels = {
    "en": ("Paste PGN", "Import game", "Depth", "Start analysis",
           "Game review board", "Move list", "White — Black"),
    "th": ("วางข้อความ PGN", "นำเข้าเกม", "ความลึก", "เริ่มวิเคราะห์",
           "กระดานรีวิวเกม", "รายการเดิน", "ขาว — ดำ"),
}

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ.get("CHESSLENS_CHROMIUM"))
    for width in (360, 390, 768, 800, 1280, 1440, 1920):
        for lang, (paste, load, depth, start, board_label, moves, players) in labels.items():
            page = browser.new_page(viewport={"width": width, "height": 844})
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto(root + ("?view=review&lang=th" if lang == "th" else "?view=review"))
            expect(page.locator("html")).to_have_attribute("lang", lang)
            page.get_by_label(paste).fill(
                '[White "?"]\n[Black "?"]\n[Date "????.??.??"]\n\n1. e4 e5 2. Nf3 Nc6 *'
            )
            page.get_by_role("button", name=load, exact=True).click()
            expect(page.get_by_role("combobox").filter(has_text=players)).to_be_visible()
            expect(page.get_by_text("????.??.??", exact=False).and_(page.locator(":not(textarea)"))).to_have_count(0)
            page.get_by_label(depth).select_option("12")
            page.get_by_role("button", name=start, exact=True).click()
            page.wait_for_function("!!localStorage.getItem('chesslens.review.v1.latest')")
            board = page.get_by_role("region", name=board_label)
            expect(page.get_by_role("heading", name=players)).to_be_visible()
            expect(page.get_by_text("????.??.??", exact=False).and_(page.locator(":not(textarea)"))).to_have_count(0)
            for side in players.split(" — "):
                expect(board.locator("../..").get_by_text(side, exact=True)).to_have_count(1)
                expect(page.get_by_text(f"{side} {side}", exact=True)).to_have_count(0)
            move_list = page.get_by_role("heading", name=moves).locator("..")
            target = move_list.get_by_role("button", name=re.compile(r"\bNf3\b"))
            target.click()
            expect(target).to_have_attribute("aria-current", "true")
            if width <= 390:
                expect(board).to_be_in_viewport(ratio=0.99)
                expect(target).to_be_in_viewport()
            page.keyboard.press("Home")
            expect(move_list.get_by_role("button").first).to_have_attribute("aria-current", "true")
            page.keyboard.press("ArrowRight")
            expect(move_list.get_by_role("button", name=re.compile(r"\be4\b"))).to_have_attribute("aria-current", "true")
            page.keyboard.press("End")
            expect(move_list.get_by_role("button").last).to_have_attribute("aria-current", "true")
            page.keyboard.press("ArrowLeft")
            expect(target).to_have_attribute("aria-current", "true")
            assert page.evaluate("document.documentElement.scrollWidth") <= width
            if screenshots := os.environ.get("CHESSLENS_SCREENSHOTS"):
                page.screenshot(path=f"{screenshots}/review-{width}-{lang}.png")
            assert not errors, errors
            page.close()
            print(f"{width}px {lang}: PGN headers, move selection, and keyboard navigation passed")
    browser.close()
