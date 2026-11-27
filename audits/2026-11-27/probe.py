import asyncio, json, re
from pathlib import Path
from playwright.async_api import async_playwright

OUT = Path(__file__).parent
BASE = 'https://a.xhare.cc'

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        for name, path, width, height in [('desktop-home','/',1440,1000),('phone-web-home','/',390,844),('flutter-phone','/mobile/',390,844),('desktop-explore','/explore',1440,1000)]:
            page = await browser.new_page(viewport={'width':width,'height':height},device_scale_factor=1)
            errors=[]; failures=[]
            page.on('pageerror',lambda e: errors.append(str(e)[:500]))
            page.on('response',lambda r: failures.append({'status':r.status,'url':r.url}) if r.status>=400 else None)
            resp=await page.goto(BASE+path,wait_until='domcontentloaded',timeout=45000)
            await page.wait_for_timeout(12000 if 'flutter' in name else 4500)
            await page.screenshot(path=str(OUT/(name+'.png')),full_page=True)
            info={'name':name,'status':resp.status,'url':page.url,'title':await page.title(),'text':(await page.locator('body').inner_text())[:18000],'errors':errors,'failures':failures,'links':await page.locator('a[href]').evaluate_all('(els)=>els.map(e=>({text:e.innerText,url:e.getAttribute("href")}))')}
            (OUT/(name+'.json')).write_text(json.dumps(info,ensure_ascii=False,indent=2),encoding='utf8')
            print(json.dumps(info,ensure_ascii=True))
            await page.close()
        await browser.close()

asyncio.run(main())
