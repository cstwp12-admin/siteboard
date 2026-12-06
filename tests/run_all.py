"""SiteBoard release test run. Run before every release; every check must pass before a package is made.

  pip install playwright pypdf openpyxl && python3 -m playwright install chromium
  python3 tests/run_all.py --data <folder with SDR PDFs> [--ref <folder of the previous release>]

What it does (all local, nothing is uploaded):
  1. node tests/resilience.mjs (backup / restore logic)
  2. built-in browser test pages: statistics, evidence, project-config, large-photos, report-regression
  3. capture: every view, report models, Excel export, quality and rain figures with a frozen clock
  4. interaction: clicks through Submissions, Overview, Activities, Report files, Settings and Generate report
  5. with --ref: the same capture and interaction on the previous release; every result must be identical,
     except for differences listed in tests/expected-changes.json (the version's intended changes)
  6. with --ref: upgrade check - settings, registers and decisions saved by the previous release are still there
  7. with --sdr: SDR sample reports (feed pack): every report, item, record field and photo read correctly
  8. load test: about 2,000 reports (the real ones repeated over a year) - every view must render in time
Results are written to tests/out/. Exit code 0 = all passed.
"""
import argparse, asyncio, json, os, shutil, subprocess, sys, tempfile, threading, time, functools, http.server, socketserver
HERE=os.path.dirname(os.path.abspath(__file__)); APP=os.path.dirname(HERE)
ap=argparse.ArgumentParser(); ap.add_argument('--data',required=True); ap.add_argument('--ref'); ap.add_argument('--skip-load',action='store_true'); ap.add_argument('--sdr',help='folder of SDR sample PDFs with .json records and images.csv (the SDR feed pack 1_pdfs)'); ap.add_argument('--load-target',type=int,default=2000)
args=ap.parse_args()
ROOT=tempfile.mkdtemp(prefix='sbtest-'); os.environ['SB_ROOT']=ROOT
os.symlink(APP,os.path.join(ROOT,'app')); os.symlink(os.path.abspath(args.data),os.path.join(ROOT,'data'))
if args.ref: os.symlink(os.path.abspath(args.ref),os.path.join(ROOT,'ref'))
if args.sdr: os.symlink(os.path.abspath(args.sdr),os.path.join(ROOT,'sdr'))
sys.path.insert(0,HERE)
import capture, interact, sdr_samples
OUT=os.path.join(HERE,'out'); os.makedirs(OUT,exist_ok=True)
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
socketserver.TCPServer.allow_reuse_address=True
srv=socketserver.ThreadingTCPServer(('127.0.0.1',capture.PORT),functools.partial(Quiet,directory=ROOT)); srv.daemon_threads=True
threading.Thread(target=srv.serve_forever,daemon=True).start()
results=[]
def check(name,ok,detail=''):
    results.append((name,bool(ok),detail)); print(('PASS ' if ok else 'FAIL ')+name+(' – '+detail if detail else ''),flush=True)

def diff(a,b,path=''):
    if type(a)!=type(b): return [path or '/']
    if isinstance(a,dict):
        out=[]; [out.extend(diff(a.get(k),b.get(k),f'{path}/{k}')) for k in sorted(set(a)|set(b),key=str)]; return out
    if isinstance(a,list):
        if len(a)!=len(b): return [path+f' (length {len(a)} vs {len(b)})']
        out=[]; [out.extend(diff(x,y,f'{path}[{i}]')) for i,(x,y) in enumerate(zip(a,b))]; return out
    return [] if a==b else [path]
expected=json.load(open(os.path.join(HERE,'expected-changes.json'))) if os.path.exists(os.path.join(HERE,'expected-changes.json')) else {}
allowed=lambda p: any(p.startswith(x) for x in expected.get('allow',[]))

async def pages():
    from playwright.async_api import async_playwright
    leaf=None
    for dp,dn,fn in os.walk(os.path.join(ROOT,'data'),followlinks=True):
        dn[:]=sorted(d for d in dn if not d.startswith(('_','.')))
        if any(f.lower().endswith('.pdf') for f in fn): leaf='/'+os.path.relpath(dp,ROOT)+'/'; break
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page()
        for pat in ['**/fonts.*/**','**/tile.openstreetmap.org/**','**/arcgisonline.com/**']: await pg.route(pat,lambda r:r.abort())
        for t in ['statistics','evidence','project-config','large-photos','report-regression']:
            url=f'http://127.0.0.1:{capture.PORT}/app/tests/{t}.html'+(f'?src={leaf}' if t=='report-regression' and leaf else '')
            await pg.goto(url); s=''
            for _ in range(240):
                s=await pg.evaluate("()=>(document.querySelector('#status')||document.body).textContent")
                if s.startswith(('PASS','FAIL')): break
                await pg.wait_for_timeout(500)
            check('page '+t,s.startswith('PASS'),s[:80])
        await b.close()

