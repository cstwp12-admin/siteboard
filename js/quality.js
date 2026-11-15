// Data quality score, reminder queue, rain-day register and photo checks (duplicates, wrong date / time).
// Everything is computed from the parsed reports; reviewer decisions (reminder state, rain-day status, "not a duplicate")
// are kept in the workspace settings and the rain-day register and reminders travel in siteboard-settings.json.
import * as A from './analysis.js';
import { esc } from './charts.js';
import { getPhoto } from './photos.js';

const RAIN_TXT=/rain|shower|thunder|drizzle|storm|wet|flood|ponding/i;
const SUSPEND=/suspend|no works?|site idle|idle|stop(ped)? work|works? stopped/i;
export const RAIN_ST=[['','Not reviewed'],['full','Rain day (full)'],['half','Rain day (half)'],['none','Not affected']];
const stLabel=(k)=>(RAIN_ST.find(x=>x[0]===k)||RAIN_ST[0])[1];
// photo date check: ref of a period report ends -P<yyyymmdd>-n
const isPeriod=(r)=>/-P\d{8}-\d+$/.test(r.ref||'');
const hhmm=(t)=>{ const m=String(t||'').match(/(\d{1,2})[:.](\d{2})/); return m? +m[1]*60+ +m[2] : null; };

// ---- checks ----------------------------------------------------------------------------------------------------
// Each check returns [applicable, passed] counts for a report. Weight = importance in the score.
export const CHECKS=[
  {id:'photo', w:2, l:'Photo attached to each item', run:(r)=>cnt(r.items,()=>true,it=>!!it.photo), tip:(n)=>`${n} item(s) without a photo`},
  {id:'ch',    w:2, l:'Chainage given', run:(r)=>cnt(r.items,it=>!it.place,it=>it.ch1!=null), tip:(n)=>`${n} item(s) without chainage`},
  {id:'act',   w:1, l:'Activity from the SDR list', run:(r)=>cnt(r.items,()=>true,it=>!!it.activity&&A.categorize(it.activity)!=='Other'), tip:(n)=>`${n} item(s) with an unlisted or blank activity`},
  {id:'status',w:1, l:'Status given', run:(r)=>cnt(r.items,()=>true,it=>!!String(it.status||'').trim()), tip:(n)=>`${n} item(s) without status`},
  {id:'obsRem',w:1, l:'Observations have remarks', run:(r)=>cnt(r.items,it=>/observ/i.test(it.status||''),it=>!!String(it.remarks||'').trim()), tip:(n)=>`${n} observation(s) without remarks`},
  {id:'gps',   w:1, l:'GPS position on photos', run:(r)=>r.source==='embedded'?cnt(r.items,it=>!!it.photo&&!it.place,it=>!!it.gps):[0,0], tip:(n)=>`${n} photo(s) without GPS`},
  {id:'pdate', w:2, l:'Photo taken on the report date', run:(r)=>isPeriod(r)?[0,0]:cnt(r.items,it=>!!it.pdate,it=>it.pdate===r.date), tip:(n)=>`${n} photo(s) taken on another date`},
  {id:'weather',w:1,l:'Weather recorded', run:(r)=>[1, r.weatherAM||r.weatherPM?1:0], tip:()=>'No weather recorded'},
  {id:'late',  w:1, l:'Report file dated within 3 days', run:(r)=>{ if(!r.mtime||isPeriod(r)) return [0,0]; const d=A.iso(new Date(r.mtime)); return [1, A.dateRange(r.date,d).length<=4?1:0]; }, tip:()=>'Report file dated more than 3 days after the work date (late, or the file was copied later)'},
  {id:'parse', w:1, l:'Report read without warnings', run:(r)=>[1,(r.warnings||[]).length?0:1], tip:()=>'Parsing warning(s) – check the report layout'}];
function cnt(items,app,ok){ let a=0,p=0; for(const it of items||[]) if(app(it)){ a++; if(ok(it)) p++; } return [a,p]; }

