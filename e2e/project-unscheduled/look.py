import asyncio, json, sys
from playwright.async_api import async_playwright
BASE = "http://localhost:8080/tmp-pu-harness?dev=1"
OUT = "/tmp/browser/look"
g = "window.__game"
READY = f"() => {{ const s = {g}.scene.getScene('Game'); return s.scene.isActive() && s.built && !s.arriving; }}"
async def start(page, data):
    await page.evaluate(f"(() => {{ const g = {g}; for (const k of ['Menu','CharacterSelect','UI','Game']) g.scene.stop(k); g.scene.start('Game', {json.dumps(data)}); }})()")
    await page.wait_for_function(READY, timeout=40000)
async def run(p, name, viewport, mobile):
    b = await p.chromium.launch(headless=True, args=["--use-gl=swiftshader", "--enable-unsafe-swiftshader"])
    ctx = await b.new_context(viewport=viewport, is_mobile=mobile, has_touch=mobile, device_scale_factor=1)
    page = await ctx.new_page()
    errors = []; bad = []
    page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    page.on("console", lambda m: m.type == "error" and errors.append(f"error: {m.text}"))
    page.on("response", lambda r: r.status >= 400 and bad.append(f"{r.status} {r.url}"))
    for theme in ["city", "swamp", "office"]:
        await page.goto(f"{BASE}&theme={theme}", wait_until="domcontentloaded")
        await page.wait_for_function("() => !!window.__game && window.__game.scene.isActive('Menu')", timeout=90000)
        if theme == "city" and not mobile:
            await page.screenshot(path=f"{OUT}/{name}_menu.png")
        await start(page, {"characterId": {"city": "twat_waffler", "swamp": "kryptic", "office": "provolone"}[theme]})
        info = await page.evaluate(f"""(() => {{ const s = {g}.scene.getScene('Game'); s.run.invulnerableUntil = Infinity;
          const r = s.dungeon.rooms.find(r => r.type === 'combat'); const x = r.cx*64, y = (r.cy+0.5)*64; s.player.setPosition(x, y); s.player.body.reset(x, y);
          const props = s.props.props; return {{ atlas: s.theme.image, anim: props.filter(p => p.image.anims && p.image.anims.isPlaying).map(p => p.spawn.name), breakable: props.filter(p => p.def.breakAnim).length, total: props.length, fps: Math.round({g}.loop.actualFps), motes: s.look.motes.length }}; }})()""")
        await page.wait_for_function(f"() => {g}.scene.getScene('Game').enemySystem.alive().length > 0", timeout=20000)
        await page.wait_for_timeout(1800)
        fps = await page.evaluate(f"Math.round({g}.loop.actualFps)")
        print(name, theme, {**info, "anim": sorted(set(info["anim"])), "fps": fps})
        await page.screenshot(path=f"{OUT}/{name}_{theme}.png")
        if theme == "office" and not mobile:
            # break a desk / crate nearest the player to see the break frames
            res = await page.evaluate(f"""(() => {{ const s = {g}.scene.getScene('Game'); const p = s.props.props.find(p => p.def.breakAnim); if (!p) return null;
              s.props.damage(p, 2); const mid = p.image.frame.name; s.props.damage(p, 5); return {{ mid, end: p.image.frame.name, still: p.image.active }}; }})()""")
            print("break frames:", res)
            await page.keyboard.press("Escape")
            await page.wait_for_function(f"() => {g}.scene.isPaused('Game')", timeout=5000)
            await page.screenshot(path=f"{OUT}/{name}_pause.png")
            await page.keyboard.press("Escape")
    await start(page, {"characterId": "syrup", "boss": True})
    await page.evaluate(f"(() => {{ const s = {g}.scene.getScene('Game'); s.run.invulnerableUntil = Infinity; const r = s.dungeon.exit; const x = r.cx*64, y = (r.y + r.h - 3)*64; s.player.setPosition(x, y); s.player.body.reset(x, y); }})()")
    await page.wait_for_function(f"() => {g}.registry.get('boss') != null", timeout=30000)
    await page.wait_for_timeout(3500)
    await page.screenshot(path=f"{OUT}/{name}_boss.png")
    if not mobile:
        await page.evaluate(f"{g}.events.emit('run-ended-test')")
    print(name, "ERRORS", json.dumps(sorted(set(errors))[:10], indent=1), "BAD", sorted(set(bad))[:10])
    await b.close()
    return len(set(errors)) + len(set(bad))
async def main():
    async with async_playwright() as p:
        n = await run(p, "desktop", {"width": 1280, "height": 800}, False)
        n += await run(p, "phone", {"width": 844, "height": 390}, True)
        sys.exit(1 if n else 0)
asyncio.run(main())
