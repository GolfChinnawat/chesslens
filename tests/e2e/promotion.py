"""Check click and drag promotions against a served ChessLens build."""

import os
from playwright.sync_api import expect, sync_playwright

url = os.environ.get("CHESSLENS_TEST_URL", "http://127.0.0.1:4188/chesslens/")
state = {
    "pgn": '[SetUp "1"]\n[FEN "7k/P7/8/8/8/8/8/7K w - - 0 1"]\n\n*',
    "player": "w",
    "orientation": "w",
    "choice": "white",
    "level": 1,
    "manualEnd": None,
}

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get("CHESSLENS_CHROMIUM"),
        args=["--no-sandbox", "--no-zygote", "--disable-gpu"],
    )
    for drag in (False, True):
        context = browser.new_context(viewport={"width": 1200, "height": 900})
        page = context.new_page()
        page.goto(url + "?lang=en")
        page.evaluate(
            "state => localStorage.setItem('chesslens.play.v1', JSON.stringify(state))",
            state,
        )
        page.reload()
        source = page.locator('[data-square="a7"]')
        target = page.locator('[data-square="a8"]')
        picker = page.get_by_role("dialog", name="Choose a promotion piece")
        if drag:
            source.scroll_into_view_if_needed()
            origin = source.bounding_box()
            destination = target.bounding_box()
            assert origin and destination
            page.mouse.move(origin["x"] + origin["width"] / 2, origin["y"] + origin["height"] / 2)
            page.mouse.down()
            page.mouse.move(destination["x"] + destination["width"] / 2,
                            destination["y"] + destination["height"] / 2, steps=12)
            page.mouse.up()
        else:
            source.click()
            target.click()

        expect(picker).to_have_count(1)
        expect(page.get_by_role("dialog")).to_have_count(1)
        picker.get_by_role("button", name="rook", exact=True).click()
        expect(picker).to_have_count(0)
        expect(page.locator('[data-square="a8"] [data-piece="wR"]')).to_have_count(1)
        expect(page.get_by_role("button", name="a8=R+", exact=True)).to_have_count(1)
        expect(page.get_by_role("dialog")).to_have_count(0)
        context.close()
        print(f"{'Drag' if drag else 'Click'} promotion passed")
