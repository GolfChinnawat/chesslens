"""Run against a served ChessLens build."""

import os
import re
from playwright.sync_api import expect, sync_playwright

url = os.environ.get("CHESSLENS_TEST_URL", "http://127.0.0.1:4188/chesslens/")
red = re.compile(r"rgba\(255, 0, 0, 0\.45\)")

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get("CHESSLENS_CHROMIUM"),
    )
    page = browser.new_page(viewport={"width": 1200, "height": 900})
    page.goto(url + "?lang=en")
    saved = "localStorage.getItem('chesslens.play.v1')"
    page.evaluate("""localStorage.setItem('chesslens.play.v1', JSON.stringify({
        pgn: '1. e4 e5 *', player: 'w', orientation: 'w', choice: 'white',
        level: 1, manualEnd: null
    }))""")
    page.reload()

    def square(name):
        return page.locator(f'[data-square="{name}"]')

    def tile(name):
        return square(name).locator(":scope > div").first

    expect(square("e5").locator('[data-piece="bP"]')).to_have_count(1)
    before = page.evaluate(saved)
    last = tile("e5").evaluate("el => getComputedStyle(el).boxShadow")
    assert last != "none"
    menu = """el => el.dispatchEvent(new MouseEvent('contextmenu',
        {bubbles: true, cancelable: true, button: 2}))"""
    assert not square("e5").evaluate(menu)
    flip = page.get_by_role("button", name="Flip board", exact=True)
    assert flip.evaluate(menu)
    square("e5").click(button="right")
    square("a3").click(button="right")
    expect(tile("a3")).to_have_css("box-shadow", red)
    expect(tile("e5")).to_have_css("box-shadow", red)
    expect(tile("e5")).to_have_css("box-shadow", re.compile(re.escape(last)))
    square("e5").click(button="right")
    expect(tile("e5")).to_have_css("box-shadow", last)
    square("c3").hover()
    page.mouse.down(button="right")
    square("c6").hover()
    page.mouse.up(button="right")
    expect(page.locator('marker[id^="arrowhead-"]')).to_have_count(1)
    for name in ("c3", "c6"):
        expect(tile(name)).not_to_have_css("box-shadow", red)
    assert page.evaluate(saved) == before

    flip.click()
    assert square("a3").bounding_box()["x"] > square("h3").bounding_box()["x"]
    expect(tile("a3")).to_have_css("box-shadow", red)
    square("b3").click(button="right")
    expect(tile("b3")).to_have_css("box-shadow", red)
    square("g1").click()
    for name in ("a3", "b3"):
        expect(tile(name)).not_to_have_css("box-shadow", red)
    expect(tile("f3")).to_have_css("background-image", re.compile("radial-gradient"))
    square("f3").click(button="right")
    expect(tile("f3")).to_have_css("box-shadow", red)
    expect(tile("f3")).to_have_css("background-image", re.compile("radial-gradient"))
    square("f3").click()
    expect(square("f3").locator('[data-piece="wN"]')).to_have_count(1)
    expect(tile("f3")).not_to_have_css("box-shadow", red)

    page.goto("about:blank")
    page.add_init_script(f"localStorage.setItem('chesslens.play.v1', {before!r})")
    page.goto(url + "?lang=en")
    knight = square("g1").locator('[data-piece="wN"]')
    expect(knight).to_have_attribute("draggable", "true")
    # Match the promotion test and let the initial position animation finish.
    page.wait_for_timeout(250)
    square("g1").click(button="right")
    expect(tile("g1")).to_have_css("box-shadow", red)
    knight.drag_to(square("f3"))
    expect(square("f3").locator('[data-piece="wN"]')).to_have_count(1)
    expect(tile("g1")).not_to_have_css("box-shadow", red)
    browser.close()
    print("Square highlights passed")
