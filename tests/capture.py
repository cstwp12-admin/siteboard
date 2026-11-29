"""SiteBoard baseline capture: loads a folder of SDR PDFs into a given app build with a frozen clock and records
every view's text, report models, Excel export, quality and rain-day figures as JSON, so two builds can be compared.

usage: python3 capture.py <app-url-dir> <data-dir-url> <out.json>
  app-url-dir   path of the app under the local web server, e.g. /v011
  data-dir-url  path of a folder of PDFs under the same server, e.g. /work/real (recursive listing from disk below)
The server root must be BASE_DIR (default /home/claude) and run on PORT 8765.
"""
import asyncio, os, sys, json, re, hashlib, datetime, io
from playwright.async_api import async_playwright
BASE_DIR=os.environ.get('SB_ROOT','/home/claude'); PORT=8765
FROZEN=datetime.datetime(2026,11,29,9,0,0)

def list_pdfs(url_dir):
    root=os.path.join(BASE_DIR,url_dir.strip('/')); out=[]
    for dp,dn,fn in os.walk(root, followlinks=True):
        dn[:]=sorted(d for d in dn if not d.startswith(('_','.')))
        for f in sorted(fn):
            if f.lower().endswith('.pdf'):
                p=os.path.join(dp,f); rel=os.path.relpath(p,BASE_DIR)
                out.append({'url':'/'+rel,'name':f,'mtime':int(os.path.getmtime(p))*1000})
    return out

NORM=[(re.compile(r'\bv\d+\.\d+\.\d+\b'),'v<version>'),(re.compile(r'updated \d{1,2}:\d{2}(:\d{2})?\s*(AM|PM)?',re.I),'updated <t>'),(re.compile(r'\d+(\.\d+)?\s*ms\b'),'<ms>')]
def norm(t):
    for r,s in NORM: t=r.sub(s,t)
    return t

