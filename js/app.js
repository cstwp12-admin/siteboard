import { PROJECT, DEFAULTS, VERSION } from './config.js';
import * as A from './analysis.js';
import { esc, cssCatVars } from './charts.js';
import { dbGet, dbPut, dbAll } from './db.js';
import { sync, listFileObjects } from './scanner.js';
import { makeFeatures } from './features.js';
import { exportWorkbook } from './export.js';
import { loadInto } from './photos.js';
import { makeGallery } from './gallery.js';
import { makeToday } from './today.js';
import { makeMessages } from './messages.js';
import { makeSnapshot } from './snapshot.js';
import { makeMap } from './map.js';
import { makeIssued } from './issued.js';
import { DEFAULT_ACTMAP } from './structures.js';
import { setProjectConfig, geometrySignature } from './project.js';
import { periodFor } from './report.js';
import { makeEvidence } from './evidence.js';
import { makeQuality } from './quality.js';
import { makeFolders } from './folders.js';
import { startPwa } from './pwa.js';

const $=(s,r=document)=>r.querySelector(s);
const today=()=>A.iso(new Date());
document.head.insertAdjacentHTML('beforeend',`<style>${cssCatVars()}</style>`);

// ------------------------------------------------------------------ state
import { wsActive, wsAll, wsTouch, wsAdd, wsSwitch, wsRename, wsRemove, lsKey, getProfile, isAdmin } from './workspace.js';
const LS=lsKey();
const loadLS=()=>{ try{ return JSON.parse(localStorage.getItem(LS))||{}; }catch(_){ return {}; } };
const saveLS=()=>{ try{ localStorage.setItem(LS,JSON.stringify(S.settings)); }catch(_){} };
const S={ reportsAll:[], allParsed:[], entries:[], reports:[], errors:[], others:[], dirHandle:null, lastSig:'', tab:'today', settings:Object.assign({roster:[],expected:{},daysOff:[],daysOn:[],project:{},signoff:{},theme:'',team:'',expectedRoles:null,observations:{},ws:{},sharedAt:0},loadLS()),
  range:{preset:'all',from:'',to:''}, status:{kind:'idle',text:'No folder connected',busy:false,at:null}, fallbackMode:false,
  gen:{type:'weekly',anchor:'',form:{},cands:[],sel:new Set(),loaded:false}, act:{q:'',cat:'',status:'',all:false} };
function applyProjectSettings(updateMap=true){
  const before=geometrySignature(), cfg=setProjectConfig(S.settings.setup);
  A.setActivityMap((S.settings.setup&&S.settings.setup.actMap)||DEFAULT_ACTMAP);
  if(updateMap&&before!==geometrySignature(cfg)) MP.applyProjectConfig();
  return cfg;
}
const SDR_URL='https://cstwp12-admin.github.io/wp12-sdr/';
const loadQR=()=>window.qrcode?Promise.resolve(window.qrcode):new Promise((res,rej)=>{ const sc=document.createElement('script'); sc.src='vendor/qrcode.js'; sc.onload=()=>res(window.qrcode); sc.onerror=rej; document.head.appendChild(sc); });
import { HAS_FS, fsNotice } from './browser.js';
import { makeMonitor } from './views/monitor.js';
import { makeSiteViews } from './views/site.js';
import { makeFiles, RTYPE } from './views/files.js';
import { makeGenerate } from './views/generate.js';
import { makeSettings } from './views/settings.js';

// ------------------------------------------------------------------ range
function bounds(){ const ds=S.reports.map(r=>r.date).sort(); return { min:ds[0]||today(), max:ds.at(-1)||today() }; }
function resolveRange(){
  const t=today(), b=bounds(), p=S.range.preset; let from=b.min,to=b.max;
  if(p==='7') { to=t>b.max?t:b.max; from=A.addDays(to,-6); }
  else if(p==='30'){ to=t>b.max?t:b.max; from=A.addDays(to,-29); }
  else if(p==='thisweek'){ from=A.mondayOf(t); to=A.addDays(from,6); }
  else if(p==='lastweek'){ from=A.addDays(A.mondayOf(t),-7); to=A.addDays(from,6); }
  else if(p==='thismonth'){ const r=periodFor('monthly',t); from=r.from; to=r.to; }
  else if(p==='lastmonth'){ const r=periodFor('monthly',A.addDays(periodFor('monthly',t).from,-1)); from=r.from; to=r.to; }
  else if(p==='custom'){ from=S.range.from||b.min; to=S.range.to||b.max; }
  if(from>to) [from,to]=[to,from];
  return {from,to};
}
const inRange=()=>{ const {from,to}=resolveRange(); return S.reports.filter(r=>r.date>=from&&r.date<=to); };

