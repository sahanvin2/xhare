import asyncio,json,csv
from pathlib import Path
from playwright.async_api import async_playwright
OUT=Path(__file__).parent.resolve()
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True)
  page=await b.new_page(viewport={'width':1440,'height':1000})
  errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  await page.goto((OUT/'Xhare-Desktop-Mobile-Audit.html').as_uri(),wait_until='load')
  await page.locator('img').evaluate_all('els=>els.forEach(e=>e.loading="eager")')
  await page.wait_for_timeout(1200)
  assert await page.locator('article.task').count()==60
  assert await page.locator('.route-table tbody tr').count()==106
  assert not errors,errors
  await page.screenshot(path=str(OUT/'report-preview.png'))
  await page.pdf(path=str(OUT/'Xhare-Desktop-Mobile-Audit.pdf'),format='A4',landscape=True,print_background=True,margin={'top':'12mm','bottom':'12mm','left':'10mm','right':'10mm'})
  print(json.dumps({'tasks':60,'route_rows':106,'page_errors':errors,'pdf_bytes':(OUT/'Xhare-Desktop-Mobile-Audit.pdf').stat().st_size}))
  await b.close()
asyncio.run(main())