async def main(app,data,outp):
    files=list_pdfs(data)
    async with async_playwright() as p:
        b=await p.chromium.launch(); ctx=await b.new_context(viewport={'width':1400,'height':950},accept_downloads=True,timezone_id='Asia/Kuching',locale='en-GB')
        pg=await ctx.new_page(); errs=[]
        pg.on('pageerror',lambda e:errs.append('PAGEERR: '+str(e)))
        pg.on('console',lambda m:errs.append('console: '+m.text) if m.type=='error' and 'ERR_FAILED' not in m.text and 'ERR_INTERNET' not in m.text and 'net::' not in m.text else None)
        for pat in ['**/fonts.*/**','**/tile.openstreetmap.org/**','**/arcgisonline.com/**']: await pg.route(pat,lambda r:r.abort())
        await pg.clock.set_fixed_time(FROZEN)
        await pg.goto(f'http://127.0.0.1:{PORT}{app}/index.html',wait_until='domcontentloaded')
        await pg.wait_for_function('()=>window.__wp12')
        await pg.evaluate("""async (files)=>{ const list=[]; for(const f of files){ const b=await (await fetch(f.url)).blob(); list.push(new File([b],f.name,{type:'application/pdf',lastModified:f.mtime})); }
          await window.__wp12.fromFiles(list); }""",files)
        R={'app':app,'files':len(files)}
        R['load']=await pg.evaluate("""()=>{ const S=window.__wp12.S; return {reports:S.reports.length, all:S.reportsAll.length, items:S.reports.reduce((a,r)=>a+r.items.length,0), photos:S.reports.reduce((a,r)=>a+r.items.filter(i=>i.photo).length,0), warnings:S.reports.filter(r=>(r.warnings||[]).length).map(r=>r.ref), errors:S.errors.map(e=>e.name), teams:[...new Set(S.reportsAll.map(r=>r.team))].sort()} }""")
        # every view with the full range
        await pg.evaluate("()=>{const w=window.__wp12; w.S.range={preset:'all',from:'',to:''};}")
        tabs=await pg.evaluate("()=>{ const w=window.__wp12; w.S.tab='today'; w.render(); return [...document.querySelectorAll('#tabs button')].map(b=>b.dataset.t); }")
        R['tabs']=tabs; R['views']={}
        for t in tabs:
            await pg.evaluate("(t)=>{const w=window.__wp12; w.S.tab=t; w.render();}",t); await pg.wait_for_timeout(700 if t=='map' else 250)
            R['views'][t]=norm(await pg.inner_text('#view'))
        # weekly view range too (exercises range code)
        await pg.evaluate("()=>{const w=window.__wp12; w.S.range={preset:'lastweek',from:'',to:''}; w.S.tab='overview'; w.render();}"); await pg.wait_for_timeout(250)
        R['views']['overview@lastweek']=norm(await pg.inner_text('#view'))
        await pg.evaluate("()=>{const w=window.__wp12; w.S.range={preset:'all',from:'',to:''}; w.S.tab='overview'; w.render();}")
        # report models (no photos) for several configurations
        R['models']=await pg.evaluate("""async (app)=>{ const M=await import(app+'/js/model.js'); const w=window.__wp12, S=w.S; const out={};
          const strip=(m)=>({title:m.title,no:m.no,period:m.period,sign:m.sign,blocks:m.blocks.map(b=>b.svg?{...b,svg:b.svg.length+':'+[...b.svg].reduce((h,c)=>(h*31+c.charCodeAt(0))|0,0)}:b)});
          const rr=(f,t,team)=>S.QA?S.QA.rainRows(f,t,team):[];
          const cfgs={weekly:{type:'weekly',from:'2026-11-23',to:'2026-11-29',form:{}}, monthly:{type:'monthly',from:'2026-11-01',to:'2026-11-30',form:{}},
            monthlyOct:{type:'monthly',from:'2026-10-01',to:'2026-10-31',form:{}},
            customExt:{type:'custom',from:'2026-10-12',to:'2026-11-28',form:{hideMissing:true,sec:{sign:false}}},
            customWPC:{type:'custom',from:'2026-10-12',to:'2026-11-28',form:{team:'WPC'}},
            brief:{type:'weekly',from:'2026-11-16',to:'2026-11-22',form:{hideMissing:true,sec:{reporting:false,teams:false,chainage:false,structures:false,weather:false,rain:false,rfi:false,weeks:false,remarks:false,sign:false}}}};
          for(const [k,c] of Object.entries(cfgs)){ const all=c.form.team?S.reportsAll:S.reports; out[k]=strip(M.buildModel({type:c.type,from:c.from,to:c.to,all,settings:S.settings,form:c.form,photos:[],rainRows:rr(c.from,c.to,c.form.team)})); }
          return out; }""",app)
        # quality, reminders, rain register
        R['quality']=await pg.evaluate("""()=>{ const S=window.__wp12.S; if(!S.QA) return null; return { scores:Object.fromEntries(S.reports.map(r=>[r.ref,S.QA.scoreReport(r).score])), reminders:S.QA.reminders().map(o=>o.key+'|'+o.kind), rain:S.QA.rainRows('2026-10-01','2026-11-30','') }; }""")
        # Excel export of the full range
        await pg.evaluate("()=>{const w=window.__wp12; w.S.tab='overview'; w.render();}")
        xl=None
        if await pg.query_selector('#rxl'):
            async with pg.expect_download() as dl: await pg.click('#rxl')
            d=await dl.value; path=outp+'.xlsx'; await d.save_as(path)
            import openpyxl
            wb=openpyxl.load_workbook(path,read_only=True); xl={ws.title:[[('' if c is None else str(c)) for c in row] for row in ws.iter_rows(values_only=True)] for ws in wb.worksheets}
        R['excel']=xl
        R['errors']=errs
        await b.close()
    json.dump(R,open(outp,'w'),indent=1,ensure_ascii=False)
    print(outp, 'reports',R['load'],'tabs',len(R['tabs']),'errors',len(errs))

if __name__=='__main__': asyncio.run(main(*sys.argv[1:4]))
