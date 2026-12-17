import asyncio, json, os, sys
from playwright.async_api import async_playwright
BASE = os.environ.get("PU_URL", "http://localhost:8080/games/project-unscheduled?dev=1&enemy=field_agent")  # members-only: needs a signed-in context
OUT = os.environ.get("PU_OUT", "/tmp/browser/roster")
H = """
window.T = {
  g: () => window.__game, s: () => window.__game.scene.getScene('Game'),
  playing: () => { const s = T.s(); return s.scene.isActive() && s.built === true && s.arriving === false && s.leaving === false; },
  enterCombat: () => { const s = T.s(); const r = s.dungeon.rooms.find(r => r.type === 'combat' && s.director.tracker.phase(r.id) === 'unvisited'); if (!r) return false; const x = r.cx * 64, y = (r.cy + 0.5) * 64; s.player.setPosition(x, y); s.player.body.reset(x, y); return true; },
  watch: () => { const s = T.s(); T.shots = 0; T.cues = []; T.statuses = {}; T.strikes = 0; T.labels = [];
    const rig = s.rig, f = rig.onShot; rig.onShot = (w, c) => { T.shots++; if (c) T.cues.push(c); return f(w, c); };
    const d = s.damage, a = d.applyStatus.bind(d); d.applyStatus = (t, st, ms) => { const id = typeof st === 'string' ? st : st.id; T.statuses[id] = (T.statuses[id] || 0) + 1; return a(t, st, ms); };
    const k = d.strike.bind(d); d.strike = (...x) => { T.strikes++; return k(...x); };
    const ft = d.floatText.bind(d); d.floatText = (x, y, t, c, z) => { if (isNaN(Number(t))) T.labels.push(t); return ft(x, y, t, c, z); };
    const b = d.bolt.bind(d); T.bolts = 0; d.bolt = (...x) => { T.bolts++; return b(...x); };
  },
  hurt: () => T.s().enemySystem.alive().some(e => e.hp < e.def.hp) || T.s().run.tally.kills > 0,
  orbits: () => T.s().projectiles.orbits.length,
};
"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(headless=True, args=["--use-gl=swiftshader", "--enable-unsafe-swiftshader"])
        ctx = await b.new_context(viewport={"width": 1280, "height": 800})
        page = await ctx.new_page()
        errors = []; bad = []
        page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
        page.on("console", lambda m: m.type == "error" and errors.append(f"console: {m.text}"))
        page.on("response", lambda r: r.status >= 400 and bad.append(f"{r.status} {r.url}"))
        await page.goto(BASE, wait_until="domcontentloaded")
        await page.wait_for_function("() => !!window.__game && window.__game.scene.isActive('Menu')", timeout=90000)
        await page.evaluate(H)
        await page.evaluate("T.g().scene.getScene('Menu').scene.start('CharacterSelect')")
        await page.wait_for_function("() => T.g().scene.isActive('CharacterSelect')")
        await page.wait_for_timeout(600)
        await page.screenshot(path=f"{OUT}/select_desktop.png")
        chars = await page.evaluate("T.g().scene.getScene('CharacterSelect').frames.size")
        ids = await page.evaluate("""() => { const m = T.s().constructor; return null; }""")
        roster = json.loads(open(os.environ.get('PU_ROSTER', '/tmp/browser/roster/roster.json')).read())
        report = {}
        for c in roster:
            cid = c["id"]
            await page.evaluate(f"(() => {{ const g = T.g(); for (const k of ['Game','UI','CharacterSelect','Menu']) if (g.scene.isActive(k) || g.scene.isPaused(k)) g.scene.stop(k); g.scene.start('Game', {{ characterId: '{cid}' }}); }})()")
            await page.wait_for_function("() => T.playing()", timeout=30000)
            slot = await page.evaluate("T.s().rig.slots[0]")
            energy = await page.evaluate("T.s().run.stats.maxEnergy")
            await page.evaluate("T.s().run.invulnerableUntil = Infinity; T.watch(); T.enterCombat()")
            await page.wait_for_function("() => T.s().enemySystem.alive().some(e => e.canAct(T.s().clock.now))", timeout=20000)
            await page.mouse.move(640, 300); await page.mouse.down()
            fired = True; hurt = True
            try: await page.wait_for_function("() => T.shots > 0", timeout=8000)
            except Exception: fired = False
            try: await page.wait_for_function("() => T.hurt()", timeout=15000)
            except Exception: hurt = False
            passive = None
            if c["passive"]:
                await page.keyboard.press("t")
                try:
                    if c["passive"] == "summon": await page.wait_for_function("() => T.strikes > 0", timeout=12000)
                    elif c["passive"] == "aura": await page.wait_for_function("() => (T.statuses.poisoned || 0) > 0", timeout=8000)
                    else: await page.wait_for_function("() => T.s().playerHidden === true", timeout=8000)
                    passive = True
                except Exception: passive = False
                await page.wait_for_timeout(500)
                await page.screenshot(path=f"{OUT}/passive_{cid}.png")
            # weapon-specific hooks
            extra = None
            try:
                if cid == "twat_waffler": await page.wait_for_function("() => T.bolts > 0", timeout=15000); extra = "chain"
                elif cid == "syrup": await page.wait_for_function("() => T.statuses.sticky > 0", timeout=10000); extra = "sticky"
                elif cid == "trs_scientist": await page.wait_for_function("() => T.statuses.confused > 0", timeout=10000); extra = "confused"
                elif cid == "ghillie": await page.wait_for_function("() => T.labels.includes('HEADSHOT')", timeout=20000); extra = "headshot"
                elif cid == "rasta_ninja": await page.wait_for_function("() => T.shots >= 10 && (T.orbits() > 0 || T.orbitSeen)", timeout=20000); extra = "orbit"
                elif cid == "provolone": await page.wait_for_function("() => T.statuses.cheesed > 0 && T.statuses.greased > 0", timeout=10000); extra = "cheesed+greased"
            except Exception: extra = "HOOK FAILED"
            await page.mouse.up()
            st = await page.evaluate("({shots: T.shots, statuses: T.statuses, strikes: T.strikes, labels: [...new Set(T.labels)], cues: [...new Set(T.cues)], kills: T.s().run.tally.kills, energy: T.s().run.energy})")
            report[cid] = dict(weapon=slot, expected=c["weapon"], weaponOK=(slot == c["weapon"] and fired and hurt), passive=passive, hook=extra, maxEnergy=energy, **st)
            print(cid, report[cid], flush=True)
            await page.screenshot(path=f"{OUT}/play_{cid}.png")
        print("ERRORS", errors[:10]); print("BAD", sorted(set(bad))[:20])
        json.dump(report, open(f"{OUT}/report.json", "w"), indent=1)
        await b.close()
asyncio.run(main())
