// Activities, Chainage & zones and RFI & weather views. Moved out of app.js in v0.12 without changes to behaviour.
import { CAT_ORDER } from '../config.js';
import * as A from '../analysis.js';
import { esc, catColor, legend, strip } from '../charts.js';

export function makeSiteViews(ctx){
  const { $, S, inRange, refLink, render } = ctx;
function vActs(v){
  const reps=inRange(); let rows=A.flatten(reps); const f=S.act;
  const cats=CAT_ORDER; const sts=[...new Set(rows.map(r=>r.status).filter(Boolean))].sort();
  if(f.cat) rows=rows.filter(r=>r.cat===f.cat); if(f.status) rows=rows.filter(r=>r.status===f.status);
  if(f.q){ const q=f.q.toLowerCase(); rows=rows.filter(r=>[r.act,r.bq,r.loc,r.structure,r.rfi,r.remarks,r.reporter].join(' ').toLowerCase().includes(q)); }
  const by=new Map(); for(const r of rows){ const k=r.act.toLowerCase(); (by.get(k)||by.set(k,[]).get(k)).push(r); }
  const groups=[...by.values()].sort((a,b)=>b.length-a.length);
  const reg=rows.slice().sort((a,b)=>b.date.localeCompare(a.date)||a.item.no-b.item.no);
  v.innerHTML=`<div class="card"><h2>Activities</h2><div class="sub">Compound entries such as “A + B” are counted as separate activities. Category rules can be edited in js/config.js.</div>
   <div class="frm" style="margin-bottom:10px"><label class="fld">Search<input id="aq" value="${esc(f.q)}" placeholder="activity, BQ ref, location, remark…"></label>
   <label class="fld">Category<select id="ac"><option value="">All</option>${cats.map(c=>`<option ${f.cat===c?'selected':''}>${esc(c)}</option>`).join('')}</select></label>
   <label class="fld">Status<select id="as"><option value="">All</option>${sts.map(c=>`<option ${f.status===c?'selected':''}>${esc(c)}</option>`).join('')}</select></label></div>
   <div class="scroll"><table class="t"><thead><tr><th>Activity</th><th>Category</th><th>BQ / QC ref.</th><th class="num">Items</th><th class="num">Days</th><th>Zones</th><th>Latest status</th></tr></thead><tbody>
   ${groups.map(g=>{ const last=g.slice().sort((a,b)=>a.date.localeCompare(b.date)).at(-1); return `<tr><td>${esc(g[0].act)}</td><td><span class="lg"><i style="background:${catColor(g[0].cat)}"></i>${esc(g[0].cat)}</span></td><td>${esc([...new Set(g.map(r=>r.bq).filter(Boolean))].slice(0,3).join('; '))||'–'}</td><td class="num">${g.length}</td><td class="num">${new Set(g.map(r=>r.date)).size}</td><td>${esc([...new Set(g.map(r=>r.zone.replace('Zone ','Z')).filter(Boolean))].sort().join(', '))||'–'}</td><td>${esc(last.status||'–')}${last.pct!=null?' · '+last.pct+'%':''} <span class="badge">${A.fmtShort(last.date)}</span></td></tr>`; }).join('')||'<tr><td colspan="7" class="empty">No matching activities.</td></tr>'}</tbody></table></div></div>
   <div class="card" style="margin-top:12px"><h2>Activity register</h2><div class="sub">${reg.length} records${reg.length>400?' (showing latest 400)':''}</div><div class="scroll"><table class="t"><thead><tr><th>Date</th><th>By</th><th>Activity</th><th>BQ ref.</th><th>Location</th><th>Structure / element</th><th>Status</th><th>RFI</th><th>Remarks</th><th>Report</th></tr></thead><tbody>
   ${reg.slice(0,400).map(r=>`<tr><td>${A.fmtShort(r.date)}</td><td>${esc(r.code)}</td><td>${esc(r.act)}</td><td>${esc(r.bq)||'–'}</td><td>${esc(r.loc==='-'?'':r.loc)||'–'}</td><td>${esc(r.structure)||'–'}</td><td>${esc(r.status)}${r.pct!=null?' '+r.pct+'%':''}</td><td>${esc(r.rfi)||'–'}</td><td>${esc(r.remarks)}</td><td>${refLink(r.report)}</td></tr>`).join('')}</tbody></table></div></div>`;
  $('#aq').oninput=(e)=>{ f.q=e.target.value; clearTimeout(vActs.t); vActs.t=setTimeout(()=>{ const p=e.target.selectionStart; render(); const el=$('#aq'); el.focus(); el.setSelectionRange(p,p); },250); };
  $('#ac').onchange=(e)=>{ f.cat=e.target.value; render(); }; $('#as').onchange=(e)=>{ f.status=e.target.value; render(); };
}

function vChain(v){
  const reps=inRange(), rows=A.flatten(reps), bins=A.binsFor(rows);
  const used=CAT_ORDER.filter(c=>rows.some(r=>r.cat===c));
  const zr=A.ALIGN.zones.map(z=>z.id);
  const sc=new Map(); for(const r of rows) for(const code of A.structureCodes(r.structure)){ const e=sc.get(code)||{n:0,acts:new Set(),last:'',refs:new Set()}; e.n++; e.acts.add(r.act); if(r.date>e.last) e.last=r.date; sc.set(code,e); }
  const noch=rows.filter(r=>r.ch1==null).length;
  v.innerHTML=`<div class="card"><h2>Alignment heat strip</h2><div class="sub">Each 100 m cell is coloured by its most frequent activity category; stronger colour = more records. Hover for detail.</div>${strip(bins,{w:1100,h:80})}${legend(used)}</div>
  <div class="grid g2" style="margin-top:12px"><div class="card"><h2>Zone × category</h2><div class="sub">Work items per zone (zone derived from chainage)</div><div class="scroll"><table class="t"><thead><tr><th>Zone</th>${used.map(c=>`<th class="num">${esc(c.split(' ')[0])}</th>`).join('')}<th class="num">Total</th><th class="num">Active km</th></tr></thead><tbody>
   ${zr.map((z,i)=>{ const zrows=rows.filter(r=>r.zone===z); const zb=bins.slice(Math.floor((A.ALIGN.zones[i].from-A.ALIGN.start)/A.BIN),Math.ceil((A.ALIGN.zones[i].to-A.ALIGN.start)/A.BIN)); return `<tr><td><b>${z}</b></td>${used.map(c=>`<td class="num">${zrows.filter(r=>r.cat===c).length||'–'}</td>`).join('')}<td class="num"><b>${zrows.length}</b></td><td class="num">${(A.coveredLength(zb)/1000).toFixed(1)} / ${((A.ALIGN.zones[i].to-A.ALIGN.zones[i].from)/1000).toFixed(2)}</td></tr>`; }).join('')}
   </tbody></table></div>${noch?`<p class="sub" style="margin-top:8px">${noch} record(s) have no chainage (e.g. stock yard, “–”) and are not on the strip.</p>`:''}</div>
  <div class="card"><h2>Structures referenced</h2><div class="sub">Bridges (B), culverts (C), junction culverts (JC), RS walls (RSW) named in the structure field</div><div class="scroll"><table class="t"><thead><tr><th>Structure</th><th class="num">Items</th><th>Activities</th><th>Last</th></tr></thead><tbody>
   ${[...sc.entries()].sort((a,b)=>a[0].localeCompare(b[0],undefined,{numeric:true})).map(([k,e])=>`<tr><td><b>${k}</b></td><td class="num">${e.n}</td><td>${esc([...e.acts].slice(0,3).join('; '))}</td><td>${A.fmtShort(e.last)}</td></tr>`).join('')||'<tr><td colspan="4" class="empty">None in this period.</td></tr>'}</tbody></table></div></div></div>`;
}

function vRfi(v){
  const reps=inRange(), rows=A.flatten(reps), rf=A.rfiList(rows), wx=A.weatherDays(reps);
  v.innerHTML=`<div class="grid g2"><div class="card"><h2>RFI references</h2><div class="sub">RFIs quoted in the RFI column of the daily reports</div><div class="scroll"><table class="t"><thead><tr><th>RFI</th><th>Dates</th><th>Activity / location</th><th class="num">Items</th></tr></thead><tbody>
   ${rf.map(e=>`<tr><td><b>${esc(e.rfi)}</b></td><td>${[...e.dates].sort().map(A.fmtShort).join(', ')}</td><td>${esc([...e.acts].join('; '))}<br><span class="badge">${esc([...e.locs].join('; '))||'no location'}</span></td><td class="num">${e.n}</td></tr>`).join('')||'<tr><td colspan="4" class="empty">No RFI referenced in this period.</td></tr>'}</tbody></table></div></div>
  <div class="card"><h2>Weather log</h2><div class="sub">As entered in each report · rain on <b>${wx.filter(w=>w.rain).length}</b> of ${wx.length} days</div><div class="scroll"><table class="t"><thead><tr><th>Date</th><th>AM</th><th>PM</th><th></th></tr></thead><tbody>
   ${wx.map(w=>`<tr><td>${A.fmtDate(w.date,true)}</td><td>${esc([...w.am].join(' / '))||'–'}</td><td>${esc([...w.pm].join(' / '))||'–'}</td><td>${w.rain?'<span class="badge warn">Rain</span>':''}</td></tr>`).join('')}</tbody></table></div></div></div>`;
}

  return { vActs, vChain, vRfi };
}
