"""Check keyboard moves, puzzle playback, and localized offline links."""
import os

from playwright.sync_api import expect, sync_playwright

root = os.environ.get("CHESSLENS_TEST_URL", "http://127.0.0.1:4188/chesslens/")
promotion = {
    "pgn": '[SetUp "1"]\n[FEN "7k/P7/8/8/8/8/8/7K w - - 0 1"]\n\n*',
    "player": "w",
    "orientation": "w",
    "choice": "white",
    "level": 1,
    "manualEnd": None,
}
fools_mate = {
    "positions": [{
        "sourceId": "offline-game", "ply": 4, "solution": "d8h4",
        "theme": "mate", "san": "Qh4#",
        "fen": "rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2",
    }],
    "games": {"offline-game": {"pgn": "1. f3 e5 2. g4 Qh4# 0-1"}},
}

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get("CHESSLENS_CHROMIUM"),
    )
    en = browser.new_context(viewport={"width": 1280, "height": 900})
    page = en.new_page()
    page.goto(root)
    move = page.get_by_label("Enter a move", exact=True)
    move.fill("e5")
    move.press("Enter")
    expect(move).to_have_attribute("aria-invalid", "true")
    move.fill("Nf3")
    move.press("Enter")
    expect(page.get_by_role("button", name="Nf3", exact=True)).to_be_visible()
    expect(page.locator("tbody button").nth(1)).to_be_visible(timeout=25000)
    page.evaluate(
        "value => localStorage.setItem('chesslens.play.v1', JSON.stringify(value))",
        promotion,
    )
    page.reload()
    move.fill("a7a8r")
    move.press("Enter")
    expect(page.get_by_role("button", name="a8=R+", exact=True)).to_be_visible()
    en.close()

    th = browser.new_context(viewport={"width": 390, "height": 844})
    page = th.new_page()
    page.goto(root + "?lang=th")
    nav = page.get_by_role("navigation", name="เมนูหลัก")
    nav.get_by_role("link", name="รีวิวเกม", exact=True).click()
    expect(page.locator("html")).to_have_attribute("lang", "th")
    nav.get_by_role("link", name="โจทย์หมากรุก", exact=True).click()
    daily = page.get_by_role("button", name="โจทย์ประจำวัน", exact=True)
    expect(daily).to_have_class("control primary-control")
    daily.click()
    expect(page.get_by_role("heading", name="ข้อ 1 / 3", exact=False)).to_be_visible()

    page.get_by_role("button", name="เกมผู้เล่นระดับสูง", exact=True).click()
    move = page.get_by_label("พิมพ์ตาเดิน", exact=True)
    move.fill("Qb7")
    move.press("Enter")
    expect(page.get_by_text("ลองอีกครั้ง", exact=True)).to_be_visible()
    move.fill("b3b8")
    move.press("Enter")
    expect(page.get_by_text("ถูกต้อง เดินต่อจนรุกฆาต", exact=True)).to_be_visible()
    move.fill("Rd8#")
    move.press("Enter")
    expect(page.get_by_text("Qb8+ Nxb8 Rd8#", exact=False)).to_be_visible()
    page.get_by_role("button", name="ข้อถัดไป", exact=True).click()

    for action in ("ดูเฉลย", "ดูเฉลยอีกครั้ง"):
        page.get_by_role("button", name=action, exact=True).click()
        expect(page.get_by_text("กำลังเล่นเฉลย 1/3", exact=True)).to_be_visible()
        expect(page.get_by_text("กำลังเล่นเฉลย 2/3", exact=True)).to_be_visible()
        expect(page.get_by_text("Qf6+ Nxf6 Be7#", exact=False)).to_be_visible()
    page.get_by_role("button", name="ข้อถัดไป", exact=True).click()
    expect(page.get_by_role("heading", name="ข้อ 3 / 5", exact=False)).to_be_visible()
    expect(page.get_by_role("button", name="ดูเฉลย", exact=True)).to_be_enabled()
    assert page.evaluate("document.documentElement.scrollWidth") <= 390

    page.evaluate(
        "value => localStorage.setItem('chesslens.puzzles.v1', JSON.stringify(value))",
        fools_mate,
    )
    page.wait_for_function("!!navigator.serviceWorker.controller", timeout=30000)
    th.set_offline(True)
    page.goto(root + "?view=review&lang=th")
    expect(page.get_by_role("heading", name="รีวิวเกมด้วย Stockfish")).to_be_visible()
    page.goto(root + "?view=puzzles&source=offline-game&lang=th")
    expect(page.get_by_role("heading", name="ข้อ 1 / 1", exact=False)).to_be_visible()
    page.get_by_label("พิมพ์ตาเดิน", exact=True).fill("Qh4#")
    page.get_by_label("พิมพ์ตาเดิน", exact=True).press("Enter")
    expect(page.get_by_text("ถูกต้อง · Qh4#", exact=True)).to_be_visible()
    th.close()
    browser.close()
    print("Passed: keyboard moves and promotion, Thai navigation, daily puzzles, replay and offline links")
