"""Draws the roster's outfit sheets and the shop's try-on pictures into OUT (default /tmp/outfits/out).

  bun build scripts/waffle-dash-outfits/render-entry.ts --target=browser --outfile=/tmp/outfits/render.js
  python3 scripts/waffle-dash-outfits/render.py [folder with the Classic Waffle and Crusader outfit sheets]

Upload the results to the private game-assets storage area under waffle-dash/ (sheets) and
waffle-dash/previews/ (try-on pictures). Never put them in the project or on an open address.
"""
import asyncio, base64, os, sys
from playwright.async_api import async_playwright

OUT = os.environ.get("OUT", "/tmp/outfits/out")
SHEET_CHARACTERS = ["classic-waffle", "crusader"]

def save(path, data_url):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(base64.b64decode(data_url.split(",", 1)[1]))

async def main():
    sheets = sys.argv[1] if len(sys.argv) > 1 else None
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        page = await browser.new_page()
        await page.goto("about:blank")
        await page.add_script_tag(path="/tmp/outfits/render.js")
        info = await page.evaluate("({ characters: outfitRender.characters, outfits: outfitRender.outfits })")
        for ch in info["characters"]:
            for outfit in info["outfits"]:
                save(f"{OUT}/{ch}-outfit-{outfit}.png", await page.evaluate("([c, o]) => outfitRender.sheet(c, o)", [ch, outfit]))
            save(f"{OUT}/previews/{ch}.png", await page.evaluate("(c) => outfitRender.preview(c)", ch))
        if sheets:
            for ch in SHEET_CHARACTERS:
                urls = []
                for outfit in info["outfits"]:
                    with open(f"{sheets}/{ch}-outfit-{outfit}.png", "rb") as f:
                        urls.append("data:image/png;base64," + base64.b64encode(f.read()).decode())
                save(f"{OUT}/previews/{ch}.png", await page.evaluate("(u) => outfitRender.previewFromSheets(u)", urls))
        await browser.close()

asyncio.run(main())
