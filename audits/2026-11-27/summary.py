import json,pathlib,re,collections,hashlib
OUT=pathlib.Path(__file__).parent
for name in ['route-results','recheck-results','authenticated-results']:
 p=OUT/(name+'.json')
 if not p.exists():continue
 r=json.loads(p.read_text(encoding='utf8'))
 print(name,len(r),dict(collections.Counter(str(x.get('http')) for x in r)))
 print('page_errors',[(x['route'],x['mode'],len(x['page_errors'])) for x in r if x.get('page_errors')])
 print('failed_responses',[(x['route'],x['mode'],[(a.get('status'),a['url'].split('/')[-1][:100]) for a in x['failed_responses']]) for x in r if x.get('failed_responses')][:10])
 print('HTTP 500',sorted({x['route'] for x in r if x.get('http')==500}))
out=[]
for p in sorted(pathlib.Path('apps/mobile/lib/features').rglob('*.dart')):
 s=p.read_text(encoding='utf8');labels=re.findall(r"(?:Text|Tab)\(\s*'([^'\n]{3,100})'",s)
 out.append({'file':str(p).replace('\\','/'),'labels':labels,'hardcoded_dark':s.count('XhareColors.dark'),'hardcoded_white':s.count('Colors.white')})
(OUT/'mobile-source-review.json').write_text(json.dumps(out,indent=2,ensure_ascii=False),encoding='utf8')
print('hardcoded dark',sum(x['hardcoded_dark'] for x in out),'hardcoded white',sum(x['hardcoded_white'] for x in out))