// ------------------------------------------------------------------ folder / sync
function setStatus(kind,text,busy=false){ S.status={kind,text,busy,at:new Date()}; renderTop(); }
function applyTeam(){ const teams=[...new Set(S.reportsAll.map(r=>r.team).filter(Boolean))]; if(S.settings.team && !teams.includes(S.settings.team)) S.settings.team=''; S.reports=S.settings.team? S.reportsAll.filter(r=>r.team===S.settings.team) : S.reportsAll; A.setAll(S.reports); }
async function runSync(entries){
  setStatus('warn','Reading reports…',true);
  const t0=performance.now();
  const res=await sync(entries,(d,t)=>{ const p=$('#prog i'); if(p) p.style.width=Math.round(100*d/Math.max(t,1))+'%'; setStatus('warn',`Reading reports… ${d}/${t}`,true); });
  FD.applyTags(res.reports); FD.applyTags(res.all); S.reportsAll=res.reports; S.allParsed=res.all; S.entries=entries; S.errors=res.errors; S.others=res.others||[]; await F.loadShared(); applyProjectSettings(); applyTeam();
  S.lastSig=sigOf(entries);
  setStatus(res.errors.length?'warn':'ok',`${res.reports.length} reports${S.folders.length?' · '+(S.folders.length+1)+' folders':''} · updated ${new Date().toLocaleTimeString()}`);
  render();
}
const sigOf=(entries)=>entries.map(e=>e.path+'|'+e.file.size+'|'+e.file.lastModified).sort().join('\n');
async function connect(){
  try{
    const h=await window.showDirectoryPicker({id:'wp12-reports',mode:'read'});
    S.dirHandle=h; S.mainName=h.name; await dbPut('meta','dir',h); await refresh(true);
  }catch(e){ if(e.name!=='AbortError') setStatus('bad','Could not open folder: '+e.message); }
}
async function reconnect(){
  const h=S.dirHandle; if(!h) return connect();
  const p=await h.requestPermission({mode:'read'}); await FD.requestAll(); if(p==='granted'){ S.needPerm=false; await refresh(true); } else setStatus('bad','Permission to read the folder was not granted');
}
async function refresh(force=false){
  if(!S.dirHandle||S.status.busy) return;
  try{
    const entries=await FD.listAll(S.dirHandle);
    if(!force && sigOf(entries)===S.lastSig) return;
    await runSync(entries);
  }catch(e){ setStatus('bad','Cannot read folder ('+(e.name||'error')+'). Click “Reconnect folder”.'); S.needPerm=true; renderTop(); }
}
async function fromFiles(files){
  S.fallbackMode=true; S.dirHandle=null;
  const entries=listFileObjects(files); if(!entries.length){ setStatus('bad','No PDF files found'); return; }
  await runSync(entries);
}
async function boot(){
  { const ses=S.settings.session; if(ses){ if(ses.tab&&TABS.some(t=>t[0]===ses.tab)) S.tab=ses.tab; if(ses.range&&ses.range.preset) S.range=ses.range; } wsTouch(); ISS.migrate(); ISS.logSession(); }
  // cached reports first, so the dashboard is instant
  await FD.load();
  const cached=await dbAll('reports'); const {dedupe}=await import('./scanner.js');
  if(cached.length){ S.reportsAll=FD.applyTags(dedupe(cached.map(([,v])=>v.report).filter(Boolean))); applyTeam(); setStatus('warn','Showing saved data — reconnect folder to refresh'); }
  render();
  if(HAS_FS){
    const h=await dbGet('meta','dir');
    if(h){ S.dirHandle=h; S.mainName=h.name; try{ const q=await h.queryPermission({mode:'read'}); if(q==='granted'&&!(await FD.needPerm())) await refresh(true); else { S.needPerm=true; renderTop(); } }catch(_){ S.needPerm=true; renderTop(); } }
  }
  setInterval(()=>{ if(!document.hidden && S.dirHandle && !S.needPerm) refresh(); }, DEFAULTS.pollSeconds*1000);
  document.addEventListener('visibilitychange',()=>{ if(!document.hidden && S.dirHandle && !S.needPerm) refresh(); });
}

