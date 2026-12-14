"""Check a finished private game without accessing real accounts or rooms."""
import os
import time
from playwright.sync_api import expect, sync_playwright

root = os.environ.get("CHESSLENS_TEST_URL", "http://127.0.0.1:4188/chesslens/")
room = "bd7be724-a9f0-4f3e-a854-edf652e2ec94"
player = "8d7be724-a9f0-4f3e-a854-edf652e2ec94"
session = dict(access_token="mock-token", refresh_token="mock-refresh",
               expires_at=int(time.time()) + 3600, user=dict(id=player, aud="authenticated"))

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHESSLENS_CHROMIUM"))
    for w, h in [(1920, 975), (390, 844), (1280, 720), (360, 640),
                 (768, 1024), (1440, 900), (800, 900)]:
        page = browser.new_page(viewport={"width": w, "height": h}, service_workers="block")
        black = w not in (1280, 800)
        data = dict(id=room, room_code="A7F32B0D91", white_id="opponent" if black else player,
                    black_id=player if black else "opponent", host_side="b", revision=6,
                    turn_started_at=None, white_ms=293766, black_ms=0, discord_instance=None,
                    timed=True, pgn='[Result "1-0"]\n\n1. d4 1-0', result="1-0", reason="timeout")

        def supabase(route):
            headers = {"access-control-allow-origin": "*", "access-control-allow-headers": "*",
                       "access-control-allow-methods": "GET, POST, OPTIONS"}
            url = route.request.url
            response = None
            if "/rpc/private_opponent" in url:
                response = "Knight River"
            elif "/private_room_history?" in url:
                response = [] if "result=is.null" in url else [
                    dict(data, opponent_name="Knight River", updated_at="2026-01-02T00:00:00Z",
                         started_at="2026-01-01T01:10:00Z", ended_at="2026-01-01T01:15:00Z")
                ]
            elif "/online_rooms?" in url:
                response = data if "select=pgn&" in url else [data]
            route.fulfill(headers=headers, json=response)

        page.route("https://chesslens-test.supabase.co/**", supabase)
        page.goto(root)
        page.evaluate("s=>localStorage.setItem('sb-chesslens-test-auth-token', JSON.stringify(s))", session)
        page.goto(root + "?view=online")
        row = page.locator(".friend-row").filter(has_text="Knight River")
        expect(row).to_contain_text("Ended")
        expect(row).to_contain_text("You ran out of time" if black else "Opponent ran out of time")
        assert page.evaluate("document.documentElement.scrollWidth") <= w
        if w in (360, 1280):
            row.get_by_role("button", name="Review game").click()
            expect(page.get_by_label("Paste PGN")).to_have_value(data["pgn"])
            expect(page.get_by_label("Depth")).to_be_visible()
            expect(page.get_by_role("button", name="Start analysis")).to_be_in_viewport()
            expect(page.get_by_text("1. d4 1-0", exact=True)).to_be_visible()
            expect(page.get_by_role("progressbar")).to_have_count(0)
            assert "online=" + ("b" if black else "w") in page.url
            page.goto(root + "?view=online")
        row.get_by_role("link").click()
        dialog = page.get_by_role("dialog")
        expect(dialog).to_contain_text("You lost" if black else "You won")
        expect(dialog).to_contain_text("Knight River")
        expect(dialog).to_contain_text("You ran out of time" if black else "Opponent ran out of time")
        page.get_by_role("button", name="Close game result").click()
        expect(page.locator(".online-room-controls")).to_contain_text("Knight River")
        frame = page.locator(".online-board-frame")
        expect(frame.locator('[data-square="d4"]')).to_be_visible()
        page.wait_for_function("""() => {
          const b = document.querySelector('.online-board-frame section').getBoundingClientRect()
          return b.height > 250 && Math.abs(b.width - b.height) < 4
        }""", timeout=5000)
        board = frame.locator("section").first.bounding_box()
        offset = round(board["y"] + board["height"] / 2 - h / 2)
        print(w, h, "offset", offset, "board", board, flush=True)
        assert board["y"] >= -1 and board["y"] + board["height"] <= h + 1
        assert abs(offset) <= 2
        clocks = page.locator(".online-player-clocks > div")
        expect(clocks.filter(has_not_text="You")).to_contain_text("Knight River")
        mine = clocks.filter(has_text="You")
        expect(mine).to_contain_text("Black" if black else "White")
        if w >= 1100:
            assert mine.bounding_box()["y"] > clocks.filter(has_not_text="You").bounding_box()["y"]
        if w in (1920, 390):
            page.get_by_role("button", name="Show game result").click()
            page.get_by_role("button", name="Review this game").click()
            expect(page.get_by_label("Paste PGN")).to_have_value(data["pgn"])
            page.get_by_label("Depth").select_option("12", timeout=5000)
            expect(page.get_by_role("progressbar")).to_have_count(0)
            expect(page.get_by_role("button", name="Start analysis")).to_be_in_viewport()
            page.get_by_role("button", name="Start analysis").click()
            expect(page.get_by_role("region", name="Game review board")).to_be_visible(timeout=25000)
            review = page.get_by_role("region", name="Game review board")
            assert review.locator('[data-square="a1"]').bounding_box()["y"] < review.locator('[data-square="a8"]').bounding_box()["y"]
        page.close()
    browser.close()
