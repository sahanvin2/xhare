import asyncio,json,os,re,getpass
from pathlib import Path
from playwright.async_api import async_playwright
os.environ['PW_TEST_SCREENSHOT_NO_FONTS_READY']='1'
OUT=Path(__file__).parent;BASE='https://a.xhare.cc'
print('Ready for password (hidden).',flush=True);PASSWORD=getpass.getpass('Password: ')
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  ctx=await browser.new_context(viewport={'width':390,'height':844})
  r=await ctx.request.post(BASE+'/api/v1/auth/login',data={'email':'snawarathne33@gmail.com','password':PASSWORD},headers={'x-client-type':'mobile'})
  print('LOGIN_STATUS '+str(r.status),flush=True)
  if r.status not in [200,201]:await browser.close();return
  raw=await r.json();data=raw.get('data',raw)
  await ctx.add_init_script('const s='+json.dumps({'flutter.xhare_access_token':json.dumps(data['accessToken']),'flutter.xhare_refresh_token':json.dumps(data.get('refreshToken',''))})+';for(const [k,v] of Object.entries(s))localStorage.setItem(k,v);')
  page=await ctx.new_page();errors=[];bad=[];requests=[];screens=[]
  page.on('pageerror',lambda e:errors.append(str(e)[:600]))
  page.on('console',lambda m:errors.append(m.text[:500]) if m.type=='error' else None)
  page.on('response',lambda r:bad.append({'url':r.url,'http':r.status}) if r.status>=400 else None)
  # Prevent accidental writes from UI inspection; allow normal telemetry/view counters.
  async def guard(route):
   request=route.request
   if request.method in ['POST','PATCH','PUT','DELETE'] and '/api/' in request.url and not re.search(r'/telemetry/|/view(?:\?|$)|/impression(?:\?|$)',request.url):
    requests.append({'method':request.method,'path':request.url.split('/api/v1')[-1],'blocked':True})
    await route.abort();return
   await route.continue_()
  await page.route('**/*',guard)
  await page.goto(BASE+'/mobile/',wait_until='domcontentloaded');await page.wait_for_timeout(8500)
  if await page.locator('flt-semantics-placeholder').count(): await page.locator('flt-semantics-placeholder').evaluate('(e)=>e.click()')
  await page.wait_for_timeout(1000)
  async def save(name):
   await page.wait_for_timeout(1200)
   text=await page.locator('body').inner_text();text=re.sub(r'[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}','[email redacted]',text)
   nodes=await page.locator('[role],[aria-label]').evaluate_all('els=>els.map(e=>{let r=e.getBoundingClientRect();return {role:e.getAttribute("role"),label:e.getAttribute("aria-label"),text:e.textContent?.slice(0,180),x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)}}).filter(e=>e.w&&e.h)')
   fn='mobile-deep-'+name+'.png';await page.screenshot(path=str(OUT/fn),timeout=10000)
   screens.append({'name':name,'text':text[:20000],'nodes':nodes[:250],'screenshot':fn,'errors':errors[:],'bad':bad[:]})
   (OUT/'mobile-deep-results.json').write_text(json.dumps({'screens':screens,'blocked_writes':requests},indent=2,ensure_ascii=False),encoding='utf8')
   print(json.dumps({'screen':name,'text':text[:180],'errors':len(errors),'bad':len(bad)},ensure_ascii=True),flush=True)
  async def click(name):
   loc=page.get_by_role('button',name=re.compile(name,re.I)).first
   if await loc.count():await loc.click(force=True,timeout=5000);return True
   loc=page.get_by_text(name,exact=True).first
   if await loc.count():await loc.click(force=True,timeout=5000);return True
   return False
  async def reset(tab='Discover'):
   await page.goto(BASE+'/mobile/',wait_until='domcontentloaded');await page.wait_for_timeout(10000)
   if await page.locator('flt-semantics-placeholder').count(): await page.locator('flt-semantics-placeholder').evaluate('(e)=>e.click()')
   await page.wait_for_timeout(500)
   await click('^'+tab+'$');await page.wait_for_timeout(900)
  focus=os.environ.get('XHARE_AUDIT_FOCUS')=='1'
  await save('home')
  # If profile onboarding is present, leave it untouched and record the limitation.
  for hub in ([] if focus else ['Games','Music','Communities','Bazaar','Live']):
   try:
    await reset();await click('^'+hub+'$');await save(hub.lower())
    if hub=='Communities':
     await page.mouse.click(190,155);await save('community-detail')
   except Exception as e:print('SCREEN_ERROR '+hub+' '+str(e)[:120],flush=True)
  for tab in ([] if focus else ['Home','Messages','Profile']):
   try:await reset(tab);await save(tab.lower()+'-signed-in')
   except Exception as e:print('TAB_ERROR '+tab+' '+str(e)[:120],flush=True)
  for name,pattern in [('settings','Settings & Privacy'),('studio','Creator Studio'),('wallet','Wallet'),('admin','Admin Console'),('help','Help & Support')]:
   try:
    await reset('Profile');await page.mouse.click(346,90);await page.wait_for_timeout(700)
    ok=await click(pattern)
    if not ok:
     await page.mouse.wheel(0,200);await page.wait_for_timeout(400);ok=await click(pattern)
    await save(name if ok else name+'-entry-not-found')
    if name=='settings' and ok:
     await click('Settings');await save('settings-preferences')
    if name=='studio' and ok:
     for label in ['Content','Schedule','Music']:
      loc=page.get_by_role('tab',name=re.compile(label,re.I)).first
      if await loc.count():await loc.click(force=True);await save('studio-'+label.lower())
   except Exception as e:print('ENTRY_ERROR '+name+' '+str(e)[:120],flush=True)
  # Search and create dialogs are inspected without submitting content.
  await reset('Home');await page.mouse.click(358,26);await save('search')
  await reset('Home');await page.mouse.click(195,791);await save('create-menu')
  await click('Upload & Schedule Video');await save('upload-form')
  (OUT/('mobile-focused-results.json' if focus else 'mobile-deep-results.json')).write_text(json.dumps({'screens':screens,'blocked_writes':requests},indent=2,ensure_ascii=False),encoding='utf8')
  await browser.close()
asyncio.run(main())
