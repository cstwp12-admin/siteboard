"""SiteBoard interaction test: clicks through the controls of the main views on a loaded data set and records
the outcome (state changes, drawers opened, files produced) so two builds can be compared.
usage: python3 interact.py <app-url-dir> <data-dir-url> <out.json>"""
import asyncio, os, sys, json, datetime, io
from playwright.async_api import async_playwright
from capture import list_pdfs, PORT, FROZEN, norm as capture_norm
from pypdf import PdfReader

async def main(app,data,outp):
    files=list_pdfs(data); R={}
    async with async_playwright() as p:
        b=await p.chromium.launch(); ctx=await b.new_context(viewport={'width':1400,'height':950},accept_downloads=True,timezone_id='Asia/Kuching',locale='en-GB')
        pg=await ctx.new_page(); errs=[]
        pg.on('pageerror',lambda e:errs.append('PAGEERR: '+str(e)))
        pg.on('dialog',lambda d:asyncio.ensure_future(d.dismiss()))
        for pat in ['**/fonts.*/**','**/tile.openstreetmap.org/**','**/arcgisonline.com/**']: await pg.route(pat,lambda r:r.abort())
        await pg.clock.set_fixed_time(FROZEN)
        await pg.goto(f'http://127.0.0.1:{PORT}{app}/index.html',wait_until='domcontentloaded'); await pg.wait_for_function('()=>window.__wp12')
        await pg.evaluate("""async (files)=>{ const list=[]; for(const f of files){ const b=await (await fetch(f.url)).blob(); list.push(new File([b],f.name,{type:'application/pdf',lastModified:f.mtime})); } await window.__wp12.fromFiles(list); }""",files)
        ev=lambda js,arg=None: pg.evaluate(js,arg) if arg is not None else pg.evaluate(js)
        async def tab(t,rng='all'):
            await ev("([t,r])=>{const w=window.__wp12; w.S.range={preset:r,from:'',to:''}; w.S.tab=t; w.render();}",[t,rng]); await pg.wait_for_timeout(250)
        drawer=lambda: ev("()=>{const d=document.getElementById('drawer'); return d&&d.style.display==='block'? d.innerText.slice(0,80):''}")
        close=lambda: ev("()=>{const x=document.getElementById('dx'); if(x) x.click();}")
        # --- submissions
        await tab('subs','lastweek')
        R['subs_cells']=await ev("()=>({nr:document.querySelectorAll('[data-nr]').length,cell:document.querySelectorAll('[data-cell]').length,exp:document.querySelectorAll('[data-exp]').length,th:document.querySelectorAll('th[data-d]').length})")
        if R['subs_cells']['nr']:
            await pg.click('[data-nr]'); await pg.wait_for_timeout(200); R['nr_drawer']=await drawer()
            if await pg.query_selector('#nrS'): await pg.click('#nrS'); await pg.wait_for_timeout(200)
            R['excuse_n']=await ev("()=>Object.keys(window.__wp12.S.settings.excuse||{}).length")
        await tab('subs','lastweek')
        if await pg.query_selector('[data-cell]'): await pg.click('[data-cell]'); await pg.wait_for_timeout(200); R['cell_drawer']=await drawer(); await close()
        await tab('subs','lastweek')
        if await pg.query_selector('th[data-d]'):
            await pg.click('th[data-d]'); await pg.wait_for_timeout(200); R['daysOff']=await ev("()=>[...(window.__wp12.S.settings.daysOff||[]),...(window.__wp12.S.settings.daysOn||[])]")
        await tab('subs','lastweek')
        if await pg.query_selector('[data-exp]'):
            await pg.click('[data-exp]'); await pg.wait_for_timeout(200); R['expected']=await ev("()=>window.__wp12.S.settings.expected")
        await tab('subs','lastweek')
        for bid in ['#bMiss','#bShareMx','#bShareMxMap']:
            if await pg.query_selector(bid): await pg.click(bid); await pg.wait_for_timeout(600); R['subs'+bid]=await drawer(); await close()
        # --- overview
        await tab('overview')
        if await pg.query_selector('#bShareOv'): await pg.click('#bShareOv'); await pg.wait_for_timeout(600); R['ov_share']=await drawer(); await close()
        # --- activities filters
        await tab('acts')
        await pg.fill('#aq','culvert'); await pg.wait_for_timeout(300); R['acts_q']=(await pg.inner_text('#view'))[-400:]
        opts=await ev("()=>[...document.querySelectorAll('#ac option')].map(o=>o.value).filter(Boolean)")
        if opts: await pg.select_option('#ac',opts[0]); await pg.wait_for_timeout(300); R['acts_cat']=(await pg.inner_text('#view'))[-400:]
        # --- report files
        await tab('reports'); R['files_rows']=await ev("()=>document.querySelectorAll('#view tr').length")
        # --- settings
        await tab('set')
        el=await pg.query_selector('[data-p]')
        if el: await el.fill('TEST PROJECT X'); await el.dispatch_event('input'); R['proj']=await ev("()=>window.__wp12.S.settings.project")
        await pg.fill('#wsName','WS test'); await pg.dispatch_event('#wsName','change'); await pg.wait_for_timeout(200)
        R['ws_name']=await ev("()=>JSON.parse(localStorage.getItem('wp12dash.ws')).list.map(x=>x.name)")
        r=await pg.query_selector('[data-role]')
        if r: await r.click(); await pg.wait_for_timeout(200); R['roles']=await ev("()=>window.__wp12.S.settings.expectedRoles")
        # --- generate report through the UI
        await tab('gen')
        await pg.select_option('#gt','custom'); await pg.wait_for_timeout(200)
        await pg.fill('#gf','2026-11-16'); await pg.dispatch_event('#gf','change'); await pg.wait_for_timeout(150)
        await pg.fill('#gto','2026-11-28'); await pg.dispatch_event('#gto','change'); await pg.wait_for_timeout(150)
        await ev("()=>document.getElementById('gSecBox').open=true"); await pg.click('#gPreExt'); await pg.wait_for_timeout(200)
        R['gen_no']=await pg.input_value('#gn')
        await pg.fill('#gm','1'); await pg.dispatch_event('#gm','change')
        await pg.click('#gPh'); await pg.wait_for_timeout(1500)
        R['gen_grid']=await ev("()=>({n:document.querySelectorAll('#gGrid .ph').length,sel:document.querySelectorAll('#gGrid .ph.sel').length})")
        await pg.click('#gBuild'); await pg.wait_for_selector('#dlPdf',timeout=180000)
        async with pg.expect_download() as dl: await pg.click('#dlPdf')
        d=await dl.value; pth=outp+'.pdf'; await d.save_as(pth); rd=PdfReader(pth)
        R['pdf']={'name':d.suggested_filename,'pages':len(rd.pages),'p2':capture_norm(rd.pages[1].extract_text()[:600])}
        async with pg.expect_download() as dl: await pg.click('#dlDocx')
        d=await dl.value; R['docx']=d.suggested_filename
        await pg.click('#waPdf'); await pg.wait_for_timeout(400); R['wa']=await drawer(); await close()
        R['issued']=await ev("()=>(window.__wp12.S.settings.issued||[]).map(e=>e.kind+'|'+e.type+'|'+e.no)")
        await ev("()=>document.getElementById('gSecBox').open=true"); await pg.click('#gPreInt'); await pg.wait_for_timeout(200)
        await pg.select_option('#gtm','WPC'); await pg.wait_for_timeout(300); R['gen_no_wpc']=await pg.input_value('#gn')
        R['errors']=errs; await b.close()
    json.dump(R,open(outp,'w'),indent=1,ensure_ascii=False); print(outp,'keys',len(R),'errors',len(errs))
if __name__=='__main__': asyncio.run(main(*sys.argv[1:4]))
