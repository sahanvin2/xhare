import json,re,asyncio,urllib.request,urllib.error,hashlib,subprocess
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2];OUT=Path(__file__).parent
api=[]
for f in (ROOT/'apps/api/src').rglob('*.controller.ts'):
 s=f.read_text(encoding='utf8'); c=re.search(r'@Controller\((?:["\']([^"\']*)["\'])?\)',s)
 if not c:continue
 base=c.group(1) or ''
 for m in re.finditer(r'@(Get|Post|Patch|Delete|Put)\((?:["\']([^"\']*)["\'])?\)',s):
  route='/'+('/'.join([base,m.group(2) or ''])).strip('/')
  api.append({'method':m.group(1).upper(),'route':route,'source':str(f.relative_to(ROOT)).replace('\\','/'),'line':s[:m.start()].count('\n')+1})
mobile=[]
for f in (ROOT/'apps/mobile/lib').rglob('*.dart'):
 s=f.read_text(encoding='utf8')
 for m in re.finditer(r'_api\.(get|post|patch|delete|put)\(\s*["\']([^"\']+)["\']',s):
  route=re.sub(r'\$\{[^}]+\}|\$[a-zA-Z_][a-zA-Z0-9_]*',':param',m.group(2))
  matches=[x for x in api if x['method']==m.group(1).upper() and re.fullmatch(re.sub(r':[a-zA-Z_][a-zA-Z0-9_]*','[^/]+',x['route']),route)]
  mobile.append({'method':m.group(1).upper(),'route':route,'source':str(f.relative_to(ROOT)).replace('\\','/'),'line':s[:m.start()].count('\n')+1,'matches':matches})
(OUT/'api-contracts.json').write_text(json.dumps({'api':api,'mobile':mobile},indent=2),encoding='utf8')
print('API routes',len(api),'Mobile calls',len(mobile),'Unmatched',sum(not x['matches'] for x in mobile))
for x in mobile:
 if not x['matches']: print(json.dumps(x))

async def main():
 urls=['/health','/health/ready','/feed/for-you?format=all&limit=3','/feed/for-you?format=video&limit=3','/feed/explore-unified','/posts?limit=2','/communities','/games/catalog','/games/rooms','/music/tracks?limit=2','/live','/live/categories','/sounds','/search?q=xhare','/wallet/packs','/users/sahan','/admin/health','/settings/privacy','/users/me','/auth/security']
 results=[]
 for path in urls:
  def get():
   try:
    r=subprocess.run(['curl.exe','-sS','--max-time','15','-w','\n%{http_code}','https://a.xhare.cc/api/v1'+path],capture_output=True,timeout=20)
    b,code=r.stdout.rsplit(b'\n',1);return int(code),{},b
   except Exception as e:return 0,{},str(e).encode()
  code,h,b=await asyncio.to_thread(get)
  results.append({'path':path,'http':code,'bytes':len(b),'headers':{k:v for k,v in h.items() if k.lower() in ['content-type','cache-control','access-control-allow-origin']},'body':b.decode(errors='replace')[:100000]})
  print(path,code,len(b),flush=True)
 (OUT/'api-live-results.json').write_text(json.dumps(results,indent=2,ensure_ascii=False),encoding='utf8')
asyncio.run(main())
