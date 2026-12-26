"""Optional real-Chrome smoke test. Start dist server and Chrome CDP first.

python3 tests/browser_check.py http://127.0.0.1:3002
Requires websockets (test tooling only), Chrome debugging on localhost:9222.
"""
import asyncio
import base64
import json
from pathlib import Path
import sys
import urllib.request

import websockets

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:3002'
CDP = sys.argv[2] if len(sys.argv) > 2 else 'http://127.0.0.1:9222'


async def run():
    tabs = json.load(urllib.request.urlopen(CDP + '/json'))
    tab = next(t for t in tabs if t['type'] == 'page')
    async with websockets.connect(tab['webSocketDebuggerUrl'], max_size=16_000_000) as ws:
        seq = 0
        errors = []

        async def call(method, params=None):
            nonlocal seq
            seq += 1
            await ws.send(json.dumps(dict(id=seq, method=method, params=params or {})))
            while True:
                response = json.loads(await ws.recv())
                if response.get('method') == 'Runtime.exceptionThrown':
                    errors.append(response['params'])
                if response.get('id') == seq:
                    if 'error' in response:
                        raise RuntimeError(response['error'])
                    return response.get('result', {})

        async def js(expression):
            result = await call('Runtime.evaluate', dict(expression=expression, returnByValue=True, awaitPromise=True))
            if 'exceptionDetails' in result:
                raise AssertionError(result['exceptionDetails'])
            return result['result'].get('value')

        async def wait(expression):
            for _ in range(120):
                if await js(expression):
                    return
                await asyncio.sleep(.05)
            raise AssertionError(f'Timed out: {expression}')

        async def go(stop=None):
            suffix = f'/stops/stop-met-{stop}' if stop else ''
            await js(f'location.hash = "#/guides/metropolitan-museum-of-art-new-york{suffix}"')
            await wait(f'document.querySelector("#complete") && document.title.startsWith("{next(s["order"] for s in data["stops"] if str(s["objects"][0]["objectId"]) == str(stop))}.")' if stop else '!!document.querySelector("main .course") && !document.querySelector("#complete")')

        await call('Runtime.enable')
        await call('Emulation.setDeviceMetricsOverride', dict(width=390, height=844, deviceScaleFactor=1, mobile=True))
        await call('Page.navigate', dict(url=BASE))
        await wait('document.querySelectorAll(".guide-card").length === 1')
        await js('localStorage.clear()')
        data = json.load(open(Path(__file__).resolve().parents[1] / 'data/guide.json'))
        await go()
        assert await js('document.querySelector("input[name=mode]:checked").value') == 'compactSchedule'
        await go(697970)
        assert await js('!!(document.querySelector(".stop-layout .gallery-host") && document.querySelector(".stop-layout .reading"))')
        assert await js('document.querySelector(".scripture blockquote").textContent.includes("파라오 호브라를 그의 적들과")')
        assert await js('document.querySelector(".scripture>a").href.startsWith("https://wol.jw.org/ko/wol/b/r8/lp-ko/nwtsty/")')
        assert await js('document.querySelector(".scripture>a").target') == '_blank'
        await js('document.querySelector("#complete").click()')
        assert await js('document.querySelector(".course-progress").textContent') == '16곳 중 1곳 완료'
        await call('Page.reload')
        await wait('document.querySelector("#complete")?.getAttribute("aria-pressed") === "true"')
        await js('document.querySelector(".navigation .next").click()')
        await wait('document.title.startsWith("2.")')
        await js('document.querySelector(".navigation .prev").click()')
        await wait('document.title.startsWith("1.")')
        await go(544258)  # Full course only: completion must not change compact numerator.
        await js('document.querySelector("#complete").click()')
        assert await js('document.querySelector(".course-progress").textContent') == '16곳 중 1곳 완료'
        await js('[...document.querySelectorAll(".tools button")].at(-1).click(); document.querySelector("#settings-panel input[value=schedule]").click()')
        assert await js('document.querySelector(".course-progress").textContent') == '19곳 중 2곳 완료'
        await js('document.querySelector("#settings-panel input[value=xlarge]").click(); document.querySelector("#settings-panel input[value=dark]").click(); document.querySelector("#settings-panel input[value=free]").click(); document.querySelector("#settings-panel .dialog-head button").click()')
        assert await js('document.documentElement.dataset.text + document.documentElement.dataset.theme') == 'xlargedark'
        await wait('document.querySelectorAll("dialog").length === 0')
        await go()
        # Free mode never shows a time: no minutes, clock times or lunch slot.
        assert not await js('/\\d+분|\\d+:\\d\\d/.test([".status", ".next-up", ".parts"].map(q => document.querySelector(q)?.textContent).join(" "))')
        assert await js('document.querySelector(".status").textContent.includes("시간에 상관없이")')
        await js('location.hash = "#/guides/metropolitan-museum-of-art-new-york/stops/stop-met-544258"')
        await wait('document.title.startsWith("4.")')
        await js('document.querySelector(".brand").click()')
        await wait('document.title.startsWith("1부")')
        assert not await js('/\\d+분|\\d+:\\d\\d/.test(document.querySelector("main").textContent)')
        # Returning from a stop lands on its row, not on the top of the list.
        assert await js('(() => { const r = document.querySelector("[data-stop=stop-met-544258]").getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight })()')
        await js('document.querySelector(".tools button").click(); const input=document.querySelector("input[type=search]"); input.value="예레미야"; input.dispatchEvent(new Event("input"))')
        assert await js('document.querySelectorAll("#search-panel .stops li").length > 0')
        await js('document.querySelector("#search-panel .stops a").click()')
        await wait('document.title.startsWith("1.")')
        await go(437879)
        assert await js('document.body.textContent.includes("비교 감상용 — Met 소장품 아님")')
        before = await js('document.querySelector(".art-title").textContent')
        await js('document.querySelector(".gallery-controls>button:last-child").click()')
        after = await js('document.querySelector(".art-title").textContent')
        assert before != after
        assert await js('document.querySelectorAll(".reading section").length >= 4')
        assert await js('document.querySelector(".gallery-host .art-title").textContent.endsWith(document.querySelector(".deep summary").textContent.split(" — ").slice(1).join(" — "))')
        await js('document.querySelector(".gallery-host").scrollIntoView({block:"start"})')
        screenshot = await call('Page.captureScreenshot', dict(format='png', captureBeyondViewport=False))
        Path('/tmp/museum-buddy-mobile.png').write_bytes(base64.b64decode(screenshot['data']))
        await go(10400)
        await js("document.querySelectorAll(\"details\").forEach(d=>d.open=true)")
        await wait("[...document.querySelectorAll(\"a\")].some(a=>a.href.includes(\"creativecommons.org/licenses/by-sa/4.0\"))")
        # Home links straight to each part; every gallery has a pin on the floor map.
        await js('location.hash = "#/"')
        await wait('document.querySelectorAll(".part-card").length === 3')
        for part in data['parts']:
            await js(f'location.hash = "#/guides/metropolitan-museum-of-art-new-york/parts/{part["id"]}"')
            await wait(f'document.querySelector("h1")?.textContent === {json.dumps(part["title"])}')
            total = sum(s['part'] == part['id'] for s in data['stops'])
            await js('document.querySelectorAll("main details").forEach(d => d.open = true)')
            assert await js('document.querySelectorAll("main [data-stop]").length') == total
        plan = json.load(open(Path(__file__).resolve().parents[1] / 'data/map.json'))
        # A gallery sign in a list opens the map at that gallery.
        await js('document.querySelector("main .stops button.sign").click()')
        assert await js('document.querySelector("#map-panel .pin[aria-pressed=true]").dataset.room === document.querySelector("main .stops button.sign").textContent')
        await js('document.querySelector("#map-panel .dialog-head button").click()')
        await wait('!document.querySelector("dialog")')
        pins = set()
        await js('document.querySelectorAll(".tools button")[1].click()')
        for floor in ('1', '1M', '2'):
            await js(f'document.querySelector("#map-panel input[value=\'{floor}\']").click()')
            await wait('document.querySelector(".map-canvas img").complete && document.querySelector(".map-canvas img").naturalWidth > 0')
            pins |= set(json.loads(await js('JSON.stringify([...document.querySelectorAll(".pin")].map(p => p.dataset.room))')))
        assert pins == {g for s in data['stops'] for g in s['galleries']}
        await js('document.querySelector(".pin[data-room=\'614\']").click()')
        assert await js('document.querySelector(".map-info").textContent.includes("페르메이르")')
        await js('document.querySelector(".map-info .stop-row").click()')
        await wait('document.title.startsWith("23.") && !document.querySelector("dialog")')
        restricted = 0
        for stop in data['stops']:
            await go(stop['objects'][0]['objectId'])
            assert not await js('document.documentElement.scrollWidth > innerWidth'), stop['title']
            assert not await js('[...document.querySelectorAll("a,button,select,summary")].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.height < 43.5 }).map(e => e.textContent)'), stop['title']
            for i, obj in enumerate(stop['objects']):
                if i:
                    await js('document.querySelector(".gallery-controls>button:last-child").click()')
                # Every object names its floor, gallery and label number, and opens the map there.
                level = next(f for f in plan['floors'] if obj['gallery'] in f['rooms'])
                shown = json.loads(await js('JSON.stringify([...document.querySelectorAll(".gallery-host .place strong")].map(n => n.textContent))'))
                assert shown == [level['label'], obj['gallery'], obj['accessionNumber']], shown
                # The ChatGPT link follows the artwork on screen and whatever was typed.
                await js('(() => { const i = document.querySelector(".ask input"); i.value = "왜 & 어떻게?"; i.dispatchEvent(new Event("input")) })()')
                asked = await js('new URL(document.querySelector(".ask a").href).searchParams.get("q")')
                assert obj['accessionNumber'] in asked and asked.endswith('질문: 왜 & 어떻게?'), asked
                await js('document.querySelector(".gallery-host .place").click()')
                assert await js('document.querySelector("#map-panel .pin[aria-pressed=true]").dataset.room') == obj['gallery']
                assert await js(f'document.querySelector("#map-panel .address").parentElement && [...document.querySelectorAll("#map-panel .address")].some(n => n.textContent.includes({json.dumps(obj["accessionNumber"])}))')
                await js('document.querySelector("#map-panel .dialog-head button").click()')
                await wait('!document.querySelector("dialog")')
                if not obj['imageLocalPath'] and not obj['imageUrl']:
                    restricted += 1
                    assert await js('document.querySelector(".art-frame").textContent.includes("사진 재사용 제한")')
                else:
                    await wait('document.querySelector(".art-image")?.complete && document.querySelector(".art-image")?.naturalWidth > 0')
                    assert await js('document.querySelector(".art-image").src.includes("/derived/view/")')
        assert restricted == 3
        # A real tap: browsers refuse to copy when a script presses the button.
        await js('window.copied = ""; document.addEventListener("copy", () => { copied = document.activeElement.value }); document.querySelector(".ask button").scrollIntoView({block:"center"})')
        x, y = json.loads(await js('(() => { const r = document.querySelector(".ask button").getBoundingClientRect(); return JSON.stringify([r.x + r.width / 2, r.y + r.height / 2]) })()'))
        for kind in ('mousePressed', 'mouseReleased'):
            await call('Input.dispatchMouseEvent', dict(type=kind, x=x, y=y, button='left', clickCount=1))
        await wait('document.querySelector(".ask [role=status]").textContent.startsWith("복사했어요")')
        assert await js('copied === new URL(document.querySelector(".ask a").href).searchParams.get("q")')
        assert await js('[...document.querySelectorAll("a[target=_blank]")].every(a=>a.rel.includes("noopener") && /^https?:/.test(a.href))')
        await call('Emulation.setDeviceMetricsOverride', dict(width=1280, height=900, deviceScaleFactor=1, mobile=False))
        await go()
        assert not await js('document.documentElement.scrollWidth > innerWidth')
        await go(436819)
        await call('Emulation.setEmulatedMedia', dict(media='print'))
        assert await js('getComputedStyle(document.querySelector(".site-header")).display') == 'none'
        await call('Page.enable')
        pdf = await call('Page.printToPDF', dict(printBackground=True))
        Path('/tmp/museum-buddy-print.pdf').write_bytes(base64.b64decode(pdf['data']))
        await call('Emulation.setEmulatedMedia', dict(media='screen'))
        await go(697970)
        await js('localStorage.setItem("museum-buddy:another-museum:stop-a","1"); window.restartSnapshot=JSON.stringify({...localStorage}); document.querySelector(".tools button:last-child").click(); [...document.querySelectorAll("#settings-panel button")].find(b=>b.textContent==="처음부터 다시 탐험").click()')
        await js('[...document.querySelectorAll("#restart-panel button")].find(b=>b.textContent==="취소").click()')
        assert await js('JSON.stringify({...localStorage})===restartSnapshot')
        await wait('!document.querySelector("#restart-panel")')
        await js('[...document.querySelectorAll("#settings-panel button")].find(b=>b.textContent==="처음부터 다시 탐험").click(); [...document.querySelectorAll("#restart-panel button")].find(b=>b.textContent==="기록 지우고 처음으로").click()')
        await wait('!document.querySelector("dialog") && !!document.querySelector(".next-up")')
        assert await js('document.querySelector(".next-up").textContent.includes("탐험 시작!")')
        assert await js('Object.keys(localStorage).filter(k=>k.startsWith("museum-buddy:metropolitan-museum-of-art-new-york:")).length') == 0
        assert await js('localStorage.getItem("museum-buddy:another-museum:stop-a")') == '1'
        assert await js('localStorage.getItem("museum-buddy:text") !== null && localStorage.getItem("museum-buddy:theme") !== null')
        await call('Page.reload')
        await wait('document.querySelector(".next-up")?.textContent.includes("탐험 시작!")')
        assert await js('document.querySelector("input[name=mode]:checked").value') == 'compactSchedule'
        assert not errors, errors
        print('PASS: restart confirm/cancel, guide-only clearing/reload, child UI, WOL links, mobile 46 stops / 60 artworks, photos, map, completion, navigation, search, desktop, print, safe links, no JS exceptions')


asyncio.run(run())
