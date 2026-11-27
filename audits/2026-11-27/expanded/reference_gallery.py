import asyncio,html
from pathlib import Path
from playwright.async_api import async_playwright
OUT=Path(__file__).parent.resolve();REF=OUT.parent/'gemini things'
async def main():
 files=sorted(REF.glob('*.png'))
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True);page=await b.new_page(viewport={'width':1800,'height':1300})
  for start in range(0,len(files),10):
   content='<html><body style="margin:0;background:#e8edf4;font:16px system-ui"><div style="display:grid;grid-template-columns:repeat(5,1fr);gap:10px;padding:10px">'
   for f in files[start:start+10]:content+='<figure style="margin:0;background:white;padding:8px"><img style="width:100%;height:570px;object-fit:contain" src="'+f.as_uri()+'"><figcaption>'+html.escape(f.name)+'</figcaption></figure>'
   content+='</div></body></html>';file=OUT/('reference-gallery-'+str(start)+'.html');file.write_text(content,encoding='utf8')
   await page.goto(file.as_uri());await page.screenshot(path=str(OUT/('reference-gallery-'+str(start)+'.png')),full_page=True)
  await b.close()
 print(len(files))
asyncio.run(main())
