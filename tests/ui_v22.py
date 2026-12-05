"""Run with Python Playwright and Chromium. Uses the packaged page offline."""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

def launch(play):
    binary = os.environ.get("CHESS_BROWSER", "/usr/bin/chromium")
    args = json.loads(os.environ.get("CHESS_BROWSER_ARGS", "[]"))
    return play.chromium.launch(executable_path=binary, args=args + ["--no-sandbox", "--allow-file-access-from-files"])

def main():
    assets = Path(__file__).resolve().parents[1] / "assets"
    with sync_playwright() as play:
        browser = launch(play)
        page = browser.new_page(has_touch=True, is_mobile=True, viewport={"width":390, "height":844})
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto((assets/"index.html").as_uri())
        assert page.title() == "Chess Vision Mobile V2.2"
        for width, height in [(390,844),(320,568),(528,512),(844,390)]:
            page.set_viewport_size({"width":width,"height":height})
            page.wait_for_timeout(90)
            assert page.locator(".sq").count() == 64
            x,y,w,h = page.locator("#board").evaluate("(b)=>{const r=b.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}")
            assert abs(w-h)<1 and abs(x+w/2-width/2)<2
            assert w>=min(width-36,height-111,540),(width,height,w)
            assert page.locator(".quick").bounding_box()["y"] > y+h
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
            print("Layout",width,height,"square board",round(w))
        page.set_viewport_size({"width":390,"height":844})
        def tap(square):
            page.locator('[data-square="'+square+'"]').click()
        def playmove(text):
            page.wait_for_function("!moveAnimation && !busy")
            tap(text[:2]); tap(text[2:4])
            page.wait_for_function("!moveAnimation")
        def mode(choice):
            page.locator("#menuBtn").click()
            page.locator("#modeChoice").select_option(choice)
        def load(fen):
            page.locator("#menuBtn").click()
            page.get_by_role("button",name="Impor / ekspor FEN",exact=True).click()
            page.locator("#fenField").fill(fen)
            page.get_by_role("button",name="Muat FEN").click()
        note=page.evaluate("""() => {
            const s=parseFen('2k5/6p1/5P1r/8/8/8/8/K6R w - - 0 1');
            const m=legal(s).find(m=>uc(m)==='h1h6');
            return exchangeConsequence(s,m,['h1h6','g7h6']);
        }""")
        assert "gxh6" in note and "f6 menjadi pion bebas" in note,note
        assert page.locator("#botClock").inner_text()=="BOT 00:30"
        assert set(page.locator("#openingMoves strong").all_text_contents())=={"e4","d4","c4","Nf3"}
        opened=[]
        for i in range(12):
            page.get_by_role("button",name="Partai baru",exact=True).first.click()
            page.get_by_role("button",name="Hitam",exact=False).click()
            page.get_by_role("button",name="Mulai partai").click()
            page.wait_for_function("moveList.length===1 && !moveAnimation && !busy")
            opened.append(page.evaluate("moveList[0].uci"))
            if i in (1,4):
                page.reload()
                page.wait_for_function("moveList.length===1 && !busy")
        for start in (0,4,8):
            assert len(set(opened[start:start+4]))==4,opened
        assert all(a!=b for a,b in zip(opened,opened[1:])),opened
        print("Twelve bot openings",opened)
        page.get_by_role("button",name="Partai baru",exact=True).first.click()
        page.get_by_role("button",name="Putih",exact=False).click()
        page.get_by_role("button",name="Mulai partai").click()
        page.locator("#openingMoves button").filter(has_text="Pion raja").click()
        page.wait_for_function("moveList.length===2 && !moveAnimation && !busy")
        assert page.locator("#cardTitle").text_content()=="Langkah Kestrel"
        assert "Kedalaman" in page.locator("#engineInfo").inner_text()
        assert page.evaluate("botClockLeft < 30000")
        print("Black's reply was searched with the match clock running.")
        page.locator("#undoBtn").click()
        assert page.evaluate("toFen(game)===BASE_FEN")
        before=page.locator(".sq").first.get_attribute("data-square")
        page.locator("#flipBtn").click()
        assert before!=page.locator(".sq").first.get_attribute("data-square")
        page.locator("#flipBtn").click()
        page.get_by_role("button",name="Partai baru",exact=True).first.click()
        page.get_by_role("button",name="Dua pemain",exact=False).click()
        page.get_by_role("button",name="Mulai partai").click()
        for move in ["g1f3","g8f6","f3g1","f6g8"]*2: playmove(move)
        assert "pengulangan tiga kali" in page.locator("#turn").inner_text()
        assert page.locator("#analyzeBtn").is_disabled()
        page.reload()
        assert "pengulangan tiga kali" in page.locator("#turn").inner_text()
        tap("e2"); tap("e4")
        assert page.evaluate("moveList.length") == 8
        page.locator("#undoBtn").click()
        assert page.locator("#analyzeBtn").is_enabled()
        mode("analyze")
        page.locator("#menuBtn").click()
        page.locator("#thinkTime").select_option("3000")
        page.get_by_label("Tutup menu").click()
        load("5r1k/6pp/7N/3Q4/8/8/5PPP/6K1 w - - 0 1")
        page.locator("#analyzeBtn").click()
        page.wait_for_function("!busy && suggestions.length>0",timeout=16000)
        assert " ".join(page.locator(".variation").first.inner_text().split())=="1. Qg8+ Rxg8 2. Nf7#"
        assert page.locator(".analysis-rating").first.inner_text().startswith("Mat 2")
        print("Analyze",page.locator(".variation").first.inner_text())
        page.get_by_text("Mainkan langkah",exact=True).first.click()
        page.wait_for_function("!moveAnimation")
        assert page.evaluate("game.t===-1 && !busy")
        page.locator("#undoBtn").click()
        assert page.evaluate("game.t===1")
        load("3rk3/8/8/3p4/8/8/3Q4/6K1 w - - 0 1")
        page.locator("#analyzeBtn").click()
        page.wait_for_function("!busy && suggestions.length>0",timeout=16000)
        assert page.evaluate("suggestions[0].uci!=='d2d5' && suggestions[0].line.length>=2")
        assert page.evaluate("uc(chooseEmergencyMove(game))!=='d2d5'")
        print("Engine and emergency mode both reject Qxd5")
        load("6k1/8/8/8/8/8/P7/R5K1 w - - 100 80")
        assert "50 langkah" in page.locator("#turn").inner_text()
        page.get_by_role("button",name="Edit papan",exact=True).first.click()
        assert page.locator("#editorTools").is_visible()
        page.get_by_role("button",name="Impor gambar").click()
        assert page.locator("#importFile").count()==1
        page.evaluate("closeDialog();cancelEditor()")
        load("6k1/5ppp/8/8/8/4Q3/5PPP/6K1 w - - 99 80")
        playmove("e3e8")
        assert "Putih menang · skakmat" == page.locator("#turn").inner_text()
        assert not errors,errors
        browser.close()
        print("UI, analysis, persistence, clock and draw adjudication passed.")

if __name__ == "__main__":
    main()
