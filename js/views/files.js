// Report files view. Moved out of app.js in v0.12 without changes to behaviour.
import * as A from '../analysis.js';
import { esc } from '../charts.js';

export const RTYPE={prog:'Daily progress',insp:'Inspection',obs:'Site observation',visit:'Site visit'};
export function makeFiles(ctx){
  const { F, S, refLink } = ctx;
function vReports(v){
  const reps=S.reports.slice().sort((a,b)=>b.date.localeCompare(a.date)||a.code.localeCompare(b.code));
  v.innerHTML=`${F.healthCard()}<div class="card"><h2>Report files</h2><div class="sub">${reps.length} reports parsed from the folder · generator versions: ${esc([...new Set(reps.map(r=>r.version).filter(Boolean))].join(', '))||'–'}. Click a reference to see the parsed data and photos.</div>
  ${S.errors.length?`<div class="alert bad"><b>Could not read:</b><br>${S.errors.map(e=>esc(e.path)+' — '+esc(e.error)).join('<br>')}</div>`:''}
  ${(S.others||[]).length?`<details style="margin:8px 0"><summary class="sub" style="cursor:pointer">${S.others.length} other PDF file(s) in the folder, not daily photo reports (left as they are)</summary><div class="sub">${S.others.map(e=>esc(e.path)+' — '+esc(e.kind)).join('<br>')}</div></details>`:''}
  <div class="scroll"><table class="t"><thead><tr><th>Date</th><th>Reference</th><th>Reported by</th><th>Zone</th><th>Weather</th><th class="num">Items</th><th class="num">Pages</th><th>Notes</th></tr></thead><tbody>
  ${reps.map(r=>`<tr><td>${A.fmtDate(r.date)}</td><td>${refLink(r)}</td><td>${esc(r.reporter)} <span class="badge">${esc(r.role)}</span></td><td>${esc(r.zoneLabel)}</td><td>${esc(r.weatherAM)}${r.weatherPM?' / '+esc(r.weatherPM):''}</td><td class="num">${r.items.length}</td><td class="num">${r.pages}</td><td>${r.rtype?`<span class="badge">${esc(RTYPE[r.rtype]||r.rtype)}</span> `:''}${r.subj?`<span class="sub">${esc(r.subj)}</span> `:''}${r.rev>1?`<span class="badge">Rev. ${r.rev}</span> `:''}${r.kind==='period'?`<span class="badge">Period to ${esc(A.fmtShort(r.dateTo||r.date))}</span> `:''}${r.warnings.map(w=>`<span class="badge warn">${esc(w)}</span>`).join(' ')}${r.dupes&&r.dupes.length?`<span class="badge" title="${esc(r.dupes.join(', '))}">duplicate file ignored</span>`:''}</td></tr>`).join('')}</tbody></table></div></div>`;
  F.wireHealth(v);
}

  return { vReports };
}
