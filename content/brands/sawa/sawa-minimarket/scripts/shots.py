import asyncio, sys
from playwright.async_api import async_playwright
TIMES=[20.0,23.6,26.9]
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--autoplay-policy=no-user-gesture-required'])
        pg=await b.new_page(viewport={'width':1120,'height':2060})
        await pg.goto('file:///home/claude/vid/site/index.html')
        await pg.wait_for_timeout(2500)
        for t in TIMES:
            await pg.evaluate(f'window.__reel.seek({t})')
            await pg.wait_for_timeout(700)
            await pg.evaluate(f'window.__reel.seek({t})')
            await pg.locator('#stage').screenshot(path=f'shot_{t:05.1f}.jpg',type='jpeg',quality=85)
        await b.close()
asyncio.run(main())
