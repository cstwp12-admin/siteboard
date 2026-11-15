// More than one reports folder in a workspace (for example the CST folder and the WPC folder). The first (main) folder
// keeps the shared settings file, memo register and issued files; extra folders are read only. Each folder can be tagged
// with a team; the tag is applied to every report read from it, so views, filters and reports can tell the teams apart.
import { dbGet, dbPut } from './db.js';
import { listHandle } from './scanner.js';
import { esc } from './charts.js';
import { TEAMS } from './workspace.js';

export const PREFIX='@';                       // extra-folder paths: "@<id>/<path in folder>"
export function makeFolders(ctx){
  const { S, saveLS } = ctx;
  S.folders=S.folders||[];                     // [{id,name,team,handle}]
  async function load(){ const f=await dbGet('meta','folders'); S.folders=Array.isArray(f)?f.filter(x=>x&&x.handle):[]; return S.folders; }
  const persist=()=>dbPut('meta','folders',S.folders.map(({id,name,team,handle})=>({id,name,team,handle})));
  const folderOf=(path)=>{ const m=String(path||'').match(/^@([^/]+)\//); return m? S.folders.find(f=>f.id===m[1])||null : null; };
  // list PDFs in every connected folder (main folder first)
  async function listAll(main){
    const out=main? await listHandle(main) : [];
    for(const f of S.folders){ let q='denied'; try{ q=await f.handle.queryPermission({mode:'read'}); }catch(_){}
      // stop rather than read a partial set: missing folders would drop their reports from the cache
      if(q!=='granted'){ f.needPerm=true; const e=new Error(`Permission needed for folder “${f.name}”`); e.name='NotAllowedError'; throw e; }
      f.needPerm=false; const es=await listHandle(f.handle); for(const e of es) out.push({...e,path:`${PREFIX}${f.id}/${e.path}`}); f.count=es.length; }
    return out;
  }
  // folder team tags override the team written in the report (an empty tag keeps the report's own team)
  function applyTags(reports){
    const mainTeam=S.settings.mainTeam||'';
    for(const r of reports){ if(r.teamOrig===undefined) r.teamOrig=r.team||''; const f=folderOf(r.path); const tag=f? f.team : mainTeam;
      r.team=tag||r.teamOrig; r.folder=f? f.name : (S.mainName||'Main folder'); }
    return reports;
  }
  async function add(){
    const h=await window.showDirectoryPicker({id:'wp12-reports-extra',mode:'read'});
    if(S.folders.some(f=>f.name===h.name)||S.mainName===h.name){ if(!confirm(`A folder named “${h.name}” is already connected. Add it anyway?`)) return false; }
    const guess=TEAMS.find(t=>new RegExp('\\b'+t+'\\b','i').test(h.name.replace(/[_-]/g,' ')))||'';
    S.folders.push({id:'f'+Date.now().toString(36),name:h.name,team:guess,handle:h}); await persist(); return true;
  }
  async function remove(id){ S.folders=S.folders.filter(f=>f.id!==id); await persist(); }
  async function setTeam(id,team){ if(id==='main'){ S.settings.mainTeam=team; saveLS(); return; } const f=S.folders.find(x=>x.id===id); if(f){ f.team=team; await persist(); } }
  async function requestAll(){ let ok=true; for(const f of S.folders){ try{ const p=await f.handle.requestPermission({mode:'read'}); f.needPerm=p!=='granted'; if(f.needPerm) ok=false; }catch(_){ ok=false; } } return ok; }
  async function needPerm(){ for(const f of S.folders){ try{ if(await f.handle.queryPermission({mode:'read'})!=='granted') return true; }catch(_){ return true; } } return false; }
  function card(){
    const opts=(v)=>`<option value="">From the report</option>${TEAMS.map(t=>`<option ${v===t?'selected':''}>${t}</option>`).join('')}${v&&!TEAMS.includes(v)?`<option selected>${esc(v)}</option>`:''}`;
    const row=(id,name,team,extra,cnt)=>`<div class="row"><b style="min-width:180px">${esc(name)}</b>${cnt!=null?`<span class="sub" style="margin:0">${cnt} PDF</span>`:''}<span class="sp" style="flex:1"></span><label class="fld" style="flex-direction:row;align-items:center;gap:6px;margin:0">Team <select data-ftm="${id}">${opts(team)}</select></label>${extra}</div>`;
    return `<div class="card"><h2>Report folders</h2><div class="sub">Add the folder of another team (for example WPC) to see all submissions together instead of switching workspaces. Tag each folder with its team: the dashboard, the team filter and generated reports then keep the teams apart. The main folder keeps the shared settings file and issued files; added folders are only read.</div>
      <div class="fold-list" style="margin-top:8px">${row('main',(S.mainName||'Main folder')+' (main)',S.settings.mainTeam||'','',null)}
      ${S.folders.map(f=>row(f.id,f.name,f.team,`${f.needPerm?'<span class="badge">needs permission</span>':''}<button class="btn sm" data-frm="${f.id}">Remove</button>`,f.count)).join('')}</div>
      <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap"><button class="btn" id="fAdd" ${S.dirHandle?'':'disabled title="Connect the main reports folder first"'}>Add another folder…</button>${S.folders.some(f=>f.needPerm)?'<button class="btn pri" id="fPerm">Allow access to added folders</button>':''}<span class="sub" id="fMsg" style="margin:0"></span></div></div>`;
  }
  function wire(root,after){
    root.querySelectorAll('[data-ftm]').forEach(s=>s.onchange=async()=>{ await setTeam(s.dataset.ftm,s.value); after(true); });
    root.querySelectorAll('[data-frm]').forEach(b=>b.onclick=async()=>{ if(!confirm('Stop reading this folder? Its files are not changed.')) return; await remove(b.dataset.frm); after(true); });
    const a=root.querySelector('#fAdd'); if(a) a.onclick=async()=>{ try{ if(await add()) after(true); }catch(e){ if(e.name!=='AbortError') root.querySelector('#fMsg').textContent='Could not add the folder: '+e.message; } };
    const p=root.querySelector('#fPerm'); if(p) p.onclick=async()=>{ await requestAll(); after(true); };
  }
  return { load, listAll, applyTags, add, remove, setTeam, requestAll, needPerm, card, wire, folderOf };
}
