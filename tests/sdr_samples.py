"""SDR sample check: reads the SDR feed pack PDFs (each report PDF has a .json of its embedded record beside it and
images.csv lists every image with its role) and checks that SiteBoard reads every report, every item and the right photo.
usage (from run_all.py): await sdr_samples.main('/app', '/sdr', out_json)  - the folder must hold the PDFs, .json and images.csv
"""
import asyncio, os, json, csv
from playwright.async_api import async_playwright
import capture

async def main(app, sdr_url, outp):
    root=os.path.join(capture.BASE_DIR, sdr_url.strip('/'))
    files=sorted(f for f in os.listdir(root) if f.lower().endswith('.pdf'))
    imgs=[r for r in csv.DictReader(open(os.path.join(root,'images.csv')))] if os.path.exists(os.path.join(root,'images.csv')) else []
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(); errs=[]
        pg.on('pageerror',lambda e:errs.append(str(e)))
        for pat in ['**/fonts.*/**','**/tile.openstreetmap.org/**']: await pg.route(pat,lambda r:r.abort())
        await pg.goto(f'http://127.0.0.1:{capture.PORT}{app}/index.html'); await pg.wait_for_function('()=>window.__wp12')
        await pg.evaluate("""async ([u,files])=>{ const list=[]; for(const f of files){ const b=await (await fetch(u+'/'+f)).blob(); list.push(new File([b],f,{type:'application/pdf',lastModified:1})); } await window.__wp12.fromFiles(list); }""",[sdr_url,files])
        R=await pg.evaluate("""async (app)=>{ const S=window.__wp12.S; const ph=await import(app+'/js/photos.js'); const all=[];
          for(const r of S.allParsed){ const items=[]; for(const it of r.items){ let size=null; if(it.photo){ try{ const u=await ph.getPhoto(r,it); const im=await new Promise((res,rej)=>{const i=new Image(); i.onload=()=>res(i); i.onerror=rej; i.src=u;}); size=[im.naturalWidth,im.naturalHeight]; }catch(e){ size='ERR '+e.message; } }
              items.push({no:it.no,act:it.activity,status:it.status,pdate:it.pdate||'',photo:!!it.photo,size}); }
            all.push({file:r.file,ref:r.ref,rtype:r.rtype||'',rev:r.rev||0,warnings:r.warnings,items}); }
          return {errors:(S.errors||[]).map(e=>e.name+': '+e.error), others:(S.others||[]).map(e=>e.name+': '+e.kind), all, kept:S.reportsAll.map(r=>r.file)}; }""",app)
        await b.close()
    problems=[]
    for r in R['all']:
        jf=os.path.join(root,r['file'][:-4]+'.json')
        if not os.path.exists(jf): continue
        e=json.load(open(jf))['entry']
        if len(r['items'])!=len(e['photos']): problems.append(f"{r['file']}: {len(r['items'])} items vs {len(e['photos'])}")
        if (e.get('rtype') or '')!=r['rtype']: problems.append(f"{r['file']}: type {r['rtype']} vs {e.get('rtype')}")
        for it,ph in zip(r['items'],e['photos']):
            if it['act']!=ph['actEN'] or it['status']!=ph['status'] or it['pdate']!=ph['date']: problems.append(f"{r['file']} #{it['no']}: fields differ")
            exp=[i for i in imgs if i['file']==r['file'] and i['role']=='photo' and i['photo_no']==str(it['no'])]
            s=it['size']
            if not isinstance(s,list): problems.append(f"{r['file']} #{it['no']}: photo {s}"); continue
            if exp:
                ar=int(exp[0]['px_w'])/int(exp[0]['px_h'])
                if abs(ar-s[0]/s[1])/ar>0.03: problems.append(f"{r['file']} #{it['no']}: wrong image cut out")
        if r['warnings']: problems.append(f"{r['file']}: warnings {r['warnings']}")
    report_pdfs=[f for f in files if os.path.exists(os.path.join(root,f[:-4]+'.json'))]
    missing=[f for f in report_pdfs if f not in [r['file'] for r in R['all']]]
    if missing: problems.append('not read: '+', '.join(missing))
    if R['errors']: problems.append('errors: '+'; '.join(R['errors']))
    out={'reports':len(report_pdfs),'read':len(R['all']),'others':R['others'],'problems':problems,'page_errors':errs}
    json.dump({**out,'detail':R},open(outp,'w'),indent=1)
    return out
