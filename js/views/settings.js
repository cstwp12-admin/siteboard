// Settings view. Moved out of app.js in v0.12 without changes to behaviour.
import { PROJECT, DEFAULTS, VERSION, CREDIT } from '../config.js';
import * as A from '../analysis.js';
import { esc } from '../charts.js';
import { dbClear } from '../db.js';
import { importSetup, structuresList } from '../structures.js';
import { getProjectConfig, hasImportedGeometry, chainageLabel } from '../project.js';
import { mountBackup } from '../backup.js';
import { wsActive, wsRename, getProfile, setProfile, isAdmin, POSITIONS, TEAMS, ORGS } from '../workspace.js';
import { HAS_FS } from '../browser.js';

export function makeSettings(ctx){
  const { $, F, FD, ISS, S, SDR_URL, applyProjectSettings, applyTheme, loadQR, refresh, render, saveLS } = ctx;
// ------------------------------------------------------------------ settings
function vSet(v){
  const P={...PROJECT,...S.settings.project}; const ppl=A.people(S.reports,S.settings); const roles=[...new Set(['IOW','ARE','RE',...ppl.map(p=>p.role).filter(Boolean)])];
  const PC=getProjectConfig(), imported=hasImportedGeometry(S.settings.setup), pcSource=imported?'imported SDR setup.json':'packaged WP12 defaults';
  const W=S.settings.ws||{}, PR=getProfile(); const dr=(W.team&&PR.name)?'':'<div class="alert" style="margin-bottom:12px">Set the workspace team and your profile below. They decide the memo numbers, who is shown as the sender and which tools you see.</div>';
  v.innerHTML=`${dr}${HAS_FS?FD.card():''}<div class="grid g2" style="margin-top:12px"><div class="card"><h2>Workspace</h2><div class="sub">This reports folder. Shared with the team through <b>Save settings to folder</b>.</div><div class="frm">
   <label class="fld" style="grid-column:1/-1">Workspace name<input id="wsName" value="${esc(wsActive().name)}"></label>
   <label class="fld">Team<input data-ws="team" list="wsTeams" value="${esc(W.team||'')}" placeholder="CST, WPC, SOR…"><datalist id="wsTeams">${TEAMS.map(t=>`<option>${t}</option>`).join('')}</datalist></label>
   <label class="fld">Project code<input data-ws="code" value="${esc(W.code||'')}" placeholder="WP12"></label>
   <label class="fld" style="grid-column:1/-1">Organisation type<select data-ws="org"><option value="">–</option>${ORGS.map(o=>`<option ${W.org===o?'selected':''}>${o}</option>`).join('')}</select></label>
   <label class="fld" style="grid-column:1/-1">Issuing office (shown on memos)<input data-ws="office" value="${esc(W.office||'')}" placeholder="e.g. Resident Engineer Team WP12"></label></div></div>
   <div class="card"><h2>My profile</h2><div class="sub">Saved in this browser only. SiteBoard has no passwords: the profile sets your name, your position and what you see.</div><div class="frm">
   <label class="fld" style="grid-column:1/-1">Name<input id="prN" value="${esc(PR.name)}"></label>
   <label class="fld">Position<select id="prP"><option value="">–</option>${POSITIONS.map(([k,l])=>`<option value="${k}" ${PR.position===k?'selected':''}>${k} – ${l}</option>`).join('')}</select></label>
   <label class="fld">Title on memos<input id="prT" value="${esc(PR.title)}" placeholder="${esc((POSITIONS.find(x=>x[0]===PR.position)||[])[1]||'Resident Engineer')}"></label>
   ${PR.position&&!(POSITIONS.find(x=>x[0]===PR.position)||[])[2]?`<label style="grid-column:1/-1"><input type="checkbox" id="prA" ${PR.showAdmin?'checked':''}> Show administrator tools (reports, messages, register)</label>`:''}</div>
   <p class="sub" style="margin-top:8px">${isAdmin()?'Administrator view: all tools are shown.':'Member view: report-making and messaging tools are hidden.'}</p></div>
   <div class="card"><h2>Project details (used on reports)</h2><div class="sub">Saved in this browser. Use “Save settings to folder” below to share with the team.</div><div class="frm">
   ${[['title','Project title'],['subtitle','Sub-title'],['chainage','Section of works'],['consultant','Consultant'],['contractor','Contractor'],['team','Team']].map(([k,l])=>`<label class="fld" style="grid-column:1/-1">${l}<input data-p="${k}" value="${esc(P[k])}"></label>`).join('')}</div></div>
   <div class="card"><h2>Personnel roster</h2><div class="sub">Detected from the report reference code. Tick “expected” for people who must submit every working day. The role comes from the report (IOW / ARE).</div><table class="t"><thead><tr><th>Code</th><th>Name</th><th>Role</th><th>Expected</th><th class="num">Reports</th></tr></thead><tbody>
   ${ppl.map(p=>`<tr><td>${esc(p.code)}</td><td>${esc(p.name)}</td><td>${esc(p.role)}</td><td><input type="checkbox" data-e="${esc(p.code)}" ${p.expected?'checked':''}></td><td class="num">${p.count}</td></tr>`).join('')||'<tr><td colspan="5" class="empty">Connect a folder first.</td></tr>'}</tbody></table></div>
   <div class="card"><h2>Appearance & data</h2><div class="frm"><label class="fld">Theme<select id="th"><option value="">Follow system</option><option value="light" ${S.settings.theme==='light'?'selected':''}>Light</option><option value="dark" ${S.settings.theme==='dark'?'selected':''}>Dark</option></select></label></div>
   <p class="sub" style="margin-top:12px">Parsed reports and photo thumbnails are cached in this browser to make loading fast. Clearing the cache forces a full re-read of the folder.</p><button class="btn" id="clr">Clear cached data</button>
   <h2 style="margin-top:16px">Links & QR codes</h2><div class="sub">Share the two apps with the team: scan to open on a phone.</div><div style="display:flex;gap:18px;flex-wrap:wrap"><div style="text-align:center"><div id="qrA"></div><div class="sub">SiteBoard (view)</div></div><div style="text-align:center"><div id="qrB"></div><div class="sub">SDR report app</div></div></div>
   <h2 style="margin-top:16px">Report cover logo</h2><div class="sub">Optional. A small logo shown on the cover of weekly and monthly reports.</div>${P.logo?`<img src="${P.logo}" alt="" style="height:40px;background:#fff;border:1px solid var(--line);padding:3px;margin-right:8px">`:''}<input type="file" id="lgF" accept="image/*" style="display:none"><button class="btn" id="lgB">Choose logo</button> ${P.logo?'<button class="btn" id="lgX">Remove</button>':''}
    <h2 style="margin-top:16px">Project setup &amp; structure list</h2><div class="sub"><b>${esc(PC.projectCode)}</b> · ${esc(chainageLabel(PC))} · ${PC.zones.length} zones · ${structuresList(S.settings).length} structures · ${(PC.centreline||[]).length} centreline points.<br>Using ${esc(pcSource)}${PC.setupVersion!==''?' · setup version '+esc(PC.setupVersion):''}${PC.importedAt?' · imported '+new Date(PC.importedAt).toLocaleString('en-GB'):''}. Importing an SDR <code>setup.json</code> updates project geometry, structures and activity mappings together.</div><input type="file" id="stF" accept=".json" style="display:none"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:8px"><button class="btn" id="stB">Import SDR setup.json</button>${S.settings.setup?'<button class="btn" id="stD">Restore packaged defaults</button>':''} <span class="sub" id="stM"></span></div>
   <h2 style="margin-top:16px">Memo numbering</h2><div class="sub">Template for this workspace. Tokens: <code>{TEAM}</code> <code>{ROLE}</code> <code>{PROJ}</code> <code>{YEAR}</code> <code>{NNN}</code>. The running number continues per series and is kept in the register.</div><label class="fld">Template<input id="mtpl" value="${esc(S.settings.memoTpl||ISS.tpl())}"></label><div class="sub">Next number: <code id="mnext">${esc(ISS.nextMemoNo())}</code> <button class="btn sm" id="mtplR">Use default</button></div>
   <h2 style="margin-top:16px">About</h2><div class="sub">SiteBoard v${VERSION} · ${CREDIT}. Free, runs in your browser; reports never leave your computer.<br>Licence: <a href="LICENSE" target="_blank" rel="noopener">MIT</a> · Third-party software: <a href="THIRD_PARTY_NOTICES.md" target="_blank" rel="noopener">notices and licences</a> (pdf.js, jsPDF, docx, SheetJS, qrcode-generator, Barlow / IBM Plex fonts).</div>
   <h2 style="margin-top:16px">Reporting rules</h2><div class="sub">Roles that must report every working day (others report as required).</div><div style="display:flex;gap:14px;flex-wrap:wrap">${roles.map(r=>`<label><input type="checkbox" data-role="${esc(r)}" ${(S.settings.expectedRoles||DEFAULTS.expectedRoles).includes(r)?'checked':''}> ${esc(r)}</label>`).join('')}</div>
   <h2 style="margin-top:16px">Share with team</h2><div class="sub">Project details, reporting rules, non-working days and observation follow-up are saved in <code>siteboard-settings.json</code> in the report folder.</div><button class="btn" id="svShared">Save settings to folder</button> <span id="svMsg" class="sub"></span>
   <p class="sub" style="margin-top:12px">Non-working days you marked: ${S.settings.daysOff.length+S.settings.daysOn.length} <button class="btn sm" id="clrd">Reset</button></p></div></div>`;
  if(HAS_FS) FD.wire(v,(re)=>{ if(re&&S.dirHandle&&!S.status.busy){ S.lastSig=''; refresh(true); } else render(); });
  const backupHost=document.createElement('div');backupHost.className='card';v.append(backupHost);mountBackup(backupHost);
  v.querySelectorAll('[data-p]').forEach(i=>i.oninput=()=>{ S.settings.project[i.dataset.p]=i.value; saveLS(); });
  v.querySelectorAll('[data-e]').forEach(i=>i.onchange=()=>{ S.settings.expected[i.dataset.e]=i.checked; saveLS(); });
  v.querySelectorAll('[data-role]').forEach(i=>i.onchange=()=>{ const cur=new Set(S.settings.expectedRoles||DEFAULTS.expectedRoles); i.checked?cur.add(i.dataset.role):cur.delete(i.dataset.role); S.settings.expectedRoles=[...cur]; saveLS(); render(); });
  $('#svShared').onclick=async()=>{ $('#svMsg').textContent='…'; $('#svMsg').textContent=await F.saveShared(); };
  loadQR().then((qr)=>{ const mk=(id,u)=>{ const q=qr(0,'M'); q.addData(u); q.make(); $(id).innerHTML=q.createSvgTag({cellSize:4,margin:2,scalable:false}); }; mk('#qrA',location.origin+location.pathname); mk('#qrB',SDR_URL); }).catch(()=>{});
  $('#lgB').onclick=()=>$('#lgF').click(); $('#lgX')&&($('#lgX').onclick=()=>{ S.settings.project.logo=''; saveLS(); render(); });
  $('#lgF').onchange=(e)=>{ const f=e.target.files[0]; if(!f) return; const im=new Image(); im.onload=()=>{ const k=Math.min(1,160/im.height); const c=document.createElement('canvas'); c.width=Math.round(im.width*k); c.height=Math.round(im.height*k); c.getContext('2d').drawImage(im,0,0,c.width,c.height); S.settings.project.logo=c.toDataURL('image/png'); saveLS(); render(); }; im.src=URL.createObjectURL(f); };
  $('#stB').onclick=()=>$('#stF').click();
   $('#stF').onchange=async(e)=>{ const f=e.target.files[0]; if(!f) return; try{ const previous=S.settings.setup, setup=importSetup(JSON.parse(await f.text())); const p=S.settings.project=S.settings.project||{}, w=S.settings.ws=S.settings.ws||{}; if((!p.title||p.title===PROJECT.title||(previous&&p.title===previous.projectTitle))&&setup.projectTitle) p.title=setup.projectTitle; if(!p.chainage||p.chainage===PROJECT.chainage||(previous&&p.chainage===chainageLabel(previous))) p.chainage=chainageLabel(setup); if(!w.code||(previous&&w.code===previous.projectCode)) w.code=setup.projectCode||w.code; S.settings.setup=setup; applyProjectSettings(); saveLS(); render(); $('#stM').textContent=`Imported ${setup.structures.length} structures, ${setup.zones.length} zones and ${setup.centreline.length} centreline points. Use “Save settings to folder” to share.`; }catch(err){ $('#stM').textContent='Could not import: '+err.message; } };
   $('#stD')&&($('#stD').onclick=()=>{ if(!confirm('Restore the packaged WP12 project setup? Reports and manual follow-up records will not be deleted.')) return; const old=S.settings.setup, p=S.settings.project||{}, w=S.settings.ws||{}; if(old&&p.title===old.projectTitle) delete p.title; if(old&&p.chainage===chainageLabel(old)) delete p.chainage; if(old&&w.code===old.projectCode) delete w.code; S.settings.setup=null; applyProjectSettings(); saveLS(); render(); });
  $('#mtpl').onchange=(e)=>{ const t=e.target.value.trim(); S.settings.memoTpl=t&&t.includes('{NNN}')?t:''; if(t&&!t.includes('{NNN}')) alert('The template must contain {NNN}, the running number.'); S.memo=null; saveLS(); render(); };
  $('#mtplR').onclick=()=>{ S.settings.memoTpl=''; S.memo=null; saveLS(); render(); };
  $('#wsName').onchange=(e)=>{ wsRename(wsActive().id,e.target.value); render(); };
  v.querySelectorAll('[data-ws]').forEach(i=>i.onchange=()=>{ S.settings.ws=S.settings.ws||{}; S.settings.ws[i.dataset.ws]=i.value.trim(); S.memo=null; saveLS(); render(); });
  { const sp=()=>{ const p=getProfile(); setProfile({...p,name:$('#prN').value.trim(),position:$('#prP').value,title:$('#prT').value.trim(),showAdmin:$('#prA')?$('#prA').checked:p.showAdmin}); S.memo=null; render(); };
    ['#prN','#prP','#prT'].forEach(k=>$(k).onchange=sp); const pa=$('#prA'); if(pa) pa.onchange=sp; }
  $('#th').onchange=(e)=>{ S.settings.theme=e.target.value; applyTheme(); saveLS(); };
  $('#clr').onclick=async()=>{ await dbClear('reports'); await dbClear('photos'); S.lastSig=''; if(S.dirHandle) await refresh(true); else { S.reports=[]; render(); } };
  $('#clrd').onclick=()=>{ S.settings.daysOff=[]; S.settings.daysOn=[]; saveLS(); render(); };
}
  return { vSet };
}