// ------------------------------------------------------------------ top bar
function renderTop(){
  const st=S.status; const h=$('#stat');
  const needsBtn = HAS_FS ? (S.dirHandle&&S.needPerm ? `<button class="btn pri" id="bRecon">Reconnect folder</button>` : `<button class="btn ${S.dirHandle?'':'pri'}" id="bConn">${S.dirHandle?'Change folder':'Connect reports folder'}</button>`)
    : `<label class="btn pri" style="cursor:pointer">Select reports folder<input type="file" id="fFolder" webkitdirectory multiple hidden></label>`;
  h.innerHTML=`<span class="chip ${st.kind}"><i></i>${esc(st.text)}</span>${needsBtn}${S.dirHandle?'<button class="btn" id="bRef" title="Rescan folder now">Rescan</button>':''}`;
  $('#prog').style.visibility=st.busy?'visible':'hidden';
  $('#bConn')&&($('#bConn').onclick=connect); $('#bRecon')&&($('#bRecon').onclick=()=>{S.needPerm=false;reconnect();}); $('#bRef')&&($('#bRef').onclick=()=>refresh(true));
  $('#fFolder')&&($('#fFolder').onchange=(e)=>fromFiles(e.target.files));
}
async function exportExcel(){
  const reps=inRange(), {from,to}=resolveRange(); let days=A.dateRange(from,to); if(days.length>93) days=days.slice(-93);
  const btn=$('#rxl'); if(btn){ btn.disabled=true; btn.textContent='Preparing…'; }
  try{ const rows=A.flatten(reps); await exportWorkbook({rows,days,mx:A.matrix(reps,days,S.settings,today()),rfi:A.rfiList(rows),wx:A.weatherDays(reps),obs:A.observations(S.reports),obsState:S.settings.observations||{},from,to}); }
  catch(e){ alert('Export failed: '+e.message); }
  finally{ if(btn){ btn.disabled=false; btn.textContent='Export Excel'; } }
}
function renderFilters(){
  const {from,to}=resolveRange(); const p=S.range.preset; const teams=[...new Set(S.reportsAll.map(r=>r.team).filter(Boolean))];
  const opts=[['all','All reports'],['7','Last 7 days'],['30','Last 30 days'],['thisweek','This week'],['lastweek','Last week'],['thismonth','This month'],['lastmonth','Last month'],['custom','Custom…']];
  $('#filters').innerHTML=`<span>Period</span><select id="rp">${opts.map(([v,l])=>`<option value="${v}" ${v===p?'selected':''}>${l}</option>`).join('')}</select>
   <input type="date" id="rf" value="${from}"><span>to</span><input type="date" id="rt" value="${to}"><span>${A.fmtDate(from)} – ${A.fmtDate(to)}</span><span class="sp"></span>${teams.length>1?`<span>Team</span><select id="rtm"><option value="">All</option>${teams.map(t=>`<option ${S.settings.team===t?'selected':''}>${esc(t)}</option>`).join('')}</select>`:''}<button class="btn sm" id="rxl" title="Download an Excel workbook for the period">Export Excel</button>`;
  $('#rtm')&&($('#rtm').onchange=(e)=>{ S.settings.team=e.target.value; saveLS(); applyTeam(); render(); });
  $('#rxl').onclick=exportExcel;
  $('#rp').onchange=(e)=>{ S.range.preset=e.target.value; render(); };
  $('#rf').onchange=(e)=>{ S.range={preset:'custom',from:e.target.value,to:resolveRange().to}; render(); };
  $('#rt').onchange=(e)=>{ S.range={preset:'custom',from:resolveRange().from,to:e.target.value}; render(); };
}

