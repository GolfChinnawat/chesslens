"""Check the published layout on all routes using a Supabase-enabled build."""
import os
from playwright.sync_api import expect, sync_playwright

root = os.environ.get("CHESSLENS_TEST_URL", "http://127.0.0.1:4187/chesslens/")
views = ("review", "account", "puzzles", "online", "play")

with sync_playwright() as playwright:
    for width in (360, 390, 768, 800, 1280, 1440, 1920):
        browser = playwright.chromium.launch(
            executable_path=os.environ.get("CHESSLENS_CHROMIUM"),
            args=[] if os.name == "nt" else ["--no-sandbox", "--no-zygote", "--disable-gpu", "--single-process"],
        )
        page = browser.new_page(viewport={"width": width, "height": 844})
        reference = None
        for view in views:
            href = "./" if view == "play" else "?view=" + view
            page.goto(root if view == "play" else root + href)
            nav = page.get_by_role("navigation", name="Main navigation")
            links = nav.get_by_role("link")
            expect(links).to_have_count(len(views))
            expect(nav.locator('[aria-current="page"]')).to_have_attribute("href", href)
            active = nav.locator('[aria-current="page"]')
            expect(active).to_have_count(1)
            color = active.evaluate("link => getComputedStyle(link).backgroundColor")
            assert color == "rgb(151, 255, 18)", (view, color)
            expect(page.get_by_text("Current page", exact=True)).to_have_count(0)
            brand = page.get_by_role("link", name="ChessLens", exact=True)
            expect(brand).to_be_visible()
            positions = links.evaluate_all(
                "links => links.map(link => link.getBoundingClientRect().toJSON())"
            )
            positions.append(brand.bounding_box())
            if reference is None:
                reference = positions
            assert positions == reference, (width, view)
            assert page.evaluate("document.documentElement.scrollWidth") <= width
            brand.click()
            expect(page.get_by_role("heading", name="Play against Stockfish")).to_be_visible()
            assert page.url == root
            report = page.get_by_role("link", name="Report a bug on GitHub")
            expect(report).to_be_visible()
            assert report.bounding_box()["height"] >= 24
            if width >= 768:
                assert page.evaluate("document.documentElement.scrollHeight") <= 845
        page.goto(root + "?view=opening")
        expect(page.get_by_role("heading", name="Play against Stockfish")).to_be_visible()
        expect(page.get_by_role("link", name="Openings", exact=True)).to_have_count(0)
        page.goto(root + "?view=smoke")
        expect(page.get_by_role("heading", name="Stockfish smoke test")).to_be_visible()
        nav = page.get_by_role("navigation", name="Main navigation")
        expect(nav.locator('a[href="?view=smoke"]')).to_have_count(0)
        expect(nav.locator('[aria-current="page"]')).to_have_count(0)
        print(f"{width}px: all navigation positions and Home links passed")
        browser.close()