export function scoreReport(r){
  let W=0,P=0; const issues=[], detail={};
  for(const c of CHECKS){ const [a,p]=c.run(r); if(!a) continue; W+=c.w; P+=c.w*p/a; detail[c.id]=[a,p]; if(p<a) issues.push({id:c.id,n:a-p,x:c.tip(a-p)}); }
  return { score: W? Math.round(100*P/W) : 100, issues, detail };
}

export function makeQuality(ctx){
  const { S, $, render, saveLS, refLink, wireCommon, resolveRange, drawer, MS, openReport } = ctx;
  const memo=new Map(); // ref -> score (reports are immutable once parsed)
  const sc=(r)=>{ const k=r.ref+'|'+r.mtime+'|'+(r.items||[]).length; if(!memo.has(k)) memo.set(k,scoreReport(r)); return memo.get(k); };
  const st=()=>(S.settings.reminders=S.settings.reminders||{});
  const QS=S.qa=S.qa||{show:'open', dup:null, scanning:false};
  const inRange=()=>{ const {from,to}=resolveRange(); return S.reports.filter(r=>r.date>=from&&r.date<=to); };
  const band=(s)=>s>=90?'ok':s>=75?'':'bad';

  // ---- photo checks ------------------------------------------------------------------------------------------
  function photoIssues(reps){
    const out=[];
    for(const r of reps) for(const it of r.items){ if(!it.photo) continue;
      if(it.pdate&&!isPeriod(r)&&it.pdate!==r.date) out.push({r,it,kind:'date',x:`Photo taken ${A.fmtShort(it.pdate)}, report dated ${A.fmtShort(r.date)}`});
      const m=hhmm(it.time); if(m!=null&&(m<6*60||m>20*60)) out.push({r,it,kind:'time',x:`Photo time ${it.time} is outside 06:00–20:00`}); }
    // same photo file used in more than one item (embedded file names)
    const byFile=new Map(); for(const r of reps) for(const it of r.items) if(it.photo&&it.file){ const k=it.file.toLowerCase(); (byFile.get(k)||byFile.set(k,[]).get(k)).push({r,it}); }
    for(const g of byFile.values()) if(g.length>1) for(const x of g.slice(1)) out.push({...x,kind:'file',x:`Same photo file as ${g[0].r.ref} #${g[0].it.no} (${x.it.file})`});
    return out;
  }
  // perceptual (difference) hash of the thumbnail: 8x8 = 64 bits as 16 hex characters
  async function dhash(r,it){
    const H=(S.settings.phash=S.settings.phash||{}); const k=r.ref+'#'+it.no; if(H[k]) return H[k];
    const url=await getPhoto(r,it); if(!url) return null;
    const im=await new Promise((res,rej)=>{ const i=new Image(); i.onload=()=>res(i); i.onerror=rej; i.src=url; });
    const c=document.createElement('canvas'); c.width=9; c.height=8; const g=c.getContext('2d',{willReadFrequently:true}); g.drawImage(im,0,0,9,8);
    const d=g.getImageData(0,0,9,8).data; let bits=''; for(let y=0;y<8;y++) for(let x=0;x<8;x++){ const i=(y*9+x)*4, j=i+4; const a=d[i]*.3+d[i+1]*.59+d[i+2]*.11, b=d[j]*.3+d[j+1]*.59+d[j+2]*.11; bits+=a>b?'1':'0'; }
    let hex=''; for(let i=0;i<64;i+=4) hex+=parseInt(bits.slice(i,i+4),2).toString(16); H[k]=hex; return hex;
  }
  const ham=(a,b)=>{ let n=0; for(let i=0;i<16;i++){ let x=parseInt(a[i],16)^parseInt(b[i],16); while(x){ n+=x&1; x>>=1; } } return n; };
  async function scanDuplicates(reps,onP){
    const list=[]; for(const r of reps) for(const it of r.items) if(it.photo) list.push({r,it});
    let i=0; for(const x of list){ try{ x.h=await dhash(x.r,x.it); }catch(_){ x.h=null; } onP(++i,list.length); if(S.tab!=='qa') break; }
    saveLS(); const ok=list.filter(x=>x.h); const pairs=[]; const notDup=S.settings.notDup||{};
    for(let a=0;a<ok.length;a++) for(let b=a+1;b<ok.length;b++){ const d=ham(ok[a].h,ok[b].h); if(d<=4){ const k=[ok[a].r.ref+'#'+ok[a].it.no,ok[b].r.ref+'#'+ok[b].it.no].sort().join('='); if(!notDup[k]) pairs.push({a:ok[a],b:ok[b],d,k}); } }
    return pairs.sort((x,y)=>x.d-y.d).slice(0,200);
  }

  // ---- reminders ---------------------------------------------------------------------------------------------
  function reminders(){
    const {from,to}=resolveRange(); const reps=inRange(); const today=A.iso(new Date()); const out=[];
    const mx=A.matrix(reps,A.dateRange(from,to>today?today:to),S.settings,today);
    for(const row of mx.rows) for(const c of row.cells){ if(!c.rs.length&&row.p.expected&&c.work&&c.past&&!c.ex&&c.d<today)
      out.push({key:`m|${row.p.code}|${c.d}`,code:row.p.code,name:row.p.name,kind:'No report',date:c.d,x:`No site daily photo report for ${A.fmtDate(c.d,true)}`}); }
    for(const r of reps){ const q=sc(r); if(q.score<80) out.push({key:'q|'+r.ref,code:r.code,name:r.reporter,kind:'Report quality',date:r.date,ref:r.ref,x:`${r.ref} scored ${q.score}%: ${q.issues.map(i=>i.x).join('; ')}`}); }
    for(const p of photoIssues(reps)) out.push({key:`p|${p.kind}|${p.r.ref}#${p.it.no}`,code:p.r.code,name:p.r.reporter,kind:p.kind==='file'?'Duplicate photo':'Photo date / time',date:p.r.date,ref:p.r.ref,x:`${p.r.ref} #${p.it.no} ${p.it.activity||''}: ${p.x}`});
    for(const d of (QS.dup||[])) out.push({key:'d|'+d.k,code:d.b.r.code,name:d.b.r.reporter,kind:'Duplicate photo',date:d.b.r.date,ref:d.b.r.ref,x:`${d.b.r.ref} #${d.b.it.no} looks the same as ${d.a.r.ref} #${d.a.it.no}`});
    const R=st(); for(const o of out){ const s=R[o.key]; o.st=s?s.st:'open'; o.t=s?s.t:0; }
    return out.sort((a,b)=>b.date.localeCompare(a.date)||a.code.localeCompare(b.code));
  }
  function setRem(keys,state){ const R=st(); for(const k of keys){ if(state==='open') R[k]={st:'open',t:Date.now()}; else R[k]={st:state,t:Date.now()}; } saveLS(); render(); }
  function composeFor(code,items){
    const n=items[0].name||code; const body=`Dear ${n},\n\nPlease attend to the following on your site daily photo reports:\n`+items.map((o,i)=>`${i+1}. ${o.x}`).join('\n')+`\n\nPlease submit or correct them as soon as possible. Thank you.`;
    MS.compose({title:`Reminder to ${n}`,type:'Action needed',body});
    setRem(items.map(o=>o.key),'sent');
  }

  // ---- rain-day register ---------------------------------------------------------------------------------------
  function rainRows(from,to,team){
    const reps=(team?S.reportsAll.filter(r=>r.team===team):S.reports).filter(r=>r.date>=from&&r.date<=to);
    const by=new Map(); for(const r of reps){ (by.get(r.date)||by.set(r.date,[]).get(r.date)).push(r); }
    const RD=S.settings.rainDays||{}; for(const d of Object.keys(RD)) if(d>=from&&d<=to&&!by.has(d)) by.set(d,[]);
    return [...by.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([date,rs])=>{
      const am=[...new Set(rs.map(r=>r.weatherAM).filter(Boolean))], pm=[...new Set(rs.map(r=>r.weatherPM).filter(Boolean))];
      const items=rs.flatMap(r=>r.items); const susp=items.filter(it=>SUSPEND.test(it.activity||'')||A.categorize(it.activity||'')==='No site activity');
      const wetObs=items.filter(it=>RAIN_TXT.test((it.activity||'')+' '+(it.remarks||'')));
      const rain=am.concat(pm).some(w=>RAIN_TXT.test(w))||wetObs.length>0;
      const zones=[...new Set(rs.map(r=>r.zoneLabel).filter(Boolean))];
      const e=RD[date]||{};
      return {date,rain,am:am.join(' / '),pm:pm.join(' / '),wx:[am.length?'AM '+am.join('/'):'',pm.length?'PM '+pm.join('/'):''].filter(Boolean).join(', ')||(rs.length?'Not recorded':'No reports'),
        affected:susp.length?`Works suspended / idle (${susp.length} item${susp.length>1?'s':''})`:wetObs.length?`Wet condition noted (${wetObs.length})`:rs.length?'Works continued':'',
        reports:rs.length,people:[...new Set(rs.map(r=>r.code))].join(', '),zones:zones.join(', '),st:e.st||'',stLabel:stLabel(e.st||''),note:e.note||'',by:e.by||''};
    });
  }
  function vRain(v){
    const {from,to}=resolveRange(); const team=S.settings.team||''; const rows=rainRows(from,to,team); const show=QS.rainAll?rows:rows.filter(r=>r.rain||r.st);
    const months=new Map(); for(const r of rows){ const m=r.date.slice(0,7); const o=months.get(m)||{m,rain:0,full:0,half:0,rev:0,days:0}; o.days++; if(r.rain) o.rain++; if(r.st==='full') o.full++; if(r.st==='half') o.half++; if(r.st) o.rev++; months.set(m,o); }
    const toReview=rows.filter(r=>r.rain&&!r.st).length;
    v.innerHTML=`<div class="grid g6">${kpi('Days with rain recorded',rows.filter(r=>r.rain).length,'from AM/PM weather and wet-condition items')}${kpi('Confirmed full rain days',rows.filter(r=>r.st==='full').length,'reviewed')}${kpi('Confirmed half days',rows.filter(r=>r.st==='half').length,'reviewed')}${kpi('Waiting for review',toReview,toReview?'set a status below':'all reviewed')}</div>
    <div class="card" style="margin-top:12px"><h2>Rain-day register</h2><div class="sub">Built from the weather and activities in the reports${team?' (team '+esc(team)+')':''}. Confirm each day as a full or half rain day, or not affected, for EOT and progress records. Decisions are shared through the settings file (Settings → Save shared settings).</div>
     <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:8px 0"><label class="chk"><input type="checkbox" id="rnAll" ${QS.rainAll?'checked':''}> Show all reported days</label><span class="sp"></span><button class="btn sm" id="rnCsv">Download CSV</button><button class="btn sm" id="rnAdd">Add a day…</button></div>
     <div style="overflow:auto"><table class="t"><thead><tr><th>Date</th><th>AM</th><th>PM</th><th>Works</th><th>Zones</th><th>By</th><th>Status</th><th>Note</th></tr></thead><tbody>${show.map(r=>`<tr class="${r.rain&&!r.st?'warnrow':''}"><td><b>${esc(A.fmtDate(r.date,true))}</b></td><td>${esc(r.am)||'–'}</td><td>${esc(r.pm)||'–'}</td><td>${esc(r.affected)||'–'}</td><td>${esc(r.zones)||'–'}</td><td>${esc(r.people)||'–'}</td>
      <td><select data-rd="${r.date}">${RAIN_ST.map(([k,l])=>`<option value="${k}" ${r.st===k?'selected':''}>${l}</option>`).join('')}</select></td><td><input data-rn="${r.date}" value="${esc(r.note)}" placeholder="e.g. heavy rain 2–5 pm" style="min-width:160px"></td></tr>`).join('')||'<tr><td colspan="8" class="sub">No rain recorded in this period.</td></tr>'}</tbody></table></div></div>
    <div class="card" style="margin-top:12px"><h2>Monthly summary</h2><table class="t"><thead><tr><th>Month</th><th class="num">Days reported</th><th class="num">Rain recorded</th><th class="num">Full rain days</th><th class="num">Half days</th><th class="num">Reviewed</th></tr></thead><tbody>${[...months.values()].map(o=>`<tr><td>${esc(A.MON?A.MON[+o.m.slice(5)-1]+' '+o.m.slice(0,4):o.m)}</td><td class="num">${o.days}</td><td class="num">${o.rain}</td><td class="num">${o.full}</td><td class="num">${o.half}</td><td class="num">${o.rev}</td></tr>`).join('')}</tbody></table></div>`;
    const RD=()=>(S.settings.rainDays=S.settings.rainDays||{});
    v.querySelectorAll('[data-rd]').forEach(s=>s.onchange=()=>{ const d=s.dataset.rd; RD()[d]={...(RD()[d]||{}),st:s.value,t:Date.now(),by:me()}; saveLS(); render(); });
    v.querySelectorAll('[data-rn]').forEach(i=>i.onchange=()=>{ const d=i.dataset.rn; RD()[d]={...(RD()[d]||{}),note:i.value,t:Date.now(),by:me()}; saveLS(); });
    $('#rnAll').onchange=(e)=>{ QS.rainAll=e.target.checked; render(); };
    $('#rnAdd').onclick=()=>{ const d=prompt('Date to add to the register (YYYY-MM-DD)',A.iso(new Date())); if(d&&/^\d{4}-\d{2}-\d{2}$/.test(d)){ RD()[d]={...(RD()[d]||{}),st:'full',t:Date.now(),by:me()}; saveLS(); render(); } };
    $('#rnCsv').onclick=()=>csv(`Rain-day register ${from} to ${to}.csv`,[['Date','AM','PM','Rain recorded','Works','Zones','Reported by','Status','Note'],...rows.filter(r=>r.rain||r.st).map(r=>[r.date,r.am,r.pm,r.rain?'Yes':'No',r.affected,r.zones,r.people,r.stLabel,r.note])]);
  }
  const me=()=>{ try{ return (JSON.parse(localStorage.getItem('wp12dash.profile'))||{}).name||''; }catch(_){ return ''; } };
  function csv(name,rows){ const t=rows.map(r=>r.map(x=>{ const s=String(x??''); return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s; }).join(',')).join('\r\n');
    const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob(['﻿'+t],{type:'text/csv'})); a.download=name; document.body.appendChild(a); a.click(); a.remove(); }
  const kpi=(l,v,n,cls='')=>`<div class="card kpi ${cls}"><div class="l">${l}</div><div class="v">${v}</div><div class="n">${n}</div></div>`;

  // ---- data quality view -------------------------------------------------------------------------------------
  function vQuality(v){
    const reps=inRange(); const q=reps.map(r=>({r,...sc(r)})); const avg=q.length?Math.round(q.reduce((a,x)=>a+x.score,0)/q.length):null;
    const rem=reminders(); const open=rem.filter(o=>o.st==='open'); const pi=photoIssues(reps);
    const people=new Map(); for(const x of q){ const p=people.get(x.r.code)||{code:x.r.code,name:x.r.reporter,team:x.r.team,n:0,s:0,iss:new Map()}; p.n++; p.s+=x.score; for(const i of x.issues) p.iss.set(i.id,(p.iss.get(i.id)||0)+i.n); people.set(x.r.code,p); }
    const CL=Object.fromEntries(CHECKS.map(c=>[c.id,c.l]));
    const remShown=rem.filter(o=>QS.show==='all'||o.st===QS.show);
    const byP=new Map(); for(const o of remShown){ (byP.get(o.code)||byP.set(o.code,[]).get(o.code)).push(o); }
    v.innerHTML=`<div class="grid g6">${kpi('Average quality score',avg==null?'–':avg+'%',`${reps.length} reports in period`,avg==null?'':band(avg))}${kpi('Reports below 80%',q.filter(x=>x.score<80).length,'need attention')}${kpi('Open reminders',open.length,`${rem.filter(o=>o.st==='sent').length} sent · ${rem.filter(o=>o.st==='done').length} done`)}${kpi('Photo checks',pi.length+(QS.dup?QS.dup.length:0),QS.dup?'date/time, same file, look-alike':'date/time and same file')}</div>
    <div class="card" style="margin-top:12px"><h2>Reminder queue</h2><div class="sub">Missing reports for expected personnel, reports scoring below 80%, and photo issues in the selected period. <b>Remind</b> drafts one WhatsApp message per person and marks the items as sent.</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">${[['open','Open'],['sent','Sent'],['done','Done'],['snooze','Ignored'],['all','All']].map(([k,l])=>`<button class="btn sm ${QS.show===k?'pri':''}" data-show="${k}">${l} (${k==='all'?rem.length:rem.filter(o=>o.st===k).length})</button>`).join('')}</div>
      ${byP.size?[...byP.entries()].map(([code,items])=>`<div class="card" style="margin:8px 0;padding:10px"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b>${esc(items[0].name||code)}</b><span class="badge">${esc(code)}</span><span class="sub" style="margin:0">${items.length} item(s)</span><span class="sp"></span>
        <button class="btn sm pri" data-rem="${esc(code)}">Remind…</button><button class="btn sm" data-done="${esc(code)}">Mark done</button><button class="btn sm" data-ign="${esc(code)}">Ignore</button>${QS.show!=='open'?`<button class="btn sm" data-reo="${esc(code)}">Reopen</button>`:''}</div>
        <ul style="margin:6px 0 0 18px;padding:0">${items.slice(0,25).map(o=>`<li style="margin:2px 0"><span class="badge">${esc(o.kind)}</span> ${o.ref?`<span class="lnk" data-ref="${esc(o.ref)}">${esc(o.x)}</span>`:esc(o.x)}${o.st!=='open'?` <span class="sub">(${o.st}${o.t?' '+new Date(o.t).toLocaleDateString('en-GB'):''})</span>`:''}</li>`).join('')}${items.length>25?`<li class="sub">… ${items.length-25} more</li>`:''}</ul></div>`).join(''):'<p class="sub">Nothing in this list for the selected period.</p>'}</div>
    <div class="card" style="margin-top:12px"><h2>Quality by person</h2><div class="sub">Score = weighted share of checks passed: ${CHECKS.map(c=>esc(c.l.toLowerCase())).join(', ')}. Checks that do not apply (e.g. GPS on older reports) are left out.</div>
      <div style="overflow:auto"><table class="t"><thead><tr><th>Person</th><th>Team</th><th class="num">Reports</th><th class="num">Average score</th><th>Most frequent issues</th></tr></thead><tbody>${[...people.values()].sort((a,b)=>a.s/a.n-b.s/b.n).map(p=>{ const s=Math.round(p.s/p.n); return `<tr><td><b>${esc(p.name)}</b> <span class="badge">${esc(p.code)}</span></td><td>${esc(p.team||'')}</td><td class="num">${p.n}</td><td class="num"><span class="qs ${band(s)}">${s}%</span></td><td>${[...p.iss.entries()].sort((a,b)=>b[1]-a[1]).slice(0,3).map(([k,n])=>`${esc(CL[k])} (${n})`).join('; ')||'–'}</td></tr>`; }).join('')}</tbody></table></div></div>
    <div class="card" style="margin-top:12px"><h2>Reports with issues</h2><div style="overflow:auto;max-height:480px"><table class="t"><thead><tr><th>Date</th><th>Report</th><th>By</th><th class="num">Score</th><th>Issues</th></tr></thead><tbody>${q.filter(x=>x.issues.length).sort((a,b)=>a.score-b.score||b.r.date.localeCompare(a.r.date)).slice(0,300).map(x=>`<tr><td>${A.fmtShort(x.r.date)}</td><td>${refLink(x.r)}</td><td>${esc(x.r.code)}</td><td class="num"><span class="qs ${band(x.score)}">${x.score}%</span></td><td>${x.issues.map(i=>esc(i.x)).join('<br>')}</td></tr>`).join('')||'<tr><td colspan="5" class="sub">No issues found.</td></tr>'}</tbody></table></div></div>
    <div class="card" style="margin-top:12px"><h2>Photo checks</h2><div class="sub">Photos taken on another date than the report (from the photo data in reports made with SDR v1.2.6 or later), photo times outside 06:00–20:00, the same photo file used twice, and look-alike photos (image comparison, run on request).</div>
      <table class="t"><thead><tr><th>Report</th><th>Item</th><th>Check</th></tr></thead><tbody>${pi.slice(0,200).map(p=>`<tr><td>${refLink(p.r)}</td><td>#${p.it.no} ${esc(p.it.activity||'')}</td><td>${esc(p.x)}</td></tr>`).join('')||'<tr><td colspan="3" class="sub">No date, time or file issues.</td></tr>'}</tbody></table>
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:12px"><button class="btn ${QS.dup?'':'pri'}" id="qDup">${QS.dup?'Scan again':'Find look-alike photos'}</button><span class="sub" id="qDupMsg" style="margin:0">${QS.dup?`${QS.dup.length} possible duplicate pair(s) in ${reps.length} reports`:'Compares every photo in the period; the first run reads the photos and may take a while.'}</span></div>
      <div class="progress" id="qprog" style="${QS.scanning?'':'display:none'}"><i></i></div>
      <div id="qPairs">${(QS.dup||[]).slice(0,60).map((d,i)=>`<div class="card" style="margin:8px 0;padding:8px;display:flex;gap:10px;flex-wrap:wrap;align-items:center"><div class="ph" style="width:200px"><img data-pa="${i}" alt=""><div class="cap">${esc(d.a.r.ref)} #${d.a.it.no}<br>${esc(d.a.it.activity||'')}</div></div><div class="ph" style="width:200px"><img data-pb="${i}" alt=""><div class="cap">${esc(d.b.r.ref)} #${d.b.it.no}<br>${esc(d.b.it.activity||'')}</div></div><div><div class="sub">Difference ${d.d}/64 ${d.d===0?'(identical)':''}</div><button class="btn sm" data-nd="${i}">Not a duplicate</button></div></div>`).join('')}</div></div>`;
    wireCommon(v);
    v.querySelectorAll('[data-show]').forEach(b=>b.onclick=()=>{ QS.show=b.dataset.show; render(); });
    const items=(code)=>byP.get(code)||[];
    v.querySelectorAll('[data-rem]').forEach(b=>b.onclick=()=>composeFor(b.dataset.rem,items(b.dataset.rem)));
    v.querySelectorAll('[data-done]').forEach(b=>b.onclick=()=>setRem(items(b.dataset.done).map(o=>o.key),'done'));
    v.querySelectorAll('[data-ign]').forEach(b=>b.onclick=()=>setRem(items(b.dataset.ign).map(o=>o.key),'snooze'));
    v.querySelectorAll('[data-reo]').forEach(b=>b.onclick=()=>setRem(items(b.dataset.reo).map(o=>o.key),'open'));
    v.querySelectorAll('[data-nd]').forEach(b=>b.onclick=()=>{ const d=QS.dup[+b.dataset.nd]; S.settings.notDup=S.settings.notDup||{}; S.settings.notDup[d.k]=1; QS.dup=QS.dup.filter(x=>x!==d); saveLS(); render(); });
    (QS.dup||[]).slice(0,60).forEach((d,i)=>{ const a=v.querySelector(`[data-pa="${i}"]`), b=v.querySelector(`[data-pb="${i}"]`); getPhoto(d.a.r,d.a.it).then(u=>{ if(u&&a) a.src=u; }).catch(()=>{}); getPhoto(d.b.r,d.b.it).then(u=>{ if(u&&b) b.src=u; }).catch(()=>{}); });
    $('#qDup').onclick=async()=>{ if(QS.scanning) return; QS.scanning=true; const pg=$('#qprog'); pg.style.display=''; $('#qDup').disabled=true;
      try{ QS.dup=await scanDuplicates(reps,(d,t)=>{ const i=$('#qprog i'); if(i) i.style.width=Math.round(100*d/t)+'%'; const m=$('#qDupMsg'); if(m) m.textContent=`Reading photos… ${d}/${t}`; }); }
      finally{ QS.scanning=false; } if(S.tab==='qa') render(); };
  }
  // compact figure for Today / Overview
  function summary(reps){ const q=reps.map(r=>sc(r).score); return { avg:q.length?Math.round(q.reduce((a,b)=>a+b,0)/q.length):null, low:q.filter(s=>s<80).length, open:reminders().filter(o=>o.st==='open').length }; }
  return { vQuality, vRain, rainRows, scoreReport:sc, reminders, summary, photoIssues };
}