// ------------------------------------------------------------------ views
const IC={reg:'<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h7"/>',map:'<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',today:'<path d="M12 3v2M12 19v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M3 12h2M19 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4"/><circle cx="12" cy="12" r="4"/>',overview:'<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',subs:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',acts:'<path d="M4 6h16M4 12h16M4 18h10"/>',chain:'<path d="M3 17l5-5 4 3 8-9"/><path d="M3 21h18"/>',struct:'<path d="M3 20h18M5 20V9l7-5 7 5v11M9 20v-6h6v6"/>',gal:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-8 9"/>',rfi:'<path d="M7 18a4 4 0 010-8 5 5 0 019.6-1A4 4 0 0117 18z"/>',obs:'<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9L2.4 18a2 2 0 001.7 3h15.8a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z"/>',msg:'<path d="M21 12a8 8 0 01-11.6 7.1L3 21l1.9-5.8A8 8 0 1121 12z"/><path d="M8.5 11h7M8.5 14h4"/>',gen:'<path d="M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9z"/><path d="M14 3v6h6M9 14h6M9 17h4"/>',reports:'<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>',guide:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 114 2c-.9.6-1.5 1-1.5 2M12 17h.01"/>',set:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>'};
const NAV=[['Monitor',[['today','Today'],['overview','Overview'],['subs','Submissions'],['qa','Data quality']]],['Site',[['acts','Activities'],['chain','Chainage & zones'],['struct','Structures'],['gal','Photos'],['map','Map'],['rfi','RFI & weather'],['rain','Rain-day register'],['obs','Observations']]],['Reports',[['share','Share & focused report'],['gen','Generate report'],['msg','Messages & memo'],['reg','Issued register'],['reports','Report files']]],['Help',[['guide','Guide'],['set','Settings']]]];
const ADMIN_TABS=['gen','msg','reg','reports'];
IC.share=IC.gen; IC.qa='<path d="M9 12l2 2 4-4"/><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>'; IC.rain='<path d="M7 15a4 4 0 010-8 5 5 0 019.6-1A4 4 0 0117 15z"/><path d="M8 19l-1 2M12 19l-1 2M16 19l-1 2"/>';
const TABS=NAV.flatMap(g=>g[1]);
const navFor=()=>isAdmin()?NAV:NAV.map(([g,items])=>[g,items.filter(i=>!ADMIN_TABS.includes(i[0]))]).filter(([g,items])=>items.length);
function render(){
  A.setActivityMap((S.settings.setup&&S.settings.setup.actMap)||DEFAULT_ACTMAP);
  $('#tabs').innerHTML=navFor().map(([g,items])=>`<div class="grp">${g}</div>`+items.map(([k,l])=>`<button data-t="${k}" class="${S.tab===k?'on':''}"><svg viewBox="0 0 24 24">${IC[k]||''}</svg>${l}</button>`).join('')).join('');
  $('#tabs').querySelectorAll('button').forEach(b=>b.onclick=()=>{S.tab=b.dataset.t;document.body.classList.remove('nav-open');render();window.scrollTo(0,0);});
  if(!isAdmin()&&ADMIN_TABS.includes(S.tab)) S.tab='today';
  const P0={...PROJECT,...S.settings.project}; $('#proj').textContent=P0.chainage||P0.subtitle||'Site daily reports';
  { const w=S.settings.ws||{}, pr=getProfile(); const c=$('#wsChip'); if(c){ c.innerHTML=`<b>${esc(w.team||'Set up workspace')}</b>${w.code?' · '+esc(w.code):''}<span>${esc(pr.name?pr.name+(pr.position?' · '+pr.position:''):'Set your profile')}</span>`; c.onclick=openWorkspaces; } }
  { const ss=JSON.stringify({tab:S.tab,range:S.range}); if(ss!==S._ss){ S._ss=ss; S.settings.session={tab:S.tab,range:S.range}; saveLS(); } }
  $('#ptitle').textContent=(TABS.find(t=>t[0]===S.tab)||[])[1]||'';
  { const ds=S.reports.map(r=>r.date).sort(); $('#pmeta').textContent=ds.length?`${S.reports.length} reports · ${A.fmtShort(ds[0])} – ${A.fmtDate(ds.at(-1))}${S.status.at?' · updated '+new Date(S.status.at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}):''}`:'No reports loaded'; }
  renderTop(); renderFilters();
  $('#filters').style.display = ['set','gen','share','msg','reports','guide','obs','gal','struct','today'].includes(S.tab)?'none':'flex';
  const v=$('#view'); if(S.tab==='gen') drawPreview(); else { $('#paperWrap').style.display='none'; }
  if(!S.reports.length && S.tab!=='set'){ v.innerHTML=emptyView(); wireDrop(); return; }
  ({share:EV.vEvidence,overview:vOverview,subs:vSubs,acts:vActs,chain:vChain,rfi:vRfi,reports:vReports,gen:vGen,msg:MS.vMessages,reg:ISS.vRegister,set:vSet,obs:F.vObs,guide:F.vGuide,gal:GL.vGallery,qa:QA.vQuality,rain:QA.vRain,map:MP.vMap,struct:GL.vStructures,today:TD.vToday}[S.tab])(v);
  wireCommon(v);
}
function emptyView(){
  return `<div class="card" style="max-width:860px"><h2>Welcome to SiteBoard</h2><p class="sub">Three steps to see your site reports. Report files stay on your computer; the page only reads them.</p>
   <ol style="line-height:1.7;padding-left:20px"><li><b>Prepare the folder.</b> The folder on this computer that holds the SDR PDF reports (sub-folders are fine).</li><li><b>Connect it.</b> Press the button below and choose the folder, then Allow.</li><li><b>Check the health card.</b> Open <i>Report files</i> to see how many reports were read, duplicates, and whether the folder needs tidying.</li></ol>
   <div id="drop" class="drop">${HAS_FS?'<button class="btn pri" id="bConn2">Connect reports folder</button><p>Chrome, Edge or Brave (with folder access enabled) on a computer. The folder is remembered; next time press Reconnect once.</p>':'<p>This browser cannot keep a folder connection. Use “Select reports folder” above, or drop PDF files here.</p>'}<p>…or drag &amp; drop PDF files here</p></div>${fsNotice()}</div>`;
}
function wireDrop(){
  const b=$('#bConn2'); if(b) b.onclick=connect; const d=$('#drop'); if(!d) return;
  d.ondragover=(e)=>{e.preventDefault();d.classList.add('over');}; d.ondragleave=()=>d.classList.remove('over');
  d.ondrop=async(e)=>{ e.preventDefault(); d.classList.remove('over'); const fs=[...e.dataTransfer.files]; if(fs.length) fromFiles(fs); };
}
function wireCommon(root){
  root.querySelectorAll('[data-ref]').forEach(el=>el.onclick=()=>openReport(el.dataset.ref));
}
const pct=(x)=>x==null?'–':Math.round(x*100)+'%';
function kpi(label,val,note='',cls=''){ return `<div class="card kpi ${cls}"><div class="l">${label}</div><div class="v">${val}</div><div class="n">${note}</div></div>`; }
const refLink=(r)=>`<span class="lnk" data-ref="${esc(r.ref)}">${esc(r.ref)}</span>`;

function applyTheme(){ const t=S.settings.theme; if(t) document.documentElement.dataset.theme=t; else delete document.documentElement.dataset.theme; }

// ------------------------------------------------------------------ drawer
function drawer(html){ $('#drawer').innerHTML=`<div style="display:flex;justify-content:flex-end"><button class="btn sm" id="dx">Close ✕</button></div>${html}`; $('#drawer').style.display='block'; $('#dbg').style.display='block'; $('#dx').onclick=closeDrawer; $('#drawer').scrollTop=0; }
function closeDrawer(){ $('#drawer').style.display='none'; $('#dbg').style.display='none'; }
function openList(title,rs){ drawer(`<h3>${esc(title)}</h3><table class="t"><tbody>${rs.map(r=>`<tr><td>${refLink(r)}</td><td>${r.items.length} items</td></tr>`).join('')}</tbody></table>`); wireCommon($('#drawer')); }
async function openReport(ref){
  const r=S.reports.find(x=>x.ref===ref); if(!r) return;
  drawer(`<h3>${esc(r.ref)}${r.rev>1?' Rev. '+r.rev:''}</h3>${r.rtype||r.subj?`<p style="margin:0 0 4px"><b>${esc(RTYPE[r.rtype]||'')}</b>${r.subj?' · '+esc(r.subj):''}</p>`:''}<p class="sub">${A.fmtDate(r.date,true)} · ${esc(r.reporter)}, ${esc(r.role)} · ${esc(r.zoneLabel)} · Weather: ${esc(r.weatherRaw)} · ${r.pages} pages · generator v${esc(r.version)}<br>File: ${esc(r.path)}</p><div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px"><button class="btn" id="orPdf">Open PDF</button><button class="btn pri" id="orCm">Comment / send via WhatsApp</button></div>${r.warnings.map(w=>`<div class="alert warn">${esc(w)}</div>`).join('')}
   <div class="ph-grid">${r.items.map(it=>`<div class="ph"><img alt="" data-n="${it.no}"><div class="cap"><b>${String(it.no).padStart(2,'0')} ${esc(it.activity)}</b> ${it.time?'· '+esc(it.time):''}<br>${esc(it.bq)}${it.bq?' · ':''}${esc(it.location)}${it.structure?' · '+esc(it.structure):''}<br>${esc(it.status)}${it.rfi?' · RFI '+esc(it.rfi):''}${it.remarks?'<br><i>'+esc(it.remarks)+'</i>':''}<br><button class="btn sm" data-cm="${it.no}" style="margin-top:4px">Comment…</button></div></div>`).join('')}</div>`);
  $('#orPdf').onclick=()=>MS.openPdf(r); $('#orCm').onclick=()=>MS.composeForReport(r);
  document.querySelectorAll('#drawer [data-cm]').forEach(b=>b.onclick=()=>MS.composeForItem(r,r.items.find(i=>i.no==b.dataset.cm)));
  for(const it of r.items){ const img=$(`#drawer img[data-n="${it.no}"]`); if(!img) continue; loadInto(img,r,it); }
}

// ------------------------------------------------------------------ workspaces
function openWorkspaces(){
  const act=wsActive(); const w=S.settings.ws||{};
  drawer(`<h3>Workspace</h3><p class="sub">A workspace is one reports folder: for example your CST folder, or the WPC folder you monitor. Each keeps its own project details, team, memo numbering and register. Switching reloads SiteBoard.</p>
   <table class="t"><tbody>${wsAll().map(x=>`<tr><td><b>${esc(x.name)}</b>${x.id===act.id?' <span class="badge ok">open</span>':''}<div class="sub" style="margin:0">Last used ${new Date(x.last||x.created).toLocaleDateString('en-GB')}</div></td><td style="text-align:right;white-space:nowrap">${x.id===act.id?'':`<button class="btn sm" data-sw="${x.id}">Switch</button> `}<button class="btn sm" data-rn="${x.id}">Rename</button> ${wsAll().length>1&&x.id!==act.id?`<button class="btn sm" data-rm="${x.id}">Remove</button>`:''}</td></tr>`).join('')}</tbody></table>
   <div class="frm" style="margin-top:12px"><label class="fld" style="grid-column:1/-1">New workspace name<input id="wsN" placeholder="e.g. WPC daily reports"></label></div><button class="btn pri" id="wsAdd" style="margin-top:8px">Create and connect its folder</button>
   <p class="sub" style="margin-top:12px">After switching, press <b>Connect folder</b> and choose that team's reports folder. Set the team and your profile in Settings.</p>`);
  document.querySelectorAll('#drawer [data-sw]').forEach(b=>b.onclick=()=>wsSwitch(b.dataset.sw));
  document.querySelectorAll('#drawer [data-rn]').forEach(b=>b.onclick=()=>{ const n=prompt('Workspace name',wsAll().find(x=>x.id===b.dataset.rn).name); if(n){ wsRename(b.dataset.rn,n); openWorkspaces(); render(); } });
  document.querySelectorAll('#drawer [data-rm]').forEach(b=>b.onclick=()=>{ if(confirm('Remove this workspace from this browser? The reports folder itself is not touched.')){ wsRemove(b.dataset.rm); openWorkspaces(); } });
  $('#wsAdd').onclick=()=>{ const id=wsAdd($('#wsN').value||'New workspace'); wsSwitch(id); };
}

// ------------------------------------------------------------------ tooltip
const tip=$('#tip');
document.addEventListener('mousemove',(e)=>{ const t=e.target.closest&&e.target.closest('[data-tip]'); if(!t){ tip.style.display='none'; return; }
  tip.textContent=t.getAttribute('data-tip'); tip.style.display='block'; const w=tip.offsetWidth, h=tip.offsetHeight;
  tip.style.left=Math.min(innerWidth-w-8,e.clientX+14)+'px'; tip.style.top=Math.min(innerHeight-h-8,e.clientY+14)+'px'; });
$('#dbg').onclick=closeDrawer;
window.addEventListener('beforeprint',()=>closeDrawer());
const openEvidence=(options)=>EV.open(options);
const GL=makeGallery({S,$,drawer,wireCommon,refLink,resolveRange,openReport,saveLS,render,openEvidence});
const TD=makeToday({S,$,GL});
const ISS=makeIssued({S,$,drawer,saveLS,render}); S.ISS=ISS;
const MS=makeMessages({S,$,drawer,closeDrawer,saveLS,refLink,wireCommon,openReport,ISS}); S.MS=MS;
const MP=makeMap({S,$,drawer,resolveRange,inRange,MS,openReport,saveLS,render,openEvidence});
const SN=makeSnapshot({S,$,drawer,resolveRange,inRange,MS,saveLS,openEvidence});
const EV=makeEvidence({S,$,render,saveLS,resolveRange});
const FD=makeFolders({S,saveLS}); S.FD=FD;
const QA=makeQuality({S,$,render,saveLS,refLink,wireCommon,resolveRange,drawer,MS,openReport}); S.QA=QA;
MP.setSnapshot(SN); SN.setMapProvider(MP);
const F=makeFeatures({S,$,render,drawer,closeDrawer,refLink,wireCommon,saveLS,refresh});
// views moved to js/views/ in v0.12
const VMON=makeMonitor({$,F,MP,S,SN,closeDrawer,drawer,inRange,kpi,openList,pct,refLink,render,resolveRange,saveLS,today}); const {vOverview,vSubs}=VMON;
const VSITE=makeSiteViews({$,S,inRange,refLink,render}); const {vActs,vChain,vRfi}=VSITE;
const VFILES=makeFiles({F,S,refLink}); const {vReports}=VFILES;
const VGEN=makeGenerate({$,ISS,MS,QA,S,bounds,render,saveLS}); const {vGen,drawPreview}=VGEN;
const VSET=makeSettings({$,F,FD,ISS,S,SDR_URL,applyProjectSettings,applyTheme,loadQR,refresh,render,saveLS}); const {vSet}=VSET;
$('#gs').oninput=(e)=>{ clearTimeout(F._t); F._t=setTimeout(()=>F.openSearch(e.target.value),250); };
window.__wp12={S,render,fromFiles,F,MP,SN,EV,applyTeam,refresh,applyProjectSettings};
applyProjectSettings(false);
$('#menu').onclick=()=>document.body.classList.toggle('nav-open'); $('#navbg').onclick=()=>document.body.classList.remove('nav-open');
$('#thm').onclick=()=>{ const dark=document.documentElement.dataset.theme?document.documentElement.dataset.theme==='dark':matchMedia('(prefers-color-scheme:dark)').matches; S.settings.theme=dark?'light':'dark'; applyTheme(); saveLS(); };
$('#verTag').textContent=`v${VERSION}`;
applyTheme(); boot(); startPwa();
