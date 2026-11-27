import asyncio, json, re, os, hashlib
from pathlib import Path
from datetime import datetime, timezone
from playwright.async_api import async_playwright

os.environ['PW_TEST_SCREENSHOT_NO_FONTS_READY']='1'
ROOT=Path(__file__).resolve().parents[2]
OUT=Path(__file__).parent
BASE='https://a.xhare.cc'

async def main():
    routes=[]
    dynamic={'watch/[id]':'watch/bvid_09c4ea4a4053852c','video/[id]':'video/bvid_8341beb7a2e1ac78','posts/[id]':'posts/legf_f792d64d0d918dd1','profile/[username]':'profile/sahan','tag/[name]':'tag/tech','help/[article]':'help/getting-started','download/[id]':'download/bvid_09c4ea4a4053852c','embed/[id]':'embed/bvid_8341beb7a2e1ac78'}
    for f in sorted((ROOT/'apps/web/app').rglob('page.tsx')):
        rel=f.parent.relative_to(ROOT/'apps/web/app').as_posix()
        route='/'+('' if rel=='.' else dynamic.get(rel,rel))
        routes.append({'route':route,'source':str(f.relative_to(ROOT)).replace('\\','/'),'dynamic_unresolved':'[' in route})
    routes.extend([{'route':'/?tab=all','source':'apps/web/components/Feed.tsx'},{'route':'/?tab=videos','source':'apps/web/components/Feed.tsx'},{'route':'/@sahan','source':'apps/web/next.config.mjs'},{'route':'/mobile/','source':'apps/mobile/web/index.html'}])
    sources=[]
    for directory in ['apps/mobile/lib','apps/web/app','apps/web/components','apps/mobile/android/app','apps/mobile/ios/Runner']:
        for f in (ROOT/directory).rglob('*'):
            if f.is_file() and f.suffix in ['.dart','.tsx','.kt','.kts','.xml','.plist']:
                sources.append({'file':str(f.relative_to(ROOT)).replace('\\','/'),'sha256':hashlib.sha256(f.read_bytes()).hexdigest(),'mtime':f.stat().st_mtime})
    if not (OUT/'source-inventory.json').exists(): (OUT/'source-inventory.json').write_text(json.dumps(sources,indent=2),encoding='utf8')
    (OUT/'route-inventory.json').write_text(json.dumps(routes,indent=2),encoding='utf8')
    recheck=os.environ.get('XHARE_AUDIT_RECHECK')=='1'
    if recheck:
        prior=json.loads((OUT/'route-results.json').read_text(encoding='utf8'))
        badroutes={x['route'] for x in prior if x.get('http',200)>=500 or x.get('page_errors')}
        routes=[x for x in routes if x['route'] in badroutes]
    results=[]
    async with async_playwright() as p:
        browser=await p.chromium.launch(headless=True)
        contexts={name:await browser.new_context(viewport={'width':w,'height':h},device_scale_factor=1) for name,w,h in [('desktop',1440,1000),('phone',390,844)]}
        q=asyncio.Queue()
        for r in routes:
            if not r.get('dynamic_unresolved'):
                for mode in contexts: q.put_nowait((r,mode))
        async def worker():
            while not q.empty():
                r,mode=await q.get(); page=await contexts[mode].new_page()
                errors=[]; failed=[]; consoles=[]
                page.on('pageerror',lambda e: errors.append(str(e)[:600]))
                page.on('console',lambda m: consoles.append(m.text[:500]) if m.type=='error' else None)
                page.on('response',lambda response: failed.append({'url':response.url,'status':response.status}) if response.status>=400 else None)
                item={'route':r['route'],'source':r['source'],'mode':mode,'at':datetime.now(timezone.utc).isoformat()}
                try:
                    resp=await page.goto(BASE+r['route'],wait_until='domcontentloaded',timeout=25000)
                    await page.wait_for_timeout(1100 if r['route']!='/mobile/' else 9000)
                    item.update({'http':resp.status if resp else None,'final_url':page.url,'title':await page.title(),'text':(await page.locator('body').inner_text())[:22000]})
                    item.update(await page.evaluate('''()=>({overflow:document.documentElement.scrollWidth>innerWidth+2,width:innerWidth,scrollWidth:document.documentElement.scrollWidth,scrollHeight:document.documentElement.scrollHeight,brokenImages:[...document.images].filter(i=>i.complete&&!i.naturalWidth&&i.getBoundingClientRect().width>0).map(i=>i.currentSrc||i.src),headings:[...document.querySelectorAll('h1,h2,h3')].filter(e=>e.getBoundingClientRect().height).map(e=>e.textContent),smallControls:[...document.querySelectorAll('button,a,input,select')].filter(e=>{let r=e.getBoundingClientRect();return r.width>0&&r.height>0&&r.height<32&&r.width<44}).length})'''))
                    item['auth_gate']=bool(re.search(r'(log in|sign in).{0,90}(continue|access|view|manage|wallet|message|account)|must be logged|login required',item['text'],re.I|re.S)) or '/login' in page.url
                    fn=('recheck-' if recheck else '')+mode+'-'+re.sub(r'[^a-zA-Z0-9_-]','_',r['route']).strip('_')+'.png'
                    await page.screenshot(path=str(OUT/fn),timeout=8000,animations='disabled')
                    item['screenshot']=fn
                except Exception as e: item['error']=str(e)[:700]
                item.update({'page_errors':errors,'console_errors':consoles[:25],'failed_responses':failed[:40]})
                results.append(item)
                (OUT/('recheck-results.json' if recheck else 'route-results.json')).write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding='utf8')
                print(json.dumps({'done':len(results),'route':r['route'],'mode':mode,'http':item.get('http'),'error':item.get('error'),'page_errors':len(errors),'bad_responses':len(failed)},ensure_ascii=True),flush=True)
                await page.close(); q.task_done()
        await asyncio.gather(*(worker() for _ in range(3)))
        await browser.close()
    print('COMPLETE '+str(len(results)),flush=True)

asyncio.run(main())
