// Generate report view and report building. Moved out of app.js in v0.12 without changes to behaviour.
import * as A from '../analysis.js';
import { esc } from '../charts.js';
import { getPhoto, getFull } from '../photos.js';
import { periodFor, defaultNo } from '../report.js';
import { buildModel, SECTIONS, SECTION_DEFAULTS } from '../model.js';
import { renderPdf } from '../render-pdf.js';
import { renderDocx } from '../render-docx.js';

export function makeGenerate(ctx){
  const { $, ISS, MS, QA, S, bounds, render, saveLS } = ctx;
// ------------------------------------------------------------------ report generator
function genPeriod(){ const g=S.gen; return periodFor(g.type,g.anchor,g.from,g.to); }
const genReports=()=>{ const t=S.gen.form.team||''; return t? S.reportsAll.filter(r=>r.team===t) : S.reports; };
function vGen(v){
  const g=S.gen; if(!g.anchor){ const b=bounds(); g.anchor=b.max; }
  if(!g.from){ const b=bounds(); g.to=b.max; g.from=A.addDays(b.max,-13)<b.min?b.min:A.addDays(b.max,-13); }
  const sig=S.settings.signoff, f=g.form;
  if(!f.sec) f.sec={...SECTION_DEFAULTS,...(S.settings.reportSec||{})};
  if(f.hideMissing==null) f.hideMissing=!!S.settings.reportHide;
  const teams=[...new Set(S.reportsAll.map(r=>r.team).filter(Boolean))].sort();
  if(f.team==null) f.team=S.settings.team||'';
  const per=genPeriod(); const key=g.type+per.from+per.to+f.team; if(!f.no||f.autoNo!==key){ f.no=defaultNo(g.type,per.from,per.to,f.team||(S.settings.ws&&S.settings.ws.team)||''); f.autoNo=key; }
  const rcount=genReports().filter(r=>r.date>=per.from&&r.date<=per.to).length;
  const ck=(k,l)=>`<label class="chk" style="display:flex;gap:6px;align-items:center;font-size:13px"><input type="checkbox" data-sec="${k}" ${f.sec[k]!==false?'checked':''}> ${esc(l)}</label>`;
  v.innerHTML=`<div class="card"><h2>Generate report</h2><div class="sub">Pick a weekly, monthly or custom period (from – to), choose which sections to include, review the photos, then build the report. <b>Build report</b> creates the A4 PDF directly (fixed margins, page numbers, full-resolution photos). Download it as PDF or Word, or send it by WhatsApp.</div>
   <div class="frm">
    <label class="fld">Report type<select id="gt"><option value="weekly" ${g.type==='weekly'?'selected':''}>Weekly (Mon–Sun)</option><option value="monthly" ${g.type==='monthly'?'selected':''}>Monthly</option><option value="custom" ${g.type==='custom'?'selected':''}>Custom period (from – to)</option></select></label>
    ${g.type==='custom'?`<label class="fld">From<input type="date" id="gf" value="${g.from}"></label><label class="fld">To<input type="date" id="gto" value="${g.to}"></label>`:`<label class="fld">${g.type==='weekly'?'Any date in the week':'Any date in the month'}<input type="date" id="ga" value="${g.anchor}"></label>`}
    <label class="fld">Period<input value="${A.fmtDate(per.from)} – ${A.fmtDate(per.to)}  (${rcount} reports)" disabled></label>
    ${teams.length>1?`<label class="fld">Team<select id="gtm"><option value="">All teams (combined, shown by team)</option>${teams.map(t=>`<option ${f.team===t?'selected':''}>${esc(t)}</option>`).join('')}</select></label>`:''}
    <label class="fld">Report no.<input id="gn" value="${esc(f.no)}"></label>
    <label class="fld">Report title (optional)<input id="gtl" value="${esc(f.title||'')}" placeholder="${g.type==='weekly'?'WEEKLY SITE PROGRESS REPORT':g.type==='monthly'?'MONTHLY SITE PROGRESS REPORT':'SITE PROGRESS REPORT'}"></label>
    <label class="fld">Photos per day (auto-select)<input type="number" id="gm" min="0" max="12" value="${f.maxPerDay??4}"></label>
   </div>
   <details class="card" style="margin-top:12px;padding:10px 12px" ${g.secOpen?'open':''} id="gSecBox"><summary style="cursor:pointer;font-weight:600">Sections to include (${SECTIONS.filter(([k])=>f.sec[k]!==false).length} of ${SECTIONS.length})</summary>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0"><button class="btn sm" id="gPreInt">Internal – everything</button><button class="btn sm" id="gPreExt">For SOR / contractor – no compliance, no sign-off</button><button class="btn sm" id="gPreBrief">Brief – summary, works and photos</button></div>
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:4px 14px">${SECTIONS.map(([k,l])=>ck(k,l)).join('')}</div>
    <div style="display:flex;gap:16px;flex-wrap:wrap;margin-top:8px">${ck('sign1','Sign-off: include “Checked by”')}${ck('sign2','Sign-off: include “Reviewed / approved by”')}</div>
    <label class="chk" style="display:flex;gap:6px;align-items:center;margin-top:10px;font-size:13px"><input type="checkbox" id="gHide" ${f.hideMissing?'checked':''}> <b>Hide days with no report</b>&nbsp;– no red “x”, no compliance figures; the matrix only lists people who submitted (for reports shared outside the team)</label>
    <div class="sub" style="margin-top:6px">Section choices are remembered for the next report in this browser.</div>
   </details>
   <div class="frm" style="margin-top:10px">
    <label class="fld" style="grid-column:1/-1">Matters for attention (appears in Summary)<textarea id="gx" rows="3">${esc(f.extra||'')}</textarea></label>
    <label class="fld" style="grid-column:1/-1">Planned works for next ${g.type==='weekly'?'week':g.type==='monthly'?'month':'period'}<textarea id="gp" rows="3">${esc(f.next||'')}</textarea></label>
    <label class="fld" style="grid-column:1/-1">Other remarks<textarea id="gr" rows="2">${esc(f.remarks||'')}</textarea></label>
   </div>
   <div class="frm" style="margin-top:10px">
    <label class="fld">Prepared by<input id="sp1" value="${esc(sig.preparedName||'')}"></label><label class="fld">Designation<input id="sp2" value="${esc(sig.preparedTitle||'')}"></label>
    <label class="fld">Checked by<input id="sc1" value="${esc(sig.checkedName||'')}"></label><label class="fld">Designation<input id="sc2" value="${esc(sig.checkedTitle||'')}"></label>
    <label class="fld">Reviewed / approved by<input id="sa1" value="${esc(sig.approvedName||'')}"></label><label class="fld">Designation<input id="sa2" value="${esc(sig.approvedTitle||'')}"></label>
   </div>
   <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap;align-items:center"><button class="btn" id="gPh">Choose photos…</button><button class="btn pri" id="gBuild">Build report</button><span id="gMsg" class="sub" style="margin:0"></span></div>
   <div id="gGrid"></div></div>`;
  const bind=(id,fn)=>{ const e=$(id); e.onchange=e.oninput=()=>fn(e.value); };
  const reset=()=>{ g.loaded=false; clearOut(); render(); };
  $('#gt').onchange=(e)=>{ g.type=e.target.value; reset(); };
  $('#ga')&&($('#ga').onchange=(e)=>{ g.anchor=e.target.value||g.anchor; reset(); });
  $('#gf')&&($('#gf').onchange=(e)=>{ g.from=e.target.value||g.from; reset(); });
  $('#gto')&&($('#gto').onchange=(e)=>{ g.to=e.target.value||g.to; reset(); });
  $('#gtm')&&($('#gtm').onchange=(e)=>{ f.team=e.target.value; reset(); });
  $('#gSecBox').ontoggle=(e)=>{ g.secOpen=e.target.open; };
  const keepSec=()=>{ S.settings.reportSec={...f.sec}; S.settings.reportHide=!!f.hideMissing; saveLS(); clearOut(); };
  v.querySelectorAll('[data-sec]').forEach(c=>c.onchange=()=>{ f.sec[c.dataset.sec]=c.checked; keepSec(); });
  $('#gHide').onchange=(e)=>{ f.hideMissing=e.target.checked; keepSec(); };
  const preset=(sec,hide)=>{ f.sec={...SECTION_DEFAULTS,sign1:true,sign2:true,...sec}; f.hideMissing=hide; keepSec(); g.secOpen=true; render(); };
  $('#gPreInt').onclick=()=>preset({},false);
  $('#gPreExt').onclick=()=>preset({sign:false,teams:true},true);
  $('#gPreBrief').onclick=()=>preset({reporting:false,teams:false,chainage:false,structures:false,weather:false,rain:false,rfi:false,weeks:false,remarks:false,sign:false},true);
  bind('#gn',x=>f.no=x); bind('#gtl',x=>f.title=x); bind('#gx',x=>f.extra=x); bind('#gp',x=>f.next=x); bind('#gr',x=>f.remarks=x); bind('#gm',x=>{f.maxPerDay=+x;g.loaded=false;});
  const sg=(id,k)=>bind(id,x=>{ sig[k]=x; saveLS(); }); sg('#sp1','preparedName');sg('#sp2','preparedTitle');sg('#sc1','checkedName');sg('#sc2','checkedTitle');sg('#sa1','approvedName');sg('#sa2','approvedTitle');
  $('#gPh').onclick=()=>choosePhotos(); $('#gBuild').onclick=build; 
  if(g.loaded && $('#gGrid')) drawGrid();
}
function candidates(per){
  const out=[]; const reps=genReports().filter(r=>r.date>=per.from&&r.date<=per.to);
  for(const r of reps) for(const it of r.items) if(it.photo) out.push({report:r,item:it,key:r.ref+'#'+it.no});
  return out.sort((a,b)=>a.report.date.localeCompare(b.report.date)||a.report.code.localeCompare(b.report.code)||a.item.no-b.item.no);
}
function autoSelect(cands,maxPerDay){
  const sel=new Set(); const byDay=new Map(); for(const c of cands) (byDay.get(c.report.date)||byDay.set(c.report.date,[]).get(c.report.date)).push(c);
  for(const list of byDay.values()){
    const seen=new Set(); const rank=list.slice().sort((a,b)=>(!!b.item.remarks-!!a.item.remarks)||(a.report.code.localeCompare(b.report.code))||a.item.no-b.item.no);
    const pick=[]; for(const c of rank){ const k=A.categorize(c.item.activity)+'|'+c.report.code; if(!seen.has(k)){ seen.add(k); pick.push(c); } }
    for(const c of rank) if(pick.length<maxPerDay && !pick.includes(c)) pick.push(c);
    pick.slice(0,maxPerDay).forEach(c=>sel.add(c.key));
  }
  return sel;
}
async function choosePhotos(){
  const g=S.gen, per=genPeriod(); g.cands=candidates(per);
  if(!g.loaded){ g.sel=autoSelect(g.cands,g.form.maxPerDay??4); g.loaded=true; }
  drawGrid(); await loadThumbs();
}
function drawGrid(){
  const g=S.gen; $('#gGrid').innerHTML=`<div class="sub" style="margin-top:14px">${g.cands.length} photos available · <b id="selN">${g.sel.size}</b> selected <button class="btn sm" id="selAll">Select all</button> <button class="btn sm" id="selNone">Clear</button></div><div class="progress" id="gprog"><i></i></div><div class="ph-grid">${g.cands.map(c=>`<div class="ph ${g.sel.has(c.key)?'sel':''}" data-k="${esc(c.key)}"><img alt="" data-k="${esc(c.key)}"><div class="cap"><b>${A.fmtShort(c.report.date)}</b> · ${esc(c.report.code)} #${c.item.no}<br>${esc(c.item.activity)}<br><span style="color:var(--muted)">${esc(c.item.location)}</span></div><label class="pick"><input type="checkbox" ${g.sel.has(c.key)?'checked':''}> Include</label></div>`).join('')}</div>`;
  $('#gGrid').querySelectorAll('.ph').forEach(el=>el.querySelector('input').onchange=(e)=>{ e.target.checked?g.sel.add(el.dataset.k):g.sel.delete(el.dataset.k); el.classList.toggle('sel',e.target.checked); $('#selN').textContent=g.sel.size; });
  $('#selAll').onclick=()=>{ g.cands.forEach(c=>g.sel.add(c.key)); drawGrid(); loadThumbs(); }; $('#selNone').onclick=()=>{ g.sel.clear(); drawGrid(); loadThumbs(); };
}
async function loadThumbs(){
  const g=S.gen; const imgs=[...document.querySelectorAll('#gGrid img[data-k]')]; let n=0;
  for(const img of imgs){ const c=g.cands.find(x=>x.key===img.dataset.k); if(!c) continue;
    try{ const u=await getPhoto(c.report,c.item); if(u) img.src=u; }catch(_){}
    n++; const p=$('#gprog i'); if(p) p.style.width=Math.round(100*n/imgs.length)+'%'; if(S.tab!=='gen') return; }
}
function genModel(){
  const g=S.gen, per=genPeriod();
  if(!g.loaded){ g.cands=candidates(per); g.sel=autoSelect(g.cands,g.form.maxPerDay??4); g.loaded=true; }
  const photos=g.cands.filter(c=>g.sel.has(c.key));
  return buildModel({type:g.type,from:per.from,to:per.to,all:g.form.team?S.reportsAll:S.reports,settings:S.settings,form:g.form,photos,rainRows:QA.rainRows(per.from,per.to,g.form.team)});
}
const opts=(msg)=>({getFull,onProgress:(t)=>{ msg.textContent=t; }});
function setOut(kind,res){ const g=S.gen; g.out=g.out||{}; if(g.out[kind]&&g.out[kind].url) URL.revokeObjectURL(g.out[kind].url); g.out[kind]={...res,url:URL.createObjectURL(res.blob)}; }
function saveBlob(o){ const a=document.createElement('a'); a.href=o.url; a.download=o.name; document.body.appendChild(a); a.click(); a.remove(); }
async function build(){
  const g=S.gen; const msg=$('#gMsg'); $('#gBuild').disabled=true;
  try{
    msg.textContent='Preparing report…'; const model=genModel(); g.model=model;
    const res=await renderPdf(model,opts(msg)); setOut('pdf',res);
    drawPreview(); msg.textContent=`Built ${res.pages} pages · ${(res.blob.size/1048576).toFixed(1)} MB`;
  }catch(e){ console.error(e); msg.textContent='Could not build the report: '+e.message; }
  $('#gBuild').disabled=false;
}
function drawPreview(){
  const g=S.gen, o=g.out&&g.out.pdf; const w=$('#paperWrap'); if(!o){ w.innerHTML=''; w.style.display='none'; return; }
  w.style.display='block';
  w.innerHTML=`<div class="card"><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><b>Report preview</b><span class="sp"></span><button class="btn pri" id="dlPdf">Download PDF</button><button class="btn" id="dlDocx">Download Word</button><button class="btn" id="opPdf">Open in new tab</button><button class="btn" id="waPdf">Send via WhatsApp…</button></div>
   <div class="sub" style="margin:6px 0">${esc(o.name)}</div><iframe class="pdfv" title="Report preview" src="${o.url}#view=FitH"></iframe><div class="sub" id="pvNote">If the preview stays blank in your browser, use “Open in new tab”.</div></div>`;
  $('#dlPdf').onclick=()=>{ saveBlob(o); ISS.record({kind:'Report',no:g.model.no||'',subject:g.model.title+' ('+g.model.period+')',type:'PDF'},{name:o.name,blob:o.blob}); }; $('#opPdf').onclick=()=>window.open(o.url,'_blank');
  $('#dlDocx').onclick=async(e)=>{ const b=e.target; b.disabled=true; b.textContent='Building Word…'; try{ if(!g.out.docx){ const res=await renderDocx(g.model,opts($('#pvNote'))); setOut('docx',res); } saveBlob(g.out.docx); ISS.record({kind:'Report',no:g.model.no||'',subject:g.model.title+' ('+g.model.period+')',type:'Word'},{name:g.out.docx.name,blob:g.out.docx.blob}); }catch(er){ console.error(er); $('#pvNote').textContent='Word export failed: '+er.message; } b.disabled=false; b.textContent='Download Word'; };
  $('#waPdf').onclick=()=>MS.compose({type:'Report',attach:[{name:o.name,blob:o.blob}],text:`${g.model.no} ${g.model.title}\n${g.model.period}`});
}
function clearOut(){ const g=S.gen; for(const k of Object.keys(g.out||{})) URL.revokeObjectURL(g.out[k].url); g.out=null; g.model=null; }

  return { vGen, opts, drawPreview };
}
