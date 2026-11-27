import asyncio,json,os,re,getpass
from pathlib import Path
from datetime import datetime,timezone
from playwright.async_api import async_playwright
os.environ['PW_TEST_SCREENSHOT_NO_FONTS_READY']='1'
OUT=Path(__file__).parent;BASE='https://a.xhare.cc'
print('Ready for admin password (hidden).',flush=True)
PASSWORD=getpass.getpass('Password: ')

def redact(text):
 return re.sub(r'[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}','[email redacted]',text)

async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  ctx=await browser.new_context(viewport={'width':1440,'height':1000})
  page=await ctx.new_page()
  await page.goto(BASE+'/login',wait_until='domcontentloaded');await page.wait_for_timeout(1800)
  await page.locator('#login-identifier').fill('snawarathne33@gmail.com')
  await page.locator('#login-password').fill(PASSWORD)
  async with page.expect_response(lambda r:'/api/v1/auth/login' in r.url and r.request.method=='POST',timeout=20000) as response:
   await page.locator('form button[type=submit]').click()
  login=await response.value
  await page.wait_for_timeout(2500)
  result={'status':login.status,'url':page.url,'at':datetime.now(timezone.utc).isoformat()}
  if login.status!=200 and login.status!=201:
   result['message']=redact((await login.text())[:800]);print(json.dumps(result),flush=True)
   (OUT/'login-result.json').write_text(json.dumps(result,indent=2),encoding='utf8');await browser.close();return
  payload=await login.json();data=payload.get('data',payload)
  result['role']=data.get('user',{}).get('role');result['has_access_token']=bool(data.get('accessToken'))
  (OUT/'login-result.json').write_text(json.dumps(result,indent=2),encoding='utf8');print(json.dumps(result),flush=True)
  routes=json.loads((OUT/'route-inventory.json').read_text(encoding='utf8'))
  routes=[x['route'] for x in routes if x['route'].startswith(('/admin','/settings')) or x['route'] in ['/wallet','/studio','/upload','/profile','/history','/liked','/saved','/messages','/inbox','/following','/friends']]
  results=[]
  for mode,w,h in [('desktop',1440,1000),('phone',390,844)]:
   await page.set_viewport_size({'width':w,'height':h})
   for route in routes:
    bad=[];errors=[]
    def onresponse(r):
     if r.status>=400:bad.append({'url':r.url,'status':r.status})
    def onerror(e):errors.append(str(e)[:600])
    page.on('response',onresponse);page.on('pageerror',onerror)
    row={'route':route,'mode':mode,'at':datetime.now(timezone.utc).isoformat()}
    try:
     r=await page.goto(BASE+route,wait_until='domcontentloaded',timeout=25000);await page.wait_for_timeout(1600)
     row.update({'http':r.status,'url':page.url,'title':await page.title(),'text':redact((await page.locator('body').inner_text())[:24000])})
     fn='auth-'+mode+'-'+re.sub('[^a-zA-Z0-9_-]','_',route).strip('_')+'.png'
     await page.screenshot(path=str(OUT/fn),timeout=8000,animations='disabled');row['screenshot']=fn
     row['layout']=await page.evaluate('()=>({scrollWidth:document.documentElement.scrollWidth,width:innerWidth,scrollHeight:document.documentElement.scrollHeight})')
    except Exception as e:row['error']=str(e)[:500]
    row.update({'failed_responses':bad,'page_errors':errors})
    results.append(row);(OUT/'authenticated-results.json').write_text(json.dumps(results,indent=2,ensure_ascii=False),encoding='utf8')
    page.remove_listener('response',onresponse);page.remove_listener('pageerror',onerror)
    print(json.dumps({'done':len(results),'route':route,'mode':mode,'http':row.get('http'),'bad':len(bad),'errors':len(errors)}),flush=True)
  # Authenticated GET-only checks. No admin actions or account changes.
  checks=[]
  for route in ['/users/me','/admin/health','/admin/analytics','/studio/overview','/wallet','/media/upload']:
   r=await ctx.request.get(BASE+'/api/v1'+route,headers={'Authorization':'Bearer '+data.get('accessToken','')})
   body=await r.text();checks.append({'route':route,'http':r.status,'body':redact(body[:6000]) if route!='/users/me' else '[profile body omitted]'})
  (OUT/'authenticated-api.json').write_text(json.dumps(checks,indent=2),encoding='utf8')
  # Reuse the legitimate account in the Flutter client through its own login UI.
  await page.set_viewport_size({'width':390,'height':844})
  await page.goto(BASE+'/mobile/',wait_until='domcontentloaded');await page.wait_for_timeout(9000)
  await page.evaluate("()=>document.querySelector('flt-semantics-placeholder')?.click()")
  await page.wait_for_timeout(1000);await page.mouse.click(347,813);await page.wait_for_timeout(1500)
  await page.mouse.click(100,335);await page.keyboard.type('snawarathne33@gmail.com')
  await page.mouse.click(100,395);await page.keyboard.type(PASSWORD)
  async with page.expect_response(lambda r:'/api/v1/auth/login' in r.url and r.request.method=='POST',timeout=20000) as fresp:
   await page.get_by_role('button',name='Log in',exact=True).click()
  fr=await fresp.value
  print('FLUTTER_LOGIN_STATUS '+str(fr.status),flush=True)
  await page.wait_for_timeout(3500)
  info={'http':fr.status,'text':redact((await page.locator('body').inner_text())[:18000])}
  await page.screenshot(path=str(OUT/'flutter-auth-profile.png'))
  (OUT/'flutter-login-result.json').write_text(json.dumps(info,indent=2,ensure_ascii=False),encoding='utf8')
  await browser.close()
asyncio.run(main())
