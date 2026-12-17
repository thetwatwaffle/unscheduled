"""
Browser check for PROJECT: UNSCHEDULED: play, then change map / die and Retry / pause and Restart,
five times over, and prove after every change that the game is still fully alive without a page reload:
the player's shots fly, hit, hurt and kill; enemies fire; nothing is logged as an error; and no
listeners pile up. Then the boss stage and "Character select".

Run (dev server on :8080, Python Playwright):
    PU_URL="http://localhost:8080/games/project-unscheduled?dev=1&enemy=field_agent" python3 e2e/project-unscheduled/cycles.py
The page is members-only, so the browser context must be signed in (see PU_STORAGE_STATE), and the URL
must carry ?dev=1 (the game then exposes window.__game and the N "next stage" hotkey).
"""
import asyncio, json, os, sys
from pathlib import Path
from playwright.async_api import async_playwright

URL = os.environ.get("PU_URL", "http://localhost:8080/games/project-unscheduled?dev=1&enemy=field_agent")
STATE = os.environ.get("PU_STORAGE_STATE")
OUT = Path(os.environ.get("PU_OUT", Path(__file__).parent / "screenshots")); OUT.mkdir(parents=True, exist_ok=True)
W, H = 1280, 800

HELPERS = """
window.__marker = Math.random();
window.T = {
  g: () => window.__game,
  s: () => window.__game.scene.getScene('Game'),
  ui: () => window.__game.scene.getScene('UI'),
  curtain: () => window.__game.scene.getScene('Transition'),
  playing: () => { const s = T.s(); return s.scene.isActive() && s.built === true && s.arriving === false && s.leaving === false; },
  build: () => T.s().buildId,
  count: (em) => em.eventNames().reduce((n, e) => n + em.listenerCount(e), 0),
  listeners: () => { const g = T.g(), s = T.s(); return { game: T.count(g.events), scale: T.count(g.scale), sceneUpdate: s.events.listenerCount('update'), scene: T.count(s.events), ui: T.count(T.ui().events), registry: T.count(g.registry.events) }; },
  state: () => { const s = T.s(); return { stage: s.registry.get('map').stage, card: T.curtain().card.text, clock: Math.round(s.clock.now), timers: s.clock.pending, hp: s.run.hp, coins: s.run.coins, kills: s.run.tally.kills, dead: s.run.dead, uiPress: s.registry.get('uiPress'), worldPaused: s.physics.world.isPaused, tweenScale: s.tweens.timeScale, objects: s.children.length }; },
  godmode: (on) => { T.s().run.invulnerableUntil = on ? Infinity : 0; },
  watch: () => { const s = T.s(); T.fired = 0; T.playerShots = 0; T.hurtPlayer = 0;
    const shots = s.enemySystem.shots, f = shots.fire.bind(shots); shots.fire = (...a) => { T.fired++; return f(...a); };
    // Every weapon counts, beams included: the rig reports each shot it lets off.
    const rig = s.rig, ru = rig.update.bind(rig); rig.update = (...a) => { const r = ru(...a); if (r.fired) T.playerShots++; return r; }; },
  enterCombat: () => { const s = T.s(); const r = s.dungeon.rooms.find(r => r.type === 'combat' && s.director.tracker.phase(r.id) === 'unvisited'); if (!r) return false; const x = r.cx * 64, y = (r.cy + 0.5) * 64; s.player.setPosition(x, y); s.player.body.reset(x, y); return true; },
  enemies: () => { const s = T.s(), now = s.clock.now; return s.enemySystem.alive().map(e => ({ hp: e.hp, max: e.def.hp, canAct: e.canAct(now), spawnIn: Math.round(e.spawnUntil - now) })); },
  anyHurt: () => T.s().enemySystem.alive().some(e => e.hp < e.def.hp),
  enemyBulletsLive: () => T.s().enemySystem.shots.group.countActive(true),
  boss: () => { const b = T.s().bossFight; return b ? { phase: b.phase, hp: b.boss.health.hp, max: b.boss.def.hp } : null; },
  enterArena: () => { const s = T.s(), r = s.dungeon.exit; const x = r.cx * 64, y = (r.y + r.h - 3) * 64; s.player.setPosition(x, y); s.player.body.reset(x, y); },
};
"""

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        opts = {"viewport": {"width": W, "height": H}}
        if STATE: opts["storage_state"] = STATE
        ctx = await browser.new_context(**opts)
        page = await ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
        # Optional art that is not there yet answers 404 while the game boots; that is expected and has placeholders.
        page.on("console", lambda m: m.type == "error" and "404" not in m.text and errors.append(f"console: {m.text}"))

        async def ev(js): return await page.evaluate(js)
        async def until(js, what, timeout=30000):
            try: await page.wait_for_function(js, timeout=timeout)
            except Exception:
                print(f"FAILED waiting for: {what}\n  state: {await ev('T.state()')}\n  enemies: {(await ev('T.enemies()'))[:4]}\n  errors: {errors}")
                await page.screenshot(path=str(OUT / "failure.png")); raise

        async def pause_button(i):
            """Screen y of the pause menu's i-th button (0 = Resume): 70 px apart, the first 88 px below the panel's top edge."""
            return await ev(f"(() => {{ const box = T.ui().overlayBox.list[1]; return box.y + (-590 / 2 + 88 + 70 * {i}) * box.scaleY; }})()")

        def check(ok, what):
            if not ok: raise AssertionError(what)

        await page.goto(URL, wait_until="domcontentloaded")
        await page.wait_for_function("() => !!window.__game && window.__game.scene.isActive('Menu')", timeout=60000)
        await ev(HELPERS)
        marker = await ev("window.__marker")
        await page.keyboard.press("Enter")                       # Menu -> character select
        await until("() => T.g().scene.isActive('CharacterSelect')", "character select opens")
        await ev("() => T.g().scene.getScene('CharacterSelect').confirm()")
        await until("() => T.playing()", "first map is playable")
        base = await ev("T.listeners()")
        print("renderer:", await ev("T.g().renderer.type"), "(2 = WebGL)   baseline listeners:", base)
        check((await ev("T.state()"))["card"] == "1-1 · CITY", "first stage card")

        async def fight(tag):
            """Enter a combat room; prove shots fire, hit, hurt and kill, and that enemies fire."""
            st = await ev("T.state()")
            check(st["clock"] < 4000, f"{tag}: the map starts on a fresh clock, got {st['clock']} ms")
            check(st["uiPress"] is not True and not st["worldPaused"] and st["tweenScale"] == 1, f"{tag}: stale shared state {st}")
            await ev("() => { T.godmode(true); T.watch(); }")
            check(await ev("T.enterCombat()"), f"{tag}: no unvisited combat room")
            await until("() => T.s().enemySystem.alive().length > 0", f"{tag}: a wave arrives")
            await until("() => T.s().enemySystem.alive().some(e => e.canAct(T.s().clock.now))", f"{tag}: enemies finish arriving and can act", 5000)
            kills = st["kills"]
            await page.mouse.move(W / 2, H / 2 - 120)
            await page.mouse.down()
            await until("() => T.playerShots > 0", f"{tag}: the player's weapon fires", 5000)
            await until(f"() => T.anyHurt() || T.s().run.tally.kills > {kills}", f"{tag}: a bullet hurts an enemy")
            await until(f"() => T.s().run.tally.kills > {kills}", f"{tag}: an enemy is killed")
            await until("() => T.fired > 0", f"{tag}: an enemy fires")
            await page.mouse.up()
            print(f"  {tag}: player shots {await ev('T.playerShots')}, enemy shots {await ev('T.fired')}, kills {(await ev('T.state()'))['kills'] - kills}")

        async def arrived(tag, build, card, stage):
            await until(f"() => T.build() > {build} && T.playing()", f"{tag}: the next map is playable")
            st, now = await ev("T.state()"), await ev("T.listeners()")
            check(await ev("window.__marker") == marker, f"{tag}: the page reloaded")
            check(st["card"] == card and st["stage"] == stage, f"{tag}: expected {card} / {stage}, got {st['card']} / {st['stage']}")
            # One-off listeners from the first boot may be used up; none may ever be added.
            check(all(now[k] <= base[k] for k in base), f"{tag}: listeners grew {base} -> {now}")
            check(not errors, f"{tag}: console errors {errors}")
            print(f"  {tag}: arrived at {st['card']}; listeners {now['game']}/{now['scene']}/{now['sceneUpdate']} (no growth); clock {st['clock']} ms; no errors")
            return st

        plan = ["next map", "die + Retry", "pause + Restart run", "next map", "die + Retry"]
        for i, how in enumerate(plan, 1):
            tag = f"cycle {i} ({how})"
            print(tag)
            await fight(tag)
            before, build = await ev("T.state()"), await ev("T.build()")
            if how == "next map":
                await page.keyboard.press("n", delay=120)        # the dev skip, through the same transition helper as the portal
                st = await arrived(tag, build, "1-2 · SWAMP", "1-2")
                check(st["coins"] == before["coins"] and st["kills"] == before["kills"] and st["hp"] == before["hp"], f"{tag}: the run did not carry over: {before} -> {st}")
            elif how == "die + Retry":
                await ev("() => { T.godmode(false); const s = T.s(); for (let n = 0; n < 40 && !s.run.dead; n++) { s.run.invulnerableUntil = 0; s.damagePlayer(99); } }")
                await until("() => T.s().run.dead && T.ui().overlay && T.ui().overlay.kind === 'summary'", f"{tag}: the game-over summary shows")
                await page.screenshot(path=str(OUT / f"cycle{i}_gameover.png"))
                await page.keyboard.press("r", delay=80)         # Retry
                st = await arrived(tag, build, "1-1 · CITY", "1-1")
                check(st["kills"] == 0 and not st["dead"], f"{tag}: Retry did not start a fresh run: {st}")
            else:
                await page.keyboard.press("Escape", delay=80)
                await until("() => T.ui().overlay && T.ui().overlay.kind === 'pause'", f"{tag}: the pause menu opens")
                clock = (await ev("T.state()"))["clock"]
                await page.wait_for_timeout(600)
                check((await ev("T.state()"))["clock"] == clock, f"{tag}: the clock ran while paused")
                await page.screenshot(path=str(OUT / f"cycle{i}_pause.png"))
                await page.mouse.click(W / 2, await pause_button(1))   # "Restart run", the second button
                st = await arrived(tag, build, "1-1 · CITY", "1-1")
                check(st["kills"] == 0, f"{tag}: Restart run did not start a fresh run: {st}")

        print("boss stage")
        await fight("after the last cycle")
        for card, stage in [("1-2 · SWAMP", "1-2"), ("1-3 · OFFICE", "1-3"), ("1-BOSS · DR. SCHEDULE", "1-BOSS")]:
            build = await ev("T.build()")
            await page.keyboard.press("n", delay=120)
            await arrived(f"to {stage}", build, card, stage)
        await ev("() => { T.godmode(true); T.watch(); T.enterArena(); }")
        await until("() => T.boss().phase === 'fight'", "the boss intro ends and the fight starts")
        await page.mouse.move(W / 2, H / 2 - 120); await page.mouse.down()
        await until("() => T.boss().hp < T.boss().max", "the boss takes damage")
        await until("() => T.fired > 0", "the boss fires")
        await page.mouse.up()
        print("  boss:", await ev("T.boss()"), "boss shots:", await ev("T.fired"))
        build = await ev("T.build()")
        await page.keyboard.press("n", delay=120)                # boss -> first map, the run carried
        await arrived("boss to map", build, "1-1 · CITY", "1-1")
        await fight("after the boss stage")

        print("character select")
        await page.keyboard.press("Escape", delay=80)
        await until("() => T.ui().overlay && T.ui().overlay.kind === 'pause'", "the pause menu opens")
        await page.mouse.click(W / 2, await pause_button(2))   # "Character select", the third button
        await until("() => T.g().scene.isActive('CharacterSelect') && !T.g().scene.isActive('Game') && !T.g().scene.isActive('UI') && !T.curtain().busy", "character select opens")
        check(await ev("window.__marker") == marker, "character select reloaded the page")
        await ev("() => T.g().scene.getScene('CharacterSelect').confirm()")
        await until("() => T.playing()", "a new run starts from character select")
        after = await ev("T.listeners()")
        check(all(after[k] <= base[k] for k in base), f"listeners grew after character select {base} -> {after}")
        await fight("after character select")
        check(not errors, f"console errors {errors}")
        print("ALL CHECKS PASSED")
        await browser.close()

asyncio.run(main())