async def upgrade():
    """Settings saved by the previous release must survive opening the new one (same origin, same storage names)."""
    from playwright.async_api import async_playwright
    files=capture.list_pdfs('/data')[:20]
    async with async_playwright() as p:
        b=await p.chromium.launch(); ctx=await b.new_context(); pg=await ctx.new_page()
        for pat in ['**/fonts.*/**','**/tile.openstreetmap.org/**','**/arcgisonline.com/**']: await pg.route(pat,lambda r:r.abort())
        await pg.goto(f'http://127.0.0.1:{capture.PORT}/ref/index.html'); await pg.wait_for_function('()=>window.__wp12')
        await pg.evaluate("""async (files)=>{ const list=[]; for(const f of files){ const b=await (await fetch(f.url)).blob(); list.push(new File([b],f.name,{type:'application/pdf',lastModified:f.mtime})); } await window.__wp12.fromFiles(list);
          const S=window.__wp12.S; Object.assign(S.settings,{signoff:{preparedName:'Tester'},rainDays:{'2026-11-02':{st:'full',t:1}},reminders:{'m|X|2026-11-02':{st:'done',t:1}},excuse:{'ADW|2026-11-02':{r:'Leave',t:1}},memoSeq:{'2026':7},daysOff:['2026-11-03'],issued:[{id:'i1',t:1,kind:'Memo',no:'M-7'}],reportSec:{sign:false}});
          localStorage.setItem(Object.keys(localStorage).find(k=>k.startsWith('wp12dash.v1'))||'wp12dash.v1',JSON.stringify(S.settings)); }""",files)
        before=await pg.evaluate("()=>{ const k=Object.keys(localStorage).sort(); return {keys:k, n:window.__wp12.S.reports.length}; }")
        await pg.goto(f'http://127.0.0.1:{capture.PORT}/app/index.html'); await pg.wait_for_function('()=>window.__wp12'); await pg.wait_for_timeout(1500)
        after=await pg.evaluate("""()=>{ const S=window.__wp12.S; return {keys:Object.keys(localStorage).sort(), n:S.reportsAll.length, prepared:S.settings.signoff.preparedName, rain:S.settings.rainDays&&S.settings.rainDays['2026-11-02'], rem:S.settings.reminders, excuse:Object.keys(S.settings.excuse||{}), memo:S.settings.memoSeq, off:S.settings.daysOff, issued:(S.settings.issued||[]).length, sec:S.settings.reportSec}; }""")
        ok=after['prepared']=='Tester' and after['rain'] and after['memo'].get('2026')==7 and after['off']==['2026-11-03'] and after['issued']>=1 and after['sec']=={'sign':False} and after['n']==before['n'] and set(before['keys'])<=set(after['keys'])
        check('upgrade from previous release keeps settings and cached reports',ok,json.dumps(after)[:160])
        await b.close()

