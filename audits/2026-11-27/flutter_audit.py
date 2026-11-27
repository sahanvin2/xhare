import asyncio,json,os,re
from pathlib import Path
from playwright.async_api import async_playwright
os.environ['PW_TEST_SCREENSHOT_NO_FONTS_READY']='1'
OUT=Path(__file__).parent
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  page=await browser.new_page(viewport={'width':390,'height':844})
  errors=[];bad=[];requests=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('console',lambda m:errors.append(m.text[:800]) if m.type=='error' else None)
  page.on('response',lambda r:bad.append({'url':r.url,'http':r.status}) if r.status>=400 else None)
  page.on('request',lambda r:requests.append({'url':r.url,'method':r.method}) if '/api/' in r.url else None)
  await page.goto('https://a.xhare.cc/mobile/',wait_until='domcontentloaded')
  await page.wait_for_timeout(10000)
  await page.evaluate("()=>{document.querySelector('flt-semantics-placeholder')?.click()}")
  await page.wait_for_timeout(1500)
  snapshots=[]
  async def save(name):
   await page.wait_for_timeout(1800)
   await page.screenshot(path=str(OUT/('flutter-'+name+'.png')),timeout=10000)
   text=await page.locator('body').inner_text()
   nodes=await page.locator('[role],[aria-label]').evaluate_all('els=>els.map(e=>{let r=e.getBoundingClientRect();return {role:e.getAttribute("role"),label:e.getAttribute("aria-label"),text:e.textContent?.slice(0,150),x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)}}).filter(e=>e.w&&e.h)')
   snapshots.append({'name':name,'text':text[:22000],'nodes':nodes[:220],'errors':errors[:],'bad':bad[:]})
   (OUT/'flutter-interactions.json').write_text(json.dumps({'screens':snapshots,'requests':requests},indent=2,ensure_ascii=False),encoding='utf8')
   print(json.dumps({'screen':name,'text':text[:300]},ensure_ascii=True),flush=True)
  await save('home-semantics')
  for name,x,y in [('discover',116,813),('messages',269,813),('profile-guest',347,813)]:
   await page.mouse.click(x,y);await save(name)
  # Inspect the guest profile and sign-in sheet without submitting credentials.
  labels=await page.locator('[aria-label]').evaluate_all('els=>els.map(e=>e.getAttribute("aria-label"))')
  print('LABELS '+json.dumps(labels)[:5000],flush=True)
  (OUT/'flutter-final-dom.html').write_text(await page.content(),encoding='utf8')
  await browser.close()
asyncio.run(main())
