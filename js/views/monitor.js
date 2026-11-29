// Overview and Submissions views. Moved out of app.js in v0.12 without changes to behaviour.
import { CAT_ORDER, DEFAULTS } from '../config.js';
import * as A from '../analysis.js';
import { esc, catColor, legend, hbar, dayColumns, strip } from '../charts.js';

export function makeMonitor(ctx){
  const { $, F, MP, S, SN, closeDrawer, drawer, inRange, kpi, openList, pct, refLink, render, resolveRange, saveLS, today } = ctx;
function vOverview(v){
  const reps=inRange(), allRows=A.flatten(reps), rows=A.works(allRows), {from,to}=resolveRange();
  const t=today(); const toE=to>t?t:to; const days=A.dateRange(from,to);
  const mx=A.matrix(reps,days,S.settings,t);
  const wx=A.weatherDays(reps); const rain=wx.filter(w=>w.rain).length;
  const bins=A.binsFor(rows); const rfi=A.rfiList(rows);
  const wdays=days.filter(d=>A.isWorkDay(d,S.settings)&&d<=t);
  const covered=new Set(reps.map(r=>r.date)); const wc=wdays.filter(d=>covered.has(d)).length;
  const dayData=new Map(); for(const r of rows){ const d=dayData.get(r.date)||{}; d[r.cat]=(d[r.cat]||0)+1; dayData.set(r.date,d); }
  const used=CAT_ORDER.filter(c=>rows.some(r=>r.cat===c));
  // alerts
  let alerts=''; const ydays=[t, A.addDays(t,-1)].filter(d=>A.isWorkDay(d,S.settings));
  const latest=A.matrix(S.reports.filter(r=>ydays.includes(r.date)),ydays,S.settings,t);
  const missing=[]; for(const row of latest.rows) for(const c of row.cells) if(row.p.expected&&c.work&&c.past&&!c.rs.length&&!c.ex&&c.d<t) missing.push(`${row.p.name} (${A.fmtShort(c.d)})`);
  if(missing.length) alerts+=`<div class="alert warn"><b>No report yet:</b> ${esc(missing.join(', '))}</div>`;
  const warns=reps.filter(r=>r.warnings.length); if(warns.length||S.errors.length) alerts+=`<div class="alert bad">${S.errors.length?S.errors.length+' file(s) could not be read. ':''}${warns.length?warns.length+' report(s) have parsing warnings. ':''}<span class="lnk" onclick="document.querySelector('[data-t=reports]').click()">Review in “Report files”</span></div>`;
  const recent=reps.slice().sort((a,b)=>b.mtime-a.mtime).slice(0,8);
  v.innerHTML=`${alerts}<div style="margin-bottom:10px"><button class="btn pri" id="bShareOv">Share / save overview…</button></div>
  <div class="grid g6">
   ${kpi('Reports received',reps.length,`${new Set(reps.map(r=>r.code)).size} personnel`)}
   ${kpi('Work items photographed',rows.length,`${new Set(rows.map(r=>r.act.toLowerCase())).size} distinct activities`)}
   ${kpi('Reporting compliance',pct(mx.rate),mx.exp?`${mx.got} of ${mx.exp} expected daily reports`:'no expected reports',mx.rate==null?'':mx.rate>=.9?'good':mx.rate>=.7?'warn':'bad')}
   ${kpi('Days covered',`${wc}<span style="font-size:16px;color:var(--muted)"> / ${wdays.length}</span>`,'working days with ≥1 report')}
   ${kpi('Alignment covered',(A.coveredLength(bins)/1000).toFixed(1)+' km',`of 14.81 km (100 m bins)`)}
   ${kpi('Rain days',rain,`${rfi.length} RFI referenced`)}
  </div>
  <div class="grid g2" style="margin-top:12px">
   <div class="card" style="grid-column:1/-1"><h2>Work items photographed per day</h2><div class="sub">By activity category</div>${dayColumns(days,dayData,used,{w:1100,h:210})}${legend(used)}</div>
   <div class="card"><h2>By category</h2><div class="sub">Work items in period</div>${hbar(A.count(rows,r=>r.cat).map(([c,n])=>({label:c,value:n,color:catColor(c)})),{w:420,labelW:150})}</div>
   <div class="card"><h2>Latest files received</h2><div class="sub">By file date</div><table class="t"><thead><tr><th>Report</th><th>Reporter</th><th class="num">Items</th></tr></thead><tbody>${recent.map(r=>`<tr><td>${refLink(r)}<br><span class="badge">${A.fmtShort(r.date)}</span></td><td>${esc(r.reporter)} <span class="badge">${esc(r.role)}</span></td><td class="num">${r.items.length}</td></tr>`).join('')}</tbody></table></div>
   <div class="card" style="grid-column:1/-1"><h2>Where works were photographed</h2><div class="sub">CH 62+700 – 77+508 · dominant category per 100 m</div>${strip(bins,{w:1100})}</div>
  </div>`;
   $('#bShareOv').onclick=()=>SN.open('overview');
}

function vSubs(v){
  const {from,to}=resolveRange(); const reps=inRange(); const t=today();
  let days=A.dateRange(from,to); let note='';
  if(days.length>62){ days=days.slice(-62); note=' (showing last 62 days)'; }
  const mx=A.matrix(S.reports.filter(r=>r.date>=days[0]&&r.date<=days.at(-1)),days,S.settings,t);
  v.innerHTML=`<div class="card"><h2>Submission matrix${note}</h2><div class="sub">One row per person, one column per day. Click a day heading to mark it as a non-working day (holiday / rain stop). Click a red ✕ to mark that person's day as <b>no report needed</b> (office work, leave, off site…); it is then not counted against compliance. Tick “expected” for people who must report every working day. Overall compliance: <b>${pct(mx.rate)}</b></div><div style="margin:0 0 10px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="bMiss">Reminder message…</button><button class="btn pri" id="bShareMx">Share / save matrix…</button><button class="btn" id="bShareMxMap">Share matrix + map…</button></div>
  <div class="scroll"><table class="mx"><thead><tr><th class="who">Personnel</th>${days.map(d=>`<th data-d="${d}" class="${A.isWorkDay(d,S.settings)?'':'off'}" title="${A.fmtDate(d,true)}">${A.fromIso(d).getDate()}<br><span style="font-size:10px">${A.DOW[A.dow(d)].slice(0,2)}</span></th>`).join('')}<th style="cursor:default">Done</th></tr></thead>
  <tbody>${mx.rows.map(r=>`<tr><td class="who"><label><input type="checkbox" data-exp="${esc(r.p.code)}" ${r.p.expected?'checked':''} title="Expected to report every working day"> <b>${esc(r.p.name)}</b></label> <span class="badge">${esc(r.p.role||r.p.code)}</span></td>
   ${r.cells.map(c=>{ const n=c.rs.length; let cls='c',txt=''; if(n){cls+=' yes';txt=n;} else if(!c.work){cls+=' off';txt='·';} else if(!c.past){cls+=' fut';} else if(c.ex){cls+=' off ex';txt='–';} else if(r.p.expected){cls+=' miss';txt='✕';}
     return `<td class="${cls}" ${n?`data-cell="${esc(r.p.code)}|${c.d}"`:(c.ex||cls.includes('miss'))?`data-nr="${esc(r.p.code)}|${c.d}|${esc(r.p.name)}" style="cursor:pointer"`:''} title="${esc(r.p.name)} · ${A.fmtDate(c.d,true)}${c.ex?' · No report needed: '+esc(c.ex.r):(cls.includes('miss')?' · No report – click if none was needed':'')}">${txt}</td>`; }).join('')}
   <td class="tot">${r.p.expected?`${r.g}/${r.e} days`:`${r.tot} report${r.tot!==1?'s':''}`}</td></tr>`).join('')}</tbody>
  <tfoot><tr><td class="who" style="text-align:right">Reports per day</td>${days.map(d=>`<td>${S.reports.filter(r=>r.date===d).length||''}</td>`).join('')}<td></td></tr></tfoot></table></div>
  <div class="mx-leg"><span><span class="sw" style="background:var(--ok-bg)"></span>Report received (number = reports that day)</span><span><span class="sw" style="background:var(--bad-bg)"></span>No report – expected person, working day</span><span><span class="sw" style="background:var(--panel2)">–</span>No report needed (office work, leave…)</span><span><span class="sw" style="background:var(--panel2)"></span>Not expected / blank</span></div></div>`;
  $('#bMiss').onclick=F.openMissing; $('#bShareMx').onclick=()=>SN.open('matrix'); $('#bShareMxMap').onclick=()=>MP.openMatrixMap();
  v.querySelectorAll('th[data-d]').forEach(th=>th.onclick=()=>{ const d=th.dataset.d, off=S.settings.daysOff, on=S.settings.daysOn;
    if(A.isWorkDay(d,S.settings)){ if(DEFAULTS.workDays.includes(A.dow(d))) off.push(d); else { const i=on.indexOf(d); if(i>=0) on.splice(i,1); } }
    else { const i=off.indexOf(d); if(i>=0) off.splice(i,1); else on.push(d); }
    saveLS(); render(); });
  v.querySelectorAll('[data-exp]').forEach(cb=>cb.onchange=()=>{ S.settings.expected[cb.dataset.exp]=cb.checked; saveLS(); render(); });
  v.querySelectorAll('[data-nr]').forEach(td=>td.onclick=()=>{ const [c,d,n]=td.dataset.nr.split('|'); noReport(c,d,n); });
  v.querySelectorAll('[data-cell]').forEach(td=>td.onclick=()=>{ const [c,d]=td.dataset.cell.split('|'); const rs=S.reports.filter(r=>r.code===c&&r.date===d); openList(`${rs[0].reporter} · ${A.fmtDate(d,true)}`, rs); });
}

const NR_REASONS=['Office work / paperwork','Leave','Off site / meeting','Site not accessible','Not required','Other'];
function noReport(code,date,name){
  const cur=(S.settings.excuse||{})[code+'|'+date];
  drawer(`<h3>No report needed?</h3><p class="sub">${esc(name)} · ${A.fmtDate(date,true)}. Mark this day if no report was due (for example office work). It is then left out of the compliance count and the reminder message.</p>
   <label class="fld">Reason<select id="nrR">${NR_REASONS.map(r=>`<option ${cur&&cur.r===r?'selected':''}>${r}</option>`).join('')}</select></label>
   <div style="display:flex;gap:8px;margin-top:12px"><button class="btn pri" id="nrS">Save</button>${cur?'<button class="btn" id="nrX">Remove mark</button>':''}</div>`);
  $('#nrS').onclick=()=>{ S.settings.excuse=S.settings.excuse||{}; S.settings.excuse[code+'|'+date]={r:$('#nrR').value,t:Date.now()}; saveLS(); closeDrawer(); render(); };
  const x=$('#nrX'); if(x) x.onclick=()=>{ S.settings.excuse[code+'|'+date]=undefined; delete S.settings.excuse[code+'|'+date]; saveLS(); closeDrawer(); render(); };
}

  return { vOverview, vSubs };
}