async def load():
    """About args.load_target reports: the real reports repeated with dates shifted month by month."""
    from playwright.async_api import async_playwright
    files=capture.list_pdfs('/data')
    async with async_playwright() as p:
        b=await p.chromium.launch(); ctx=await b.new_context(viewport={'width':1400,'height':950}); pg=await ctx.new_page(); errs=[]
        pg.on('pageerror',lambda e:errs.append(str(e)))
        for pat in ['**/fonts.*/**','**/tile.openstreetmap.org/**','**/arcgisonline.com/**']: await pg.route(pat,lambda r:r.abort())
        await pg.goto(f'http://127.0.0.1:{capture.PORT}/app/index.html'); await pg.wait_for_function('()=>window.__wp12')
        t0=time.time()
        await pg.evaluate("""async (files)=>{ const list=[]; for(const f of files){ const b=await (await fetch(f.url)).blob(); list.push(new File([b],f.name,{type:'application/pdf',lastModified:f.mtime})); } await window.__wp12.fromFiles(list); }""",files)
        parse_s=time.time()-t0
        n=await pg.evaluate("""(target)=>{ const w=window.__wp12,S=w.S; const base=S.reportsAll.slice(); const out=base.slice(); let k=1;
          const shift=(d,m)=>{ const x=new Date(d+'T00:00:00'); x.setMonth(x.getMonth()-m); return x.toISOString().slice(0,10); };
          while(out.length<target){ for(const r of base){ if(out.length>=target) break; const nr=JSON.parse(JSON.stringify(r)); nr.date=shift(r.date,k); nr.ref=r.ref+'-L'+k; nr.path='L'+k+'/'+r.path; out.push(nr);} k++; }
          S.reportsAll=out; w.applyTeam(); S.range={preset:'all',from:'',to:''}; return out.length; }""",args.load_target)
        tabs=await pg.evaluate("()=>[...document.querySelectorAll('#tabs button')].map(b=>b.dataset.t)") or ['today']
        times={}
        for t in tabs:
            if t in ('map',): continue
            ms=await pg.evaluate("(t)=>{ const w=window.__wp12; const a=performance.now(); w.S.tab=t; w.render(); return Math.round(performance.now()-a); }",t)
            times[t]=ms
        ms=await pg.evaluate("""async ()=>{ const M=await import('/app/js/model.js'); const S=window.__wp12.S; const a=performance.now(); M.buildModel({type:'monthly',from:'2026-11-01',to:'2026-11-30',all:S.reports,settings:S.settings,form:{},photos:[],rainRows:[]}); return Math.round(performance.now()-a); }""")
        times['model:monthly']=ms
        slow={k:v for k,v in times.items() if v>3000}
        check(f'load test {n} reports (parse {len(files)} PDFs {parse_s:.0f}s), slowest view {max(times.values())} ms',not slow and not errs,json.dumps(slow or times)[:300])
        json.dump({'reports':n,'times_ms':times,'errors':errs},open(os.path.join(OUT,'load.json'),'w'),indent=1)
        await b.close()

def main():
    try:
        r=subprocess.run(['node',os.path.join(HERE,'resilience.mjs')],capture_output=True,text=True,cwd=APP); check('node resilience.mjs',r.returncode==0,(r.stdout+r.stderr).strip()[-120:])
    except FileNotFoundError: check('node resilience.mjs',False,'node not installed')
    asyncio.run(pages())
    asyncio.run(capture.main('/app','/data',os.path.join(OUT,'capture-app.json')))
    a=json.load(open(os.path.join(OUT,'capture-app.json'))); check('capture without page errors',not a['errors'] and a['load']['reports']>0,f"{a['load']['reports']} reports, {len(a['tabs'])} views")
    asyncio.run(interact.main('/app','/data',os.path.join(OUT,'interact-app.json')))
    ia=json.load(open(os.path.join(OUT,'interact-app.json'))); check('interaction without page errors',not ia['errors'])
    if args.ref:
        asyncio.run(capture.main('/ref','/data',os.path.join(OUT,'capture-ref.json')))
        asyncio.run(interact.main('/ref','/data',os.path.join(OUT,'interact-ref.json')))
        r=json.load(open(os.path.join(OUT,'capture-ref.json'))); a.pop('app'); r.pop('app')
        d=[p for p in diff(r,a) if not allowed(p)]; check('capture identical to previous release',not d,'; '.join(d[:8]))
        ir=json.load(open(os.path.join(OUT,'interact-ref.json')))
        d=[p for p in diff(ir,ia) if not allowed('interact'+p)]; check('interaction identical to previous release',not d,'; '.join(d[:8]))
        asyncio.run(upgrade())
    if args.sdr:
        o=asyncio.run(sdr_samples.main('/app','/sdr',os.path.join(OUT,'sdr-samples.json')))
        check(f"SDR samples: {o['read']} of {o['reports']} reports read, every item and photo right; {len(o['others'])} other files",not o['problems'] and not o['page_errors'] and o['read']>=o['reports'],'; '.join(o['problems'][:6]))
    if not args.skip_load: asyncio.run(load())
    srv.shutdown(); shutil.rmtree(ROOT,ignore_errors=True)
    bad=[r for r in results if not r[1]]
    print(f'\n{len(results)-len(bad)}/{len(results)} checks passed'); json.dump(results,open(os.path.join(OUT,'summary.json'),'w'),indent=1)
    sys.exit(1 if bad else 0)
main()
