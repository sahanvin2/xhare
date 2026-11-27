import asyncio,json,re,os,getpass,hashlib
from pathlib import Path
from datetime import datetime,timezone,timedelta
from playwright.async_api import async_playwright
OUT=Path(__file__).parent.resolve();BASE='https://a.xhare.cc'
os.environ['PW_TEST_SCREENSHOT_NO_FONTS_READY']='1'
print('Ready for password (hidden).',flush=True);PASSWORD=getpass.getpass('Password: ')
records=[];events=[];blocked=[]
def clean(s):
 s=re.sub(r'[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}','[email redacted]',str(s))
 return re.sub(r'((?:accessToken|refreshToken|oauth_token|oauth_refresh)=)[^&\s]+',r'\1[redacted]',s)
def persist():
 (OUT/'screenshots.json').write_text(json.dumps({'screens':records,'blocked_writes':blocked,'events':events},indent=2,ensure_ascii=False),encoding='utf8')

async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  web=await browser.new_context(viewport={'width':390,'height':844},device_scale_factor=1)
  login=await web.new_page();await login.goto(BASE+'/login',wait_until='domcontentloaded',timeout=40000)
  await login.locator('#login-identifier').fill('snawarathne33@gmail.com');await login.locator('#login-password').fill(PASSWORD)
  async with login.expect_response(lambda r:'/api/v1/auth/login' in r.url and r.request.method=='POST') as response:
   await login.locator('form button[type=submit]').click()
  response=await response.value;print('LOGIN '+str(response.status),flush=True)
  if response.status not in [200,201]:await browser.close();return
  raw=await response.json();session=raw.get('data',raw)
  await login.wait_for_timeout(1500)
  # Obtain the legitimate mobile session format. Credentials and tokens stay in memory.
  r=await web.request.post(BASE+'/api/v1/auth/login',data={'email':'snawarathne33@gmail.com','password':PASSWORD},headers={'x-client-type':'mobile'})
  raw=await r.json();mobile_session=raw.get('data',raw)
  async def guard(route):
   q=route.request;path=q.url.split('/api/v1')[-1]
   if '/api/' in q.url and q.method in ['POST','PATCH','PUT','DELETE'] and not re.search(r'/telemetry/|/auth/refresh|/view(?:\?|$)|/impression(?:\?|$)',q.url):
    blocked.append({'method':q.method,'path':clean(path)});await route.abort();return
   await route.continue_()
  await web.route('**/*',guard)
  guest=await browser.new_context(viewport={'width':390,'height':844});await guest.route('**/*',guard)
  flutter=await browser.new_context(viewport={'width':390,'height':844},device_scale_factor=1)
  await flutter.add_init_script('const s='+json.dumps({'flutter.xhare_access_token':json.dumps(mobile_session.get('accessToken','')),'flutter.xhare_refresh_token':json.dumps(mobile_session.get('refreshToken',''))})+';for(const [k,v] of Object.entries(s))localStorage.setItem(k,v);')
  await flutter.route('**/*',guard)
  async def snap(page,name,client,expected='',full=False,route='',notes=''):
   await page.wait_for_timeout(1200)
   text=clean(await page.locator('body').inner_text())
   nodes=await page.locator('[role],[aria-label],h1,h2,input,textarea').evaluate_all('es=>es.map(e=>{let r=e.getBoundingClientRect();return {role:e.getAttribute("role"),label:e.getAttribute("aria-label"),text:(e.innerText||e.textContent||"").slice(0,180),x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)}}).filter(e=>e.w>0&&e.h>0)')
   filename=client+'-'+re.sub('[^a-zA-Z0-9_-]','_',name)+'.png'
   await page.screenshot(path=str(OUT/filename),full_page=full,timeout=12000,animations='disabled')
   record={'id':client+'/'+name,'client':client,'name':name,'route':route or page.url.replace(BASE,''),'expected':expected,'expected_found':bool(re.search(expected,text,re.I)) if expected else bool(text.strip()),'text':text[:22000],'nodes':nodes[:230],'screenshot':filename,'sha256':hashlib.sha256((OUT/filename).read_bytes()).hexdigest(),'at':datetime.now(timezone(timedelta(hours=5,minutes=30))).isoformat(),'notes':notes}
   records.append(record);persist();print(json.dumps({'screen':record['id'],'reached':record['expected_found'],'text_chars':len(text)},ensure_ascii=True),flush=True)
  async def web_worker(route_list):
   for route in route_list:
    context=guest if route in ['/login','/signup','/forgot-password','/verify-email','/login/2fa','/auth/callback'] else web
    page=await context.new_page();bad=[];errors=[]
    page.on('pageerror',lambda e:errors.append(clean(e)))
    page.on('response',lambda r:bad.append({'http':r.status,'url':clean(r.url)}) if r.status>=400 else None)
    try:
     resp=await page.goto(BASE+route,wait_until='domcontentloaded',timeout=30000)
     await page.wait_for_timeout(2500)
     await snap(page,route.strip('/') or 'home','web-phone',route=route,notes='Signed-in admin browser except public auth screens. Viewport 390x844; protected actions not submitted.')
     records[-1].update({'http':resp.status,'errors':errors,'failed_responses':bad[:20]});persist()
    except Exception as e:events.append({'screen':'web-phone/'+route,'error':clean(e)[:500]});persist()
    await page.close()
  inventory=json.loads((OUT.parent/'route-inventory.json').read_text(encoding='utf8'))
  routes=[x['route'] for x in inventory if not x.get('dynamic_unresolved') and x['route']!='/mobile/']
  async def enable(page):
   for _ in range(50):
    if await page.get_by_role('button',name='Profile',exact=True).count():return True
    ph=page.locator('flt-semantics-placeholder')
    if await ph.count():
     try:await ph.evaluate('(e)=>e.click()')
     except Exception:pass
    await page.wait_for_timeout(500)
   return False
  async def click(page,pattern,role='button'):
   q=page.get_by_role(role,name=re.compile(pattern,re.I)).first
   try:
    if await q.count():await q.click(force=True,timeout=3500);await page.wait_for_timeout(700);return True
   except Exception as e:events.append({'click':pattern,'error':clean(e)[:200]})
   return False
  async def mobile_run():
   page=await flutter.new_page();await page.goto(BASE+'/mobile/',wait_until='domcontentloaded',timeout=40000)
   await enable(page);await page.wait_for_timeout(4000)
   async def save(name,expected='',notes=''):await snap(page,name,'flutter-phone',expected,notes=notes)
   async def home():
    # Recover a nested screen without a full Flutter reload; browser URLs do not represent the app's stack.
    for _ in range(5):
     if await page.get_by_role('button',name='Home',exact=True).count():break
     await page.mouse.click(20,26);await page.wait_for_timeout(450)
    return await click(page,'^Home$')
   async def profile_menu():
    await home();await click(page,'^Profile$');await page.wait_for_timeout(700)
    await page.mouse.click(346,90);await page.wait_for_timeout(600)
    return await page.get_by_role('button',name=re.compile('Creator Studio')).count()>0
   await save('home-all','Following')
   for pattern,name in [('^Videos$','home-videos'),('^Posts$','home-posts'),('^Following$','home-following'),('^Community$','home-community')]:
    await home();await click(page,pattern);await save(name,'Following')
   await home();await click(page,'^Discover$');await save('discover','Discover XHARE')
   for hub in ['Games','Music','Communities','Bazaar','Live']:
    try:
     await home();await click(page,'^Discover$');await click(page,'^'+hub+'$');await save(hub.lower(),{'Games':'Mini-Games|Arcade','Music':'Music|Streaming','Communities':'Communit','Bazaar':'Bazaar','Live':'Live'}[hub])
     if hub=='Communities':
      await page.mouse.click(185,170);await save('community-detail','Community Chat|Posts')
     if hub=='Music':
      # Upload dialog only; no file selection or publication.
      if await click(page,'^Upload Song$|^Upload$'):await save('music-upload-dialog','Upload|Song');await page.mouse.click(12,14)
    except Exception as e:events.append({'screen':hub,'error':clean(e)[:300]});persist()
   await home();await click(page,'^Messages$');await save('messages','Messages|Direct Messages')
   await home();await click(page,'^Profile$');await save('profile','Edit profile')
   for label in ['Videos','Long videos','Posts','Playlists','Saved','Liked']:
    if await click(page,'^'+label+r'\s*\(',role='tab'):await save('profile-'+label.lower().replace(' ','-'),label)
   await click(page,'Edit profile');await save('edit-profile','Edit profile|Display name');await page.keyboard.press('Escape');await page.wait_for_timeout(500)
   for label,name in [('Settings & Privacy','settings'),('Creator Studio','studio'),('Wallet & Coins','wallet'),('Admin Console','admin'),('Help & Support','help')]:
    try:
     ok=await profile_menu()
     if not ok:await save(name+'-menu-unreached','Creator Studio',notes='Automation did not reach menu; not a missing-feature finding.');continue
     await click(page,label);await save(name,{'settings':'Account|Activity|Settings','studio':'Creator Studio','wallet':'Wallet','admin':'Admin Console','help':'Help|Support'}[name])
     if name=='settings':
      await page.mouse.wheel(0,600);await save('settings-middle','PRIVACY|PLAYBACK|SECURITY|Settings')
      await page.mouse.wheel(0,700);await save('settings-bottom','Settings|ACCOUNT|SESSION|LINKED')
      await click(page,'Your Activity',role='tab');await save('activity','Activity|History')
      for pattern,short in [('My Reports','reports'),('Liked','liked'),('Saved','saved'),('Comments','comments'),('Games','game-records'),('Blocked','blocked')]:
       if await click(page,pattern):await save('activity-'+short,'Activity|Records')
     if name=='studio':
      for pattern,short in [('Videos','videos'),('Scheduled','scheduled'),('Posts','posts'),('Music','music')]:
       if await click(page,'^'+pattern,role='tab'):await save('studio-'+short,'Creator Studio')
     if name=='wallet':
      if await click(page,'Recharge Coins'):await save('wallet-packs','Coin Pack|PayHere');await page.keyboard.press('Escape')
     if name=='admin':
      for pattern,short in [('Overview','overview'),('Visitors','visitors'),('Users','users'),('Videos','videos'),('Moderation','moderation'),('Finance','finance')]:
       if await click(page,pattern,role='tab'):await save('admin-'+short,'Admin Console')
     if name=='help':
      await page.mouse.wheel(0,600);await save('help-bottom','Help|Support')
    except Exception as e:events.append({'screen':name,'error':clean(e)[:300]});persist()
   await home();await page.mouse.click(358,26);await save('search','Search|people|Communit');await page.mouse.click(100,32);await page.keyboard.type('xhare');await page.wait_for_timeout(1200);await save('search-results','Search|xhare')
   await home();await page.mouse.click(195,791);await save('create-menu','Create on XHARE')
   if await click(page,'Upload & Schedule Video'):await save('upload-video','Upload|Video');await page.mouse.wheel(0,650);await save('upload-video-advanced','Upload|Video')
   await page.close()
  await asyncio.gather(web_worker(routes[::2]),web_worker(routes[1::2]),mobile_run())
  # Extra narrow/wide phone views for the most important responsive layouts.
  for width in [360,430]:
   page=await web.new_page();await page.set_viewport_size({'width':width,'height':844})
   for route in ['/','/posts','/profile','/studio','/upload','/settings/account','/messages']:
    try:
     await page.goto(BASE+route,wait_until='domcontentloaded',timeout=25000);await page.wait_for_timeout(2000)
     await snap(page,str(width)+'-'+(route.strip('/') or 'home'),'web-responsive',route=route,notes='Viewport '+str(width)+'x844; supplemental responsive check.')
    except Exception as e:events.append({'screen':str(width)+route,'error':clean(e)[:300]})
   await page.close()
  await browser.close();persist();print('COMPLETE '+str(len(records)),flush=True)
asyncio.run(main())
