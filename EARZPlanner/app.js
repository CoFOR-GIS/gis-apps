(function(){'use strict';
const C=window.EARZPlanCore,cfg=window.EARZ_CONFIG,$=id=>document.getElementById(id),keys=['mains','manholes'];
if(!C||!cfg||cfg.requireAuthForRead!==true){$('message').textContent='Planner configuration did not load. Refresh or use the existing dashboard.';return;}
const state={assets:[],plans:new Map(),selected:new Set(),staged:new Map(),page:0,busy:false,ready:false,unknownSave:false,year:cfg.defaultFiscalYear,detail:null,writeReady:false,user:null,showAll:false,lastSel:0,lastSave:null};let layers={},lvs={},tables={},map,view,highlight=[],loadPlansFn=null;
// R8 (Ernie 2026-12-04): the chosen fiscal year survives a reload in this browser tab (sessionStorage only).
try{const k=Number(sessionStorage.getItem('earzFY'));if(Number.isInteger(k)&&k>=2000&&k<=2100)state.year=k;}catch(e){}
function say(s,error=false){$('message').textContent=s;$('message').classList.toggle('error',error);document.dispatchEvent(new CustomEvent('earz:message',{detail:{text:s,error}}));}
function displayLabel(a){return a.kind==='mains'&&!a.attributes.Identifier?'Main (map reference '+a.oid+')':a.label;}
function node(tag,txt,parent,cls){const e=document.createElement(tag);if(txt!==null)e.textContent=txt;if(cls)e.className=cls;parent?.append(e);return e;}
function uuid(){if(crypto.randomUUID)return crypto.randomUUID();const b=crypto.getRandomValues(new Uint8Array(16));b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;const h=[...b].map(v=>v.toString(16).padStart(2,'0')).join('');return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);}
function selectedAssets(){return state.assets.filter(a=>state.selected.has(a.key));}
// R5: end manholes. ends: main key -> EARZ manhole keys at its two end vertices (nearest within ~8 m; no source
// attribute links mains to manholes). autoBy: manhole key -> set of selected mains that added it. A manhole added
// this way stays selected while ANY selected main still touches it; manholes picked by the user are never auto-removed.
let ends=new Map();const autoBy=new Map();
// Identifier = '<upstream MH>_<downstream MH>' (downstream may be a lift station BHLS/TFLS or WWTP, which are not manholes).
// Ernie 2026-12-03. Identifier match is used first; geometry (nearest manhole within ~8 m of each end vertex) fills gaps,
// e.g. where the public view hides the Identifier. linkStats records which method linked each end.
/* facility codes (Ernie 2026-12-04) */ const NON_MH=/^(BHLS|TFLS|SFLS|SELS|TSLS|DM1LS|DM2LS|DME\d|IYLS|WWTP|STUB\w*)$/i;let linkStats={};
function mhNum(v){return String(v??'').trim().toUpperCase();}
function linkEnds(){ends=new Map();linkStats={identifier:0,geometry:0,facility:0,unmatched:0,mains:0};const mh=state.assets.filter(a=>a.kind==='manholes'&&Number.isFinite(a.feature?.geometry?.x));const byNum=new Map();for(const h of mh){const n=mhNum(h.attributes.Manhole_Num);if(n)byNum.set(n,h);}const tol=9;
 const near=(x,y)=>{let best=null,bd=tol;for(const h of mh){const d=Math.hypot(h.feature.geometry.x-x,h.feature.geometry.y-y);if(d<=bd){bd=d;best=h;}}return best;};
 for(const m of state.assets.filter(a=>a.kind==='mains')){linkStats.mains++;const hit=new Set(),id=String(m.attributes.Identifier||'').trim(),parts=/^[^_]+_[^_]+$/.test(id)?id.split('_').map(mhNum):null;const p=m.feature?.geometry?.paths,last=p?.length?p[p.length-1]:null;const pts=p?.length&&p[0].length?[p[0][0],last[last.length-1]]:[];
  for(let i=0;i<2;i++){const want=parts?.[i];if(want&&NON_MH.test(want)){linkStats.facility++;continue;}const byId=want?byNum.get(want):null;if(byId){hit.add(byId.key);linkStats.identifier++;continue;}const g=pts[i]?near(pts[i][0],pts[i][1]):null;if(g){hit.add(g.key);linkStats.geometry++;}else linkStats.unmatched++;}
  ends.set(m.key,[...hit]);}}
function withEnds(){return $('withManholes')?$('withManholes').checked:true;}
function selectAsset(a){if(a.kind==='manholes'){state.selected.add(a.key);autoBy.delete(a.key);return;}state.selected.add(a.key);if(!withEnds())return;for(const mk of ends.get(a.key)||[]){if(!state.selected.has(mk)){state.selected.add(mk);autoBy.set(mk,new Set([a.key]));}else autoBy.get(mk)?.add(a.key);}}
function deselectAsset(a){state.selected.delete(a.key);if(a.kind==='manholes'){autoBy.delete(a.key);return;}for(const mk of ends.get(a.key)||[]){const s=autoBy.get(mk);if(s){s.delete(a.key);if(!s.size){autoBy.delete(mk);state.selected.delete(mk);}}}}
function toggleAsset(a){state.selected.has(a.key)?deselectAsset(a):selectAsset(a);}
// Discard late map results after a selection has been cleared or replaced.
let selectionVersion=0;
function clearSel(){selectionVersion++;state.selected.clear();autoBy.clear();}

// Saved plans have an explicit membership. Route-building defaults do not apply here.
function chooseSaved(entries,append=false,edit=false){
 if(state.busy||!state.ready||!entries.length)return;
 const wanted=new Set();
 for(const {a,p,latest,draft} of entries){
  const active=draft?state.staged.get(a.key)?.attributes:state.plans.get(a.key);
  if(!latest||!active||active.RevisionKey!==p.RevisionKey||(draft&&active!==p))return;
  wanted.add(a.key);
 }
 if(!append){
  const removed=[...state.selected].filter(key=>!wanted.has(key)).length;
  if(removed&&!confirm('Replace your selection with '+wanted.size+' '+(wanted.size===1?'asset':'assets')+'? This removes '+removed+' other '+(removed===1?'asset':'assets')+' from the selection. Your draft stays unchanged.'))return;
  clearSel();
 }else selectionVersion++;
 for(const key of wanted){
  state.selected.add(key);
  autoBy.delete(key);
 }
 state.page=0;
 state.showAll=false;
 render();
 const total=state.selected.size;
 say(total+(total===1?' asset selected.':' assets selected.')+' No end manholes added automatically. Choose Set schedule to plan the selection.');
 if(edit){$('planLaunch').click();return;}
 if(!append){
  closeSaved();
  $('planLaunch').focus();
 }
}

function visible(){return state.assets.filter(a=>C.matches(a,{kind:$('kind').value,status:$('filterStatus').value,search:$('search').value.trim()},state.plans.get(a.key)));}
function updateDates(){const d=C.dates(state.year);$('dates').textContent=d.label;$('targetMonth').min=d.start.slice(0,7);$('targetMonth').max=d.end.slice(0,7);}
function dirty(){return state.staged.size>0;}
function orderedSelection(){const by=new Map(state.assets.map(a=>[a.key,a]));return [...state.selected].map(k=>by.get(k)).filter(Boolean);}
function render(){const rows=visible();if(!state.selected.size)state.showAll=false;const order=orderedSelection(),showSel=order.length>0&&!state.showAll,listRows=showSel?[...order].reverse():rows;if(showSel&&order.length!==state.lastSel)state.page=0;state.lastSel=order.length;const pages=Math.max(1,Math.ceil(listRows.length/20));state.page=Math.min(state.page,pages-1);const list=$('list');list.replaceChildren();for(const a of listRows.slice(state.page*20,state.page*20+20)){const row=node('div',null,list,'asset'),check=node('input',null,row);check.type='checkbox';check.checked=state.selected.has(a.key);check.id='asset-'+a.globalid;check.setAttribute('aria-label','Select '+a.label);check.onchange=()=>{check.checked?selectAsset(a):deselectAsset(a);updateSelection();render();};const label=node('label',null,row);label.htmlFor=check.id;if(showSel)node('span','#'+(order.indexOf(a)+1)+' added',label,'order');node('strong',displayLabel(a),label);node('small',a.kind==='mains'?(a.feet===null?'Length not recorded':Math.round(a.feet).toLocaleString()+' ft'):'Last recorded year: '+(a.legacyYear||'Unknown'),label);node('small','Legacy status: '+a.legacyStatus,label);const saved=state.plans.get(a.key),staged=state.staged.get(a.key);node('span',staged?'Draft: '+staged.attributes.Status:saved?.Status||'Unplanned',row,'badge');const tools=node('div',null,row,'asset-actions');const b=node('button','Locate',tools,'inspect');b.type='button';b.setAttribute('aria-label','Locate '+displayLabel(a)+' on map');b.onclick=()=>locate(a);const info=node('button','Info',tools,'inspect');info.type='button';info.setAttribute('aria-label','Information for '+displayLabel(a));info.onclick=()=>{detail(a);document.dispatchEvent(new CustomEvent('earz:asset'));};}
if(!listRows.length)node('p',state.ready?'No assets match these filters.':'Source records are loading or unavailable.',list,'caption');$('resultCount').textContent=showSel?order.length+' selected | newest first':rows.length+' matching';$('pageInfo').textContent=(state.page+1)+' / '+pages;$('previous').disabled=state.page===0;$('next').disabled=state.page>=pages-1;const m=C.metrics(state.assets,state.plans);$('mainCount').textContent=m.mains.toLocaleString();$('mainFeet').textContent=Math.round(m.feet).toLocaleString()+(m.missingLength?' | incomplete':'');$('mhCount').textContent=m.manholes.toLocaleString();$('planCount').textContent=state.plans.rows?m.planned.toLocaleString():'Unavailable';for(const k of keys)if(state.ready&&!state.busy&&lvs[k]){const ids=rows.filter(a=>a.kind===k).map(a=>a.oid);lvs[k].filter=ids.length?{objectIds:ids}:{where:'1=0'};}$('selectFiltered').disabled=!state.ready||state.busy;$('stage').disabled=!state.selected.size||state.busy||state.unknownSave;$('save').disabled=!dirty()||!state.writeReady||state.busy||state.unknownSave;$('export').disabled=!dirty()||state.busy;$('discard').disabled=!dirty()||state.busy;$('refresh').disabled=state.busy;$('fy').disabled=state.busy||state.unknownSave;$('draftCount').textContent=state.staged.size?state.staged.size+(state.staged.size===1?' draft entry for FY ':' draft entries for FY ')+state.year+'. '+(state.writeReady?'Review before saving.':'Download a recovery file to resume later.'):'No changes staged.';updateSelection();renderSaved();drawPlanColors();document.dispatchEvent(new CustomEvent('earz:state'));}
// ---- R8 saved plan: summary line, workload sidebar, map colours (Ernie 2026-12-04) ----
const STATUS_COLOR={'Proposed':'#7b5cb8','Scheduled':'#1d6fd8','In progress':'#d97a00','Completed':'#0f766e','Deferred':'#b42318'};
const byKey=()=>new Map(state.assets.map(a=>[a.key,a]));
function when(v){const d=typeof v==='number'?new Date(v):null;return d&&!isNaN(d)?d.toLocaleString([], {month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'}):'';}
function savedEntries(history){const assets=byKey(),out=[];if(history){for(const r of state.plans.rows||[]){const a=assets.get(C.assetKey(r.kind,r.AssetGlobalID));if(a)out.push({a,p:r,latest:state.plans.get(a.key)?.RevisionKey===r.RevisionKey});}}else for(const [k,p] of state.plans){const a=assets.get(k);if(a)out.push({a,p,latest:true});}
 return out.sort(orderEntries);}
// The selected FY runs October through September. The planning clock is Central Time.
const centralDate=new Intl.DateTimeFormat('en-US',{year:'numeric',month:'2-digit',timeZone:'America/Chicago'});
function centralMonth(date=new Date()){
 const parts=centralDate.formatToParts(date),value=k=>parts.find(p=>p.type===k).value;
 return value('year')+'-'+value('month');
}
let planReadAt=null,planStale=false;
function markPlanRead(){
 planReadAt=new Date();
 planStale=false;
}
function setMonths(){
 const input=$('savedMonth');
 if(input.dataset.year===String(state.year))return;
 input.dataset.year=String(state.year);
 input.replaceChildren(new Option('All months',''),new Option('This month','now'),new Option('No month','none'),new Option('Past target','past'));
 for(let i=0;i<12;i++){
  const d=new Date(state.year-1,9+i,1);
  const key=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
  input.add(new Option(d.toLocaleDateString('en-US',{month:'short',year:'numeric'}),key));
 }
 input.value='';
}
function matchesMonth(p,month,now){
 if(!month)return true;
 if(month==='none')return !p.TargetMonth;
 if(month==='past')return !!p.TargetMonth&&p.TargetMonth<now&&p.Status!=='Completed';
 return p.TargetMonth===(month==='now'?now:month);
}
function workload(drafts=$('includeDrafts').checked,applyFilters=true){
 const hist=applyFilters&&!drafts&&$('savedHistory').checked;
 const kind=$('savedKind').value,status=$('savedStatus').value,month=$('savedMonth').value;
 const priority=$('savedPriority').value,q=$('savedSearch').value.trim().toLowerCase(),now=centralMonth();
 let entries=savedEntries(hist);
 if(drafts){
  const merged=new Map(entries.map(e=>[e.a.key,e]));
  for(const [key,d] of state.staged)merged.set(key,{a:d.asset,p:d.attributes,latest:true,draft:true});
  entries=[...merged.values()].sort(orderEntries);
 }
 if(!applyFilters)return {current:entries};
 const candidates=entries.filter(({a,p})=>
  (!kind||a.kind===kind)&&(!priority||(p.Priority||'Routine')===priority)&&matchesMonth(p,month,now)&&
  (!q||[displayLabel(a),p.Note,p.DeferralReason,p.Creator,a.attributes.Material].some(v=>String(v||'').toLowerCase().includes(q))));
 const filtered=candidates.filter(e=>!status||e.p.Status===status);
 const current=filtered.filter(e=>e.latest),older=filtered.filter(e=>!e.latest);
 return {drafts,hist,month,now,status,candidates,current,older,list:[...current,...older]};
}
function showWorkload(w){
 const {drafts,hist,month,now,status,current,older}=w;
 const totals=C.metrics(current.map(e=>e.a),state.plans);
 const nDraft=current.filter(e=>e.draft).length;
 $('savedTitle').textContent=(drafts?'Workload':'Saved plan')+' | FY '+state.year;
 $('workDrafts').textContent=state.staged.size;
 $('workRefresh').textContent=(planStale?'Stale | ':'')+(planReadAt?'Read '+planReadAt.toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZone:'America/Chicago'})+' CT':'');
 $('workRefresh').classList.toggle('stale',planStale);
 $('savedHistory').disabled=drafts;
 $('workMatches').textContent=current.length+' current '+(current.length===1?'match':'matches')+(drafts?' | '+nDraft+' local':'');
 $('workMains').textContent=totals.mains.toLocaleString();
 $('workMainLabel').textContent=totals.mains===1?'main':'mains';
 $('workHoleLabel').textContent=totals.manholes===1?'manhole':'manholes';
 $('workHoles').textContent=totals.manholes.toLocaleString();
 $('workFeet').textContent=totals.missingLength===totals.mains&&totals.mains?'Unknown':Math.round(totals.feet).toLocaleString();
 const notes=[];
 if(unmatchedCount())notes.push('Matched assets only. '+unmatchedCount()+' excluded for GIS review.');
 if(totals.missingLength)notes.push('Known length only. Missing lengths: '+totals.missingLength+'.');
 if(older.length)notes.push(older.length+' earlier '+(older.length===1?'revision':'revisions')+' excluded from totals and selection.');
 if(month==='past')notes.push('Unfinished targets before '+now+' CT. Planning dates only.');
 if(month==='now')notes.push('Current month: '+now+' CT.');
 if(drafts)notes.push('Local edits replace saved entries here. History is available in saved-only mode.');
 const msg=$('workCaution');msg.textContent=notes.join(' ');msg.hidden=!notes.length;
 for(const b of document.querySelectorAll('#savedPanel [data-month]'))b.setAttribute('aria-pressed',String(month===b.dataset.month));
 $('onlyDeferred').setAttribute('aria-pressed',String(status==='Deferred'));
 $('clearWork').hidden=!(month||status||hist||$('savedKind').value||$('savedPriority').value||$('savedSearch').value);
 $('savedCsv').setAttribute('aria-label',drafts?'Download filtered workload CSV including drafts':hist?'Download filtered saved CSV including history':'Download filtered saved plan CSV');
}
function orderEntries(x,y){
 return x.a.kind.localeCompare(y.a.kind)||displayLabel(x.a).localeCompare(displayLabel(y.a),undefined,{numeric:true})||Number(y.p.Revision)-Number(x.p.Revision);
}
function unmatchedCount(){return state.plans.unmatched?.size||0;}
function reviewUnmatched(){
 const dialog=$('unmatchedDialog'),list=$('unmatchedList');
 if(state.busy||!unmatchedCount())return;
 $('unmatchedTitle').textContent='GIS review | FY '+state.year+' | '+unmatchedCount()+' unmatched';
 list.replaceChildren();
 const history=new Map();
 for(const row of state.plans.rows){
  const key=C.assetKey(row.kind,row.AssetGlobalID);
  if(!state.plans.unmatched.has(key))continue;
  if(!history.has(key))history.set(key,[]);
  history.get(key).push(row);
 }
 for(const [key,{kind,plan}] of state.plans.unmatched){
  const item=node('li',null,list);
  const head=node('div',null,item,'unmatched-head');
  node('strong',plan.AssetLabel||'No saved label',head);
  node('span',kind==='mains'?'Main':'Manhole',head);
  node('p',plan.Status+' | '+(plan.TargetMonth||'No target month')+' | Revision '+plan.Revision,item);
  node('code','Asset ID '+plan.AssetGlobalID,item);
  const rows=history.get(key);
  if(rows.length>1){
   const details=node('details',null,item);
   node('summary','Earlier revisions ('+(rows.length-1)+')',details);
   for(const r of rows.sort((a,b)=>b.Revision-a.Revision)){
    if(r.RevisionKey!==plan.RevisionKey)
     node('p','Revision '+r.Revision+' | '+(r.AssetLabel||'No saved label')+' | '+r.Status+' | '+(r.TargetMonth||'No target month'),details);
   }
  }
 }
 $('unmatchedRead').textContent=(planStale?'Stale data. ':'')+(planReadAt?'Read '+planReadAt.toLocaleString('en-US',{timeZone:'America/Chicago'})+' CT':'');
 dialog.showModal();
 list.scrollTop=0;
}
$('unmatchedOpen').onclick=reviewUnmatched;
function lastSaved(){let best=null;for(const r of state.plans.values())if(typeof r.CreationDate==='number'&&(!best||r.CreationDate>best.CreationDate))best=r;return best;}
function renderSaved(){const sumText=$('savedSummaryText'),open=$('savedOpen');if(!sumText)return;const connected=!!state.plans.rows;
 const missing=unmatchedCount();
 $('unmatchedNotice').hidden=!missing;
 $('unmatchedOpen').disabled=state.busy;
 $('unmatchedMessage').textContent=missing?
  (planStale?'Stale data. ':'')+'FY '+state.year+' | '+missing+' saved '+(missing===1?'asset is':'assets are')+' outside the current EARZ inventory. Totals and exports cover matched assets only.':'';
 if(missing)$('planCount').textContent=state.plans.size+' matched';
 if(!missing)$('unmatchedList').replaceChildren();
 if(!connected){sumText.textContent=state.user?'Saved plans have not loaded.':'Saved plans appear after staff sign-in.';open.hidden=true;}else{open.hidden=false;const latest=savedEntries(false),m=C.metrics(latest.map(e=>e.a),state.plans),lr=lastSaved();
  const len=m.feet<528?Math.round(m.feet).toLocaleString()+' ft':(m.feet/5280).toFixed(1)+' mi';sumText.textContent=latest.length?`Saved FY ${state.year}: ${m.mains} ${m.mains===1?'main':'mains'} (${len}) | ${m.manholes} ${m.manholes===1?'manhole':'manholes'}`:`No saved plan for FY ${state.year} yet`;
  if(missing)sumText.textContent=latest.length?'Matched assets only | '+sumText.textContent:'FY '+state.year+' | All saved assets need GIS review';
  sumText.title=latest.length&&lr?`Last saved ${when(lr.CreationDate)}${lr.Creator?' by '+lr.Creator:''}`:sumText.textContent;}
 $('railSaved').disabled=!connected||state.busy;const panel=$('savedPanel');if(panel.hidden)return;
 setMonths();
 const all=savedEntries(false),w=workload(),{hist,list,drafts}=w;
 showWorkload(w);
 const counts={};for(const e of w.candidates.filter(x=>x.latest))counts[e.p.Status]=(counts[e.p.Status]||0)+1;const chips=$('savedChips');chips.replaceChildren();for(const s of C.statuses){const b=node('button',null,chips,'chip'+($('savedStatus').value===s?' on':''));b.type='button';const i=node('i',null,b);i.style.background=STATUS_COLOR[s];node('span',s+' '+(counts[s]||0),b);b.setAttribute('aria-pressed',String($('savedStatus').value===s));b.onclick=()=>{$('savedStatus').value=$('savedStatus').value===s?'':s;filterSaved();$('savedChips').children[C.statuses.indexOf(s)].focus({preventScroll:true});};}
 const lr=lastSaved(),m=C.metrics(all.map(e=>e.a),state.plans);$('savedMeta').textContent=(missing?'Matched assets only | FY ':'Full FY ')+state.year+' saved plan | '+(all.length?`${all.length} saved ${all.length===1?'entry':'entries'}: ${m.mains} ${m.mains===1?'main':'mains'}, ${Math.round(m.feet).toLocaleString()} ft (${(m.feet/5280).toFixed(2)} mi), ${m.manholes} ${m.manholes===1?'manhole':'manholes'}.`+(lr?` Last saved ${when(lr.CreationDate)}${lr.Creator?' by '+lr.Creator:''}.`:''):missing?'All saved assets need GIS review.':`No saved entries for FY ${state.year}. Use Review draft to download your work.`);
 const body=$('savedRows'),scroll=$('savedScroll');
 const expanded=new Set([...body.querySelectorAll('details[open]')].map(d=>d.closest('li').dataset.key));
 const top=scroll.scrollTop;
 const focused=document.activeElement;
 const focusKey=body.contains(focused)?focused.closest('li')?.dataset.key:null;
 const action=focused.dataset?.action;
 const activeFilters=[$('savedKind').value,$('savedStatus').value,hist].filter(Boolean).length;
 $('savedFilters').textContent='Filters'+(activeFilters?' ('+activeFilters+')':'');
 body.replaceChildren();
 const displayed=list.slice(0,500);
 for(const e of displayed){
  const {a,p,latest,draft}=e,label=displayLabel(a);
  const card=node('li',null,body,latest?'saved-card':'saved-card older');
  card.dataset.key=p.RevisionKey;
  if(draft)card.classList.add('local');
  const heading=node('div',null,card,'card-head');
  node('strong',label,heading);
  const pill=node('span',p.Status,heading,'plan-status');
  pill.style.setProperty('--status',STATUS_COLOR[p.Status]||'#41506A');
  const meta=node('div',null,card,'card-meta');
  node('span',p.TargetMonth||'No month',meta);
  node('span',a.kind==='mains'?(a.feet===null?'Length unknown':Math.round(a.feet).toLocaleString()+' ft'):'Manhole',meta);
  node('span',p.Priority||'Routine',meta,p.Priority==='High'?'high':'');
  if(draft)node('span','Local draft',meta,'draft-tag');
  if(!latest)node('span','Earlier revision '+p.Revision,meta,'earlier');
  else if(state.selected.has(a.key))node('span','Selected',meta,'picked');
  const controls=node('div',null,card,'card-actions');
  function button(text,description,handler){
   const b=node('button',text,controls);
   b.type='button';b.dataset.action=text;b.setAttribute('aria-label',description);
   b.disabled=state.busy;b.onclick=handler;return b;
  }
  button('Locate','Locate '+label+' on map',()=>{
   lastLocated=p.RevisionKey;
   locate(a);
   if(matchMedia('(max-width:740px)').matches){
    $('backToSaved').focus({preventScroll:true});
    $('backToSaved').scrollIntoView({block:'start'});
   }else $('map').scrollIntoView({block:'nearest'});
  });
  if(latest){
   button('Select only','Select only '+label,()=>chooseSaved([e]));
   if(state.selected.size&&!state.selected.has(a.key))
    button('Add','Add '+label+' to the current selection',()=>chooseSaved([e],true));
   button('Edit','Edit schedule for '+label,()=>chooseSaved([e],false,true)).className='edit-plan';
  }
  const more=node('details',null,card);
  more.open=expanded.has(p.RevisionKey);
  const summary=node('summary','Details',more);
  summary.dataset.action='Details';summary.setAttribute('aria-label','Details for '+label+', revision '+p.Revision);
  node('p','Note: '+(p.Note||'None'),more);
  if(p.DeferralReason)node('p','Deferral reason: '+p.DeferralReason,more);
  if(draft)node('p','Local draft. Download a recovery file to keep it.',more);else node('p','Revision '+p.Revision+' | '+(p.Creator||'Unknown author')+' | '+(when(p.CreationDate)||'Time unavailable'),more);
 }
 scroll.scrollTop=top;
 if(focusKey){
  const active=[...body.children].find(li=>li.dataset.key===focusKey);
  const target=active&&[...active.querySelectorAll('[data-action]')].find(b=>b.dataset.action===action);
  (target||active?.querySelector('.edit-plan')||$('savedTitle')).focus({preventScroll:true});
 }
 $('savedEmpty').hidden=list.length>0;$('savedEmpty').textContent=missing&&!all.length&&!(drafts&&dirty())?'No saved assets match the current inventory. See GIS review.':!drafts&&dirty()&&!all.length?'No saved entries. Turn on Include local drafts to view your workload.':all.length||(drafts&&dirty())?'No entries match these filters.':'No plan entries for this fiscal year.';const current=displayed.filter(e=>e.latest);
 $('savedCount').textContent=displayed.length+(list.length>displayed.length?' of '+list.length:'')+' shown | '+state.selected.size+' selected';
 $('savedCsv').disabled=!list.length||state.busy||planStale;
 $('savedCsv').title=planStale?'Refresh data before downloading a CSV.':missing?'Matched assets only. Unmatched assets are excluded.':'';
 const bulk=$('savedSelect');
 bulk.disabled=!current.length||state.busy;
 bulk.textContent=current.length?'Select '+current.length+' current '+(current.length===1?'asset':'assets'):'No current assets';
 bulk.onclick=()=>chooseSaved(current);
}
let savedReturn=null,lastLocated=null;
function changeView(saved){
 $('savedPanel').hidden=!saved;
 $('assetPanel').hidden=saved;
 $('workspace').classList.toggle('show-saved',saved);
 $('savedOpen').setAttribute('aria-expanded',String(saved));
 $('railSaved').setAttribute('aria-pressed',String(saved));
 $('savedClose').setAttribute('aria-pressed',String(!saved));
}
function openSaved(trigger){
 if(!state.ready||!state.plans.rows)return;
 if(!$('exportPanel').hidden)$('exportClose').click();
 savedReturn=trigger||document.activeElement;
 changeView(true);
 renderSaved();
 $('savedTitle').focus({preventScroll:true});
 $('plannerRail').scrollIntoView({block:innerWidth<=740?'start':'nearest'});
}
function closeSaved(){
 if($('savedPanel').hidden)return;
 changeView(false);
 if(savedReturn?.isConnected&&!savedReturn.disabled)savedReturn.focus({preventScroll:true});
}
$('railSaved').onclick=e=>openSaved(e.currentTarget);
$('backToSaved').onclick=()=>{
 const card=[...$('savedRows').children].find(li=>li.dataset.key===lastLocated);
 const target=card?.querySelector('button')||$('savedTitle');
 target.focus({preventScroll:true});
 target.scrollIntoView({block:'center'});
};
$('savedWidth').onclick=e=>{
 const wide=$('workspace').classList.toggle('wide-saved');
 e.currentTarget.textContent=wide?'Narrow':'Widen';
 e.currentTarget.setAttribute('aria-pressed',String(wide));
};
$('savedFilters').onclick=e=>{
 $('savedTools').hidden=!$('savedTools').hidden;
 e.currentTarget.setAttribute('aria-expanded',String(!$('savedTools').hidden));
};
function filterSaved(){
 $('savedScroll').scrollTop=0;
 renderSaved();
}
$('clearWork').onclick=$('savedReset').onclick=()=>{
 for(const id of ['savedKind','savedStatus','savedSearch','savedMonth','savedPriority'])$(id).value='';
 $('savedHistory').checked=false;
 filterSaved();
 $('savedSearch').focus();
};
function savedCsv(){
 if(state.busy||!state.ready||planStale)return;
 const missing=unmatchedCount();
 renderSaved();
 const {hist,list,drafts}=workload();
 if(!list.length)return;
 const data=[['FiscalYear','AssetType','Asset','AssetGlobalID','LengthFt','Status','TargetMonth','Priority','Note','DeferralReason','Revision','CurrentRevision','SavedBy','SavedAt',...(drafts?['Source']:[]),...(missing?['UnmatchedAssetsExcluded']:[])],...list.map(({a,p,latest,draft})=>[state.year,a.kind,displayLabel(a),p.AssetGlobalID,a.kind==='mains'&&a.feet!==null?Math.round(a.feet):'',p.Status,p.TargetMonth,p.Priority,p.Note,p.DeferralReason,draft?'':p.Revision,draft?'':latest?'yes':'no',p.Creator||'',typeof p.CreationDate==='number'?new Date(p.CreationDate).toISOString():'',...(drafts?[draft?'LOCAL DRAFT - NOT SAVED':'Saved']:[]),...(missing?[missing]:[])])];const u=URL.createObjectURL(new Blob(['﻿'+C.csv(data)],{type:'text/csv;charset=utf-8'})),l=document.createElement('a');l.href=u;l.download='EARZ-FY'+state.year+(drafts?'-WORKLOAD-WITH-DRAFTS':'-SAVED-PLAN')+(hist?'-HISTORY':'')+(missing?'-MATCHED-ONLY':'')+'.csv';l.click();setTimeout(()=>URL.revokeObjectURL(u),10000);say((drafts?'Downloaded local workload for FY ':'Downloaded the saved plan for FY ')+state.year+' ('+list.length+(list.length===1?' row).':' rows).'));}
$('savedOpen').onclick=e=>openSaved(e.currentTarget);$('savedClose').onclick=()=>{closeSaved();$('savedClose').focus();};$('savedCsv').onclick=savedCsv;
for(const id of ['savedKind','savedStatus','savedHistory','savedPriority','savedMonth'])$(id).addEventListener('change',filterSaved);
$('includeDrafts').onchange=()=>{
 if($('includeDrafts').checked)$('savedHistory').checked=false;
 filterSaved();
};
for(const button of document.querySelectorAll('#savedPanel [data-month]')){
 button.onclick=()=>{
  const select=$('savedMonth');
  select.value=select.value===button.dataset.month?'':button.dataset.month;
  filterSaved();
 };
}
$('onlyDeferred').onclick=()=>{
 const select=$('savedStatus');
 select.value=select.value==='Deferred'?'':'Deferred';
 filterSaved();
};
$('savedSearch').addEventListener('input',filterSaved);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('savedPanel').hidden&&!document.querySelector('dialog[open]')&&$('boxSelect').getAttribute('aria-pressed')!=='true')closeSaved();});
let planGL=null,PlanGraphic=null,planSig='';
function drawPlanColors(){if(!planGL||!PlanGraphic)return;const on=$('planColors').checked;planGL.visible=on;$('planLegend').hidden=!on;if(!on)return;const assets=byKey(),items=[];for(const [k,p] of state.plans)if(!state.staged.has(k))items.push([k,p.Status,false]);for(const [k,d] of state.staged)items.push([k,d.attributes.Status,true]);const sig=state.year+'|'+items.map(x=>x.join(':')).join(',');if(sig===planSig)return;planSig=sig;planGL.removeAll();
 const gs=[];for(const [k,s,draft] of items){const a=assets.get(k),g=a?.feature?.geometry;if(!g)continue;const c=STATUS_COLOR[s]||'#41506A';gs.push(new PlanGraphic({geometry:g,attributes:{key:k},symbol:a.kind==='mains'?{type:'simple-line',color:c,width:5,cap:'round',style:draft?'short-dash':'solid'}:{type:'simple-marker',color:draft?[255,255,255,1]:c,size:10,outline:{color:draft?c:'#ffffff',width:draft?2.5:1.3}}}));}gs.sort((x,y)=>(x.symbol.type==='simple-marker')-(y.symbol.type==='simple-marker'));planGL.addMany(gs);}
$('planColors').addEventListener('change',drawPlanColors);$('exportOpen').addEventListener('click',()=>{
 $('exportOpen').dataset.fromList=String(!$('savedPanel').hidden);
 closeSaved();
});
function clearHighlight(){highlight.forEach(h=>h.remove());highlight=[];}
function updateSelection(){const aa=selectedAssets(),m=C.metrics(aa,state.plans);$('selection').textContent=aa.length?aa.length+(aa.length===1?' asset selected':' assets selected'):'No assets selected';$('selectionStats').textContent=aa.length?`${m.mains} mains | ${Math.round(m.feet).toLocaleString()} ft | ${m.manholes} manholes`:'Choose assets on the map or in the list.';const sm=$('selectionSummary');if(sm){sm.hidden=!aa.length;$('sumMains').textContent=m.mains.toLocaleString();$('sumFeet').textContent=Math.round(m.feet).toLocaleString();$('sumMiles').textContent='('+(m.feet/5280).toFixed(2)+' mi)';$('sumManholes').textContent=m.manholes.toLocaleString();$('sumMainsLbl').textContent=m.mains===1?'main':'mains';$('sumManholesLbl').textContent=m.manholes===1?'manhole':'manholes';$('sumNote').textContent=m.missingLength?m.missingLength+' selected main'+(m.missingLength>1?'s have':' has')+' no recorded length and '+(m.missingLength>1?'are':'is')+' not in the total.':'Length is from the GIS main geometry, in feet.';$('listMode').textContent=state.showAll?'Show selected only':'Show all assets';}clearHighlight();for(const k of keys)if(lvs[k]){const ids=aa.filter(a=>a.kind===k).map(a=>a.oid);if(ids.length)highlight.push(lvs[k].highlight(ids));}}
function detail(a){state.detail=a;const d=$('detail');d.replaceChildren();node('strong',displayLabel(a),d);node('span','Stable asset ID: '+a.globalid,d);node('p','Legacy inspection status: '+a.legacyStatus+'. '+(a.kind==='mains'?'A complete last-inspection date is not exposed by this view.':'Recorded inspection year: '+(a.legacyYear||'Unknown')+'.'),d);const p=state.plans.get(a.key);if(p)node('p','Saved FY'+state.year+': '+p.Status+' | revision '+p.Revision+(p.TargetMonth?' | '+p.TargetMonth:''),d);}
async function locate(a){detail(a);try{if(a.feature.geometry&&view)await view.goTo(a.kind==='manholes'?{target:a.feature.geometry,scale:1600}:a.feature.geometry);}catch(e){say('Map navigation unavailable: '+e.message,true);}}
// Capture the exact rows the dialog describes. A staged row takes precedence.
const scheduleFields=['Status','TargetMonth','Priority','Note','DeferralReason'];
const blankPlan={Status:'Proposed',TargetMonth:'',Priority:'Routine',Note:'',DeferralReason:''};
let editing=null;
function editRow(asset){
 const draft=state.staged.get(asset.key),saved=state.plans.get(asset.key);
 return {asset,draft,saved,current:draft?.attributes||saved};
}
function showScheduleInputs(){
 if(!editing)return;
 const {bulk,rows}=editing,status=$('planStatus').value;
 const deferred=status==='Deferred'||(!status&&rows.some(r=>r.current?.Status==='Deferred'));
 $('reasonActionLabel').hidden=!bulk||!deferred;
 $('deferralLabel').hidden=!deferred||(bulk&&$('reasonAction').value!=='set');
 $('deferral').disabled=$('deferralLabel').hidden;
 $('noteLabel').hidden=bulk&&$('noteAction').value!=='set';
 $('note').disabled=$('noteLabel').hidden;
 $('deferralHint').hidden=!rows.some(r=>r.current?.Status==='Deferred')||!status||status==='Deferred';
}
function prepareSchedule(){
 if(!state.ready||state.busy||state.unknownSave||!state.selected.size)return false;
 const rows=selectedAssets().map(editRow),bulk=rows.length>1;
 if(rows.length!==state.selected.size)return false;
 selectionVersion++;
 editing={rows,bulk,year:state.year};
 $('planForm').reset();
 const row=rows[0],v=row.current||blankPlan;
 const fresh=rows.filter(r=>!r.current).length;
 $('scheduleContext').textContent=bulk?
  'Keep existing preserves the value on each asset.'+(fresh?' '+fresh+' new '+(fresh===1?'asset starts':'assets start')+' as Proposed, Routine, with no month or note.':''):
  displayLabel(row.asset)+' · '+(row.draft?'From your draft':row.saved?'From the saved plan':'New plan');
 for(const id of ['planStatus','priority']){
  const keep=$(id).options[0];
  keep.hidden=keep.disabled=!bulk;
 }
 $('planStatus').value=bulk?'':v.Status;
 $('priority').value=bulk?'':v.Priority||'Routine';
 $('monthLabel').hidden=bulk;
 $('targetMonth').disabled=bulk;
 $('targetMonth').value=bulk?'':v.TargetMonth||'';
 $('monthActionLabel').hidden=!bulk;
 const month=$('monthAction');
 month.replaceChildren(new Option('Keep existing',''),new Option('Clear month','clear'));
 for(let i=0;i<12;i++){
  const date=new Date(state.year-1,9+i,1);
  const key=date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0');
  month.add(new Option(date.toLocaleDateString('en-US',{month:'long',year:'numeric'}),key));
 }
 month.value='';
 $('noteActionLabel').hidden=!bulk;
 $('noteAction').value=$('reasonAction').value='keep';
 $('note').value=bulk?'':v.Note||'';
 $('deferral').value=bulk?'':v.DeferralReason||'';
 $('scheduleOptions').open=bulk||!!row.current;
 $('stage').textContent=bulk?'Apply to draft':row.draft?'Update draft':'Add to draft';
 showScheduleInputs();
 return true;
}
for(const id of ['planStatus','noteAction','reasonAction'])$(id).onchange=showScheduleInputs;
$('scheduleDialog').addEventListener('close',()=>{if(!$('scheduleDialog').open)editing=null;});
function valuesFor(row,bulk){
 const old=row.current||blankPlan;
 const Status=$('planStatus').value||old.Status;
 const Priority=$('priority').value||old.Priority;
 const month=$('monthAction').value;
 const TargetMonth=bulk?(month==='clear'?'':month||old.TargetMonth):$('targetMonth').value;
 let Note=$('note').value;
 if(bulk){
  const action=$('noteAction').value;
  if(action==='keep')Note=old.Note;
  if(action==='clear')Note='';
  if(action==='set'&&!Note.trim())throw Error('Enter a plan note or choose Clear note.');
 }
 const DeferralReason=Status!=='Deferred'?'':bulk&&$('reasonAction').value==='keep'?old.DeferralReason:$('deferral').value;
 if(Status==='Deferred'&&!String(DeferralReason||'').trim())throw Error('Give a deferral reason for '+displayLabel(row.asset)+'.'+(bulk?' Choose Set reason for deferred assets.':''));
 return C.validateForm({Status,Priority,TargetMonth,Note,DeferralReason},state.year);
}
function stage(){
 if(state.busy||state.unknownSave||!state.ready)return;
 try{
  if(!editing||editing.year!==state.year||editing.rows.length!==state.selected.size||
   editing.rows.some(({asset,saved,draft})=>!state.selected.has(asset.key)||state.plans.get(asset.key)!==saved||state.staged.get(asset.key)!==draft))
   throw Error('The selection or plan changed. Close this window and reopen Set schedule.');
  const changeSet=uuid(),pending=[];
  for(const row of editing.rows){
   const {asset,draft,saved,current}=row;
   const v=valuesFor(row,editing.bulk);
   if(current){
    const prior=C.validateForm(current,state.year);
    if(scheduleFields.every(k=>v[k]===prior[k]))continue;
   }
   const base=draft?draft.baseline:saved;
   const attributes=C.makeRevision(asset,state.year,v,base,changeSet);
   attributes.GlobalID='{'+uuid().toUpperCase()+'}';
   pending.push({asset,baseline:base?{...base}:null,attributes,previous:current?C.validateForm(current,state.year):null});
  }
  if(!pending.length)throw Error('No changes to add. Change a field or cancel to keep your current plan.');
  // Validate the whole batch before changing the draft.
  for(const entry of pending)state.staged.set(entry.asset.key,entry);
  say('Added '+pending.length+(pending.length===1?' asset':' assets')+' to your draft. Review before '+(state.writeReady?'saving.':'downloading.'));
  render();
  document.dispatchEvent(new CustomEvent('earz:staged'));
 }catch(e){say(e.message,true);}
}
// Recovery files hold only the fields required to rebuild a draft against a loaded plan.
// No map geometry, authentication material, or automatic draft storage.
const recoveryFormat='EARZ-draft-v1',recoveryLimit=8*1024*1024;
function savedStamp(p){
 return p?JSON.stringify([p.RevisionKey,C.guid(p.GlobalID),p.EditDate]):null;
}
function rebindDraft(assets,plans){
 const current=new Map(assets.map(a=>[a.key,a])),next=new Map();
 for(const [key,entry] of state.staged){
  const asset=current.get(key),base=plans.get(key);
  if(!asset||savedStamp(base)!==savedStamp(entry.baseline))
   throw Error('Draft conflict for '+displayLabel(entry.asset)+'. The saved revision or asset scope changed. Download your work before comparing plans.');
  next.set(key,{...entry,asset,baseline:base?{...base}:null,attributes:{...entry.attributes,AssetLabel:asset.label.trim().slice(0,160)}});
 }
 return next;
}
function canRecover(){
 return !!state.user&&state.ready&&!state.busy&&!state.unknownSave&&!state.writeReady&&!!state.plans.rows;
}
function recoveryMessage(text,error=false){
 const msg=$('recoveryMessage');
 msg.className=error?'form-error':'review-notice';
 msg.textContent=text;msg.hidden=!text;
}
function downloadRecovery(){
 if(!canRecover()||!dirty())return;
 try{
  const entries=[...state.staged.values()].map(({asset,baseline,attributes})=>({
   kind:asset.kind,id:asset.globalid,base:savedStamp(baseline),fields:C.validateForm(attributes,state.year)
  }));
  const created=new Date().toISOString();
  const pack={format:recoveryFormat,account:state.user,year:state.year,created,entries};
  const file=new Blob([JSON.stringify(pack)],{type:'application/json'});
  if(file.size>recoveryLimit)throw Error('Draft exceeds the recovery size limit. Download the CSV and contact GIS.');
  const url=URL.createObjectURL(file),link=document.createElement('a');
  link.href=url;
  link.download='EARZ-FY'+state.year+'-DRAFT-'+created.replace(/[:.]/g,'-')+'.json';
  try{link.click();}finally{setTimeout(()=>URL.revokeObjectURL(url),10000);}
  recoveryMessage('Check your downloads for the JSON file. Store it in an approved staff location. Download a new copy after edits.');
 }catch(e){recoveryMessage(e.message,true);}
}
function exactKeys(value,keys){
 return value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
}
function readRecovery(text){
 const invalid='Choose an unmodified EARZ recovery JSON file. A CSV is for review only.';
 let pack;
 try{pack=JSON.parse(text);}catch{throw Error(invalid);}
 if(!exactKeys(pack,['format','account','year','created','entries'])||pack.format!==recoveryFormat||
    typeof pack.created!=='string'||!Number.isFinite(Date.parse(pack.created))||new Date(pack.created).toISOString()!==pack.created||
    !Array.isArray(pack.entries)||!pack.entries.length||pack.entries.length>state.assets.length)throw Error(invalid);
 if(pack.account!==state.user)throw Error('Open this file with the City account that downloaded it.');
 if(pack.year!==state.year){
  if(!Number.isInteger(pack.year)||pack.year<2000||pack.year>2100)throw Error(invalid);
  throw Error('This file is for FY '+pack.year+'. Keep a copy of any current draft before changing fiscal year.');
 }
 const assets=byKey(),next=new Map(),batch=uuid();
 for(const [i,row] of pack.entries.entries()){
  const bad='Check entry '+(i+1)+'. ';
  if(!exactKeys(row,['kind','id','base','fields'])||typeof row.id!=='string'||!keys.includes(row.kind)||
     !exactKeys(row.fields,scheduleFields)||!scheduleFields.every(k=>typeof row.fields[k]==='string'))throw Error(bad+invalid);
  const key=C.assetKey(row.kind,row.id),asset=assets.get(key),base=state.plans.get(key);
  if(!asset||asset.globalid!==row.id)throw Error(bad+'The asset is outside the loaded EARZ inventory.');
  if(next.has(key))throw Error(bad+'Duplicate asset in recovery file.');
  if(state.staged.has(key))throw Error(displayLabel(asset)+' is already in your draft. Open the file in a fresh planner tab to compare.');
  if(savedStamp(base)!==row.base)throw Error('Saved plan changed for '+displayLabel(asset)+'. Compare with the current plan before re-planning.');
  const attributes=C.makeRevision(asset,state.year,row.fields,base,batch);
  if(scheduleFields.some(k=>attributes[k]!==row.fields[k]))throw Error(bad+invalid);
  attributes.GlobalID='{'+uuid().toUpperCase()+'}';
  next.set(key,{asset,baseline:base?{...base}:null,attributes,previous:base?C.validateForm(base,state.year):null});
 }
 return {next,created:pack.created};
}
let recoveryRequest=0;
$('recoveryDownload').onclick=downloadRecovery;
$('recoveryOpen').onclick=()=>{if(canRecover())$('recoveryFile').click();};
$('reviewDialog').addEventListener('close',()=>{recoveryRequest++;$('recoveryFile').value='';recoveryMessage('');});
$('recoveryFile').onchange=async()=>{
 const file=$('recoveryFile').files[0];
 $('recoveryFile').value='';
 if(!file||!canRecover()||!$('reviewDialog').open)return;
 const ticket=++recoveryRequest,plans=state.plans,user=state.user,year=state.year;
 try{
  if(!file.size||file.size>recoveryLimit)throw Error('Choose a nonempty EARZ recovery file up to 8 MB.');
  recoveryMessage('Checking recovery file...');
  let text;
  try{text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());}
  catch{throw Error('Unable to read this recovery file. Select the original JSON download.');}
  if(ticket!==recoveryRequest||!$('reviewDialog').open)return;
  if(!canRecover()||plans!==state.plans||user!==state.user||year!==state.year)throw Error('The planner changed. Open the file again.');
  const {next,created}=readRecovery(text);
  const count=next.size+(next.size===1?' entry':' entries');
  if(!confirm('Add '+count+' from the FY '+year+' recovery file dated '+new Date(created).toLocaleString()+' to your local draft? Existing entries stay in place.')){
   recoveryMessage('Recovery canceled. Your draft is unchanged.');return;
  }
  state.staged=new Map([...state.staged,...next]);
  render();
  $('draftList').scrollTop=0;
  recoveryMessage('Restored '+count+'. Check the draft below. Nothing was saved online.');
 }catch(e){
  if(ticket===recoveryRequest)recoveryMessage(e.message+' No entries were imported.',true);
 }
};
function exportDraft(){if(!dirty())return;const headings=['DraftOnly','AssetType','AssetGlobalID','AssetLabel','FiscalYear','Status','TargetMonth','Priority','Note','DeferralReason'];const data=[headings,...[...state.staged.values()].map(({asset,attributes:a})=>[state.unknownSave?'SAVE OUTCOME UNVERIFIED':'NOT SAVED',asset.kind,a.AssetGlobalID,a.AssetLabel,a.FiscalYear,a.Status,a.TargetMonth,a.Priority,a.Note,a.DeferralReason])];const u=URL.createObjectURL(new Blob(['\uFEFF'+C.csv(data)],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=u;a.download='EARZ-FY'+state.year+'-UNSAVED-DRAFT.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),10000);say('Exported a draft review copy. It is not saved to the inspection program.');}
$('planForm').onsubmit=e=>{e.preventDefault();stage();};$('export').onclick=exportDraft;$('discard').onclick=()=>{if(confirm('Clear all entries from this draft?')){state.staged.clear();render();say('Draft cleared. Existing inspection records were not changed.');}};
$('selectFiltered').onclick=()=>{if(state.busy)return;visible().forEach(a=>selectAsset(a));render();};$('clear').onclick=()=>{clearSel();render();};$('listMode').onclick=()=>{state.showAll=!state.showAll;state.page=0;render();};$('previous').onclick=()=>{state.page--;render();};$('next').onclick=()=>{state.page++;render();};for(const id of ['search','kind','filterStatus'])$(id).addEventListener(id==='search'?'input':'change',()=>{state.page=0;render();});
$('fy').onchange=async()=>{
 const old=state.year,oldPlans=state.plans;
 if(state.busy){$('fy').value=old;return;}
 state.busy=true;
 try{
  const year=C.fy($('fy').value);
  if(year===old)return;
  if(dirty()&&!confirm('Changing fiscal year discards staged changes. Download a recovery file in Review draft first. Continue?')){$('fy').value=old;return;}
  render();state.year=year;
  if(state.user){
   if(!loadPlansFn)throw Error('Planning records are not connected yet');
   await loadPlansFn();
  }else state.plans=new Map();
  state.staged.clear();clearSel();state.lastSave=null;updateDates();setMonths();$('savedScroll').scrollTop=0;
  if($('exTitle').value==='EARZ Inspection Schedule FY'+old)$('exTitle').value='';
  try{sessionStorage.setItem('earzFY',String(year));}catch(e){}
 }catch(e){state.year=old;state.plans=oldPlans;$('fy').value=old;updateDates();say(e.message,true);}
 finally{state.busy=false;render();}
};
window.addEventListener('beforeunload',e=>{if(dirty()||state.busy){e.preventDefault();e.returnValue='';}});$('fy').value=state.year;updateDates();
const logo=document.querySelector('.brand img');logo.src=cfg.logoUrl;document.querySelector('.brand').href=cfg.hubUrl;
for(const [id,url,hosts] of [['hosted',cfg.hostedEditorUrl,null],['history',cfg.historyUrl,null],['videos',cfg.sharepointLibraryUrl,['sharepoint.com']]]){const safe=C.safeUrl(url,hosts);if(safe){$(id).href=safe;$(id).target='_blank';$(id).rel='noopener noreferrer';$(id).hidden=false;}}
if(!$('videos').hidden)$('videoStatus').textContent='Open the approved SharePoint library with your City Microsoft365 account. This page uploads no video files.';
if(typeof require!=='function'){say('Map SDK did not load. Check the connection and refresh.',true);return;}
require(['esri/Map','esri/views/MapView','esri/layers/FeatureLayer','esri/identity/OAuthInfo','esri/identity/IdentityManager','esri/portal/Portal','esri/request','esri/Basemap','esri/layers/WMTSLayer','esri/geometry/Extent','esri/layers/GraphicsLayer','esri/Graphic'],function(ArcGISMap,MapView,FeatureLayer,OAuthInfo,IdentityManager,Portal,request,Basemap,WMTSLayer,Extent,GraphicsLayer,Graphic){PlanGraphic=Graphic;
const timeout=(p,ms=45000)=>Promise.race([p,new Promise((_,reject)=>setTimeout(()=>reject(Error('Request timed out; refresh before retrying')),ms))]);
async function rows(layer,where,geometry){const ids=await timeout(layer.queryObjectIds({where}));if(!Array.isArray(ids))throw Error('Source ID query unavailable');const result=[];for(let i=0;i<ids.length;i+=100){const r=await timeout(layer.queryFeatures({where,objectIds:ids.slice(i,i+100),outFields:['*'],returnGeometry:geometry,outSpatialReference:geometry?{wkid:3857}:undefined}));if(r.exceededTransferLimit)throw Error('Source response was truncated');result.push(...r.features);}return C.complete(ids,result,layer.objectIdField);}
function verifyHistory(rows,k,year,prior){
 const fail=()=>{throw Error('Plan history needs GIS review. No new snapshot was loaded');};
 const byRevision=new Map(),ids=new Set(),count=new Map();
 for(const {attributes:a} of rows){
  const id=C.guid(a.GlobalID);
  if(ids.has(id)||!Number.isSafeInteger(a.CreationDate)||a.CreationDate<=0||a.EditDate!==a.CreationDate||
     typeof a.Creator!=='string'||!a.Creator.trim()||a.Creator!==a.Editor)fail();
  C.guid(a.ChangeSetID);
  ids.add(id);byRevision.set(a.RevisionKey,a);
  count.set(a.PlanKey,(count.get(a.PlanKey)||0)+1);
 }
 const latest=C.latest(rows,k,year);
 for(const row of latest.values())if(count.get(row.PlanKey)!==row.Revision)fail();
 for(const old of prior||[]){
  if(old.kind!==k||old.FiscalYear!==year)continue;
  const current=byRevision.get(old.RevisionKey);
  if(!current||Object.keys(old).some(f=>f!=='kind'&&current[f]!==old[f]))fail();
 }
 return latest;
}
async function fetchPlanSnapshot(assets=state.assets){
 const year=state.year,next=new Map(),all=[],unmatched=new Map(),scope=new Set(assets.map(a=>a.key));
 for(const k of keys){
  const rr=await rows(tables[k],'FiscalYear = '+year,false);
  const latest=verifyHistory(rr,k,year,state.plans.rows);
  for(const r of rr)all.push({kind:k,...r.attributes});
  for(const [key,p]of latest){
   // Only validated history reaches this join. Never infer a replacement from a label.
   if(scope.has(key))next.set(key,p);
   else unmatched.set(key,{kind:k,plan:p});
  }
 }
 if(state.year!==year)throw Error('Fiscal year changed during loading');
 // Retain even out-of-scope revisions for the next integrity comparison.
 next.rows=all;
 next.unmatched=unmatched;
 return next;
}
async function loadPlans(){if(!state.user)return;state.plans=await fetchPlanSnapshot();markPlanRead();}loadPlansFn=loadPlans;
async function refresh(){if(state.busy)return;if(state.unknownSave){say('The save outcome is unverified. Keep your draft and contact GIS.',true);return;}state.busy=true;render();say('Loading complete EARZ asset sets...');try{const next=[];for(const k of keys){await timeout(layers[k].load());if(!layers[k].fields.some(f=>f.name==='GlobalID'))throw Error(k+' has no stable identity');if(k==='mains'&&![2278,102740].includes(layers[k].spatialReference?.wkid)&&layers[k].spatialReference?.latestWkid!==2278)throw Error('Main length units are not verified');next.push(...C.normalize(k,await rows(layers[k],cfg.sourceScope,true),layers[k].objectIdField));}const nextPlans=state.user?await fetchPlanSnapshot(next):new Map();const retained=rebindDraft(next,nextPlans);state.assets=next;state.plans=nextPlans;state.ready=true;state.staged=retained;markPlanRead();clearSel();linkEnds();state.unknownSave=false;state.page=0;say('Loaded '+state.assets.length+' EARZ assets | '+new Date().toLocaleString()+'. Retrieval time is not inspection time.'+(dirty()?' Your draft was retained.':''));}catch(e){planStale=true;say('Refresh failed: '+e.message+'. '+(state.ready?'Previous snapshot retained. Treat displayed results as stale.':'No complete asset list available.'),true);}finally{state.busy=false;render();}}
async function fit(){try{const extents=await Promise.all(keys.map(k=>layers[k].queryExtent({where:cfg.sourceScope,outSpatialReference:{wkid:3857}})));const ext=extents[0].extent?.clone();if(!ext||extents.some(e=>!e.extent))throw Error('Extent unavailable');for(const e of extents.slice(1))ext.union(e.extent);await view.goTo(ext.expand(1.15));}catch(e){say('Map fit unavailable: '+e.message,true);}}
function configured(){return !!(cfg.oauthAppId&&keys.every(k=>cfg.planTables[k])&&cfg.approvedServiceRoot);}
function validateContract(data,k){
 const names={mains:'MainPlan',manholes:'ManholePlan'};
 if(data.name!==names[k]||data.id!==keys.indexOf(k))throw Error('Unexpected planning table');
 const fields=new Set(data.fields.map(f=>f.name));
 for(const f of ['GlobalID','AssetGlobalID','AssetLabel','FiscalYear','PlanKey','Revision','RevisionKey','Status','TargetMonth','Priority','Note','DeferralReason','ChangeSetID','CreationDate','Creator','EditDate','Editor'])
  if(!fields.has(f))throw Error('Planning schema missing '+f);
 const caps=String(data.capabilities||'').toLowerCase().split(',').map(s=>s.trim()).sort().join(',');
 if(!['query','create,query','create,editing,query'].includes(caps))throw Error('Planning access needs GIS review');
 const info=data.editFieldsInfo;
 if(info?.creationDateField!=='CreationDate'||info.creatorField!=='Creator'||info.editDateField!=='EditDate'||info.editorField!=='Editor')
  throw Error('Planning editor tracking is unavailable');
 if(!data.indexes?.some(i=>i.isUnique===true&&String(i.fields).toLowerCase()==='revisionkey'))throw Error('Unique revision-key enforcement is not verified');
}
async function validateTable(k){
 const table=tables[k],url=C.safeUrl(cfg.planTables[k]);
 if(!url||url!==cfg.approvedServiceRoot+'/'+keys.indexOf(k)||Object.values(cfg.sources).some(s=>s.startsWith(cfg.approvedServiceRoot+'/')))throw Error('Unexpected planning endpoint');
 await timeout(table.load());
 if(!table.isTable)throw Error('Planning destination must be nonspatial');
 const data=(await timeout(request(url,{query:{f:'json'},responseType:'json'}))).data;
 if(data.error)throw Error(data.error.message);
 validateContract(data,k);
}
async function signIn(){if(!configured()){say('Staff sign-in requires the reviewed hosted service and OAuth configuration.',true);return;}if(!window.isSecureContext){say('Use the approved HTTPS staff editor to sign in.',true);return;}state.busy=true;render();try{IdentityManager.registerOAuthInfos([new OAuthInfo({appId:cfg.oauthAppId,portalUrl:cfg.portal,popup:false,flowType:'authorization-code'})]);await IdentityManager.getCredential(cfg.portal+'/sharing');const portal=new Portal({url:cfg.portal});await portal.load();if(!portal.user)throw Error('Named staff account not available');for(const k of keys){tables[k]=new FeatureLayer({url:cfg.planTables[k]});await validateTable(k);}state.user=portal.user.username;if(state.ready)await loadPlans();state.writeReady=false;$('account').textContent=portal.user.fullName||state.user;$('account').title='Signed in as '+state.user;$('signin').textContent='Sign out';$('signin').disabled=false;$('signin').onclick=()=>{if(dirty()&&!confirm('Signing out discards your draft. Download a recovery file in Review draft first. Continue?'))return;IdentityManager.destroyCredentials();try{sessionStorage.setItem('earzSignedOut','1');}catch(e){}const back=location.origin+location.pathname;location.href=cfg.portal+'/sharing/rest/oauth2/signout?client_id='+encodeURIComponent(cfg.oauthAppId)+'&redirect_uri='+encodeURIComponent(back);};$('mode').textContent='Online saving paused';$('setup').textContent='Saved plans are read-only here. Download a recovery file before closing the tab or reloading the page. Drafts do not update the City planning service.';say('Signed in. Loading saved plans and assets...');}catch(e){state.writeReady=false;state.user=null;state.plans=new Map();say('Sign-in or service check failed: '+e.message,true);}finally{state.busy=false;render();}}
// This build has no online write path.
async function selectIn(geometry,label){if(!view||!state.ready||state.busy)return;const version=selectionVersion;try{const allowed=new Set(visible().map(a=>a.key)),before=state.selected.size;let n=0;for(const k of keys){const ids=new Set(await timeout(layers[k].queryObjectIds({where:cfg.sourceScope,geometry,spatialRelationship:'intersects'})));if(version!==selectionVersion||state.busy)return;state.assets.filter(a=>a.kind===k&&ids.has(a.oid)&&allowed.has(a.key)).forEach(a=>{selectAsset(a);});}n=state.selected.size-before;state.showAll=false;render();say(label+': '+(n>0?'added '+n+' assets':'no new assets')+(withEnds()?' (end manholes included)':'')+'. Matching list filters only.');}catch(e){say('Area selection failed: '+e.message,true);}}
$('selectExtent').onclick=()=>selectIn(view.extent,'Map area');$('signin').disabled=!configured();$('signin').onclick=signIn;$('refresh').onclick=refresh;$('fit').onclick=fit;
// R5 basemaps: Light (default), Dark, OpenStreetMap, Aerial = the City's TxGIO 2024 WMTS item, referenced by ID only.
const STYLE={light:{main:'#28785F',mh:'#41506A',mhOut:'#ffffff',zone:'#a8790f',fill:[201,150,30,.10]},osm:{main:'#1f6e52',mh:'#2c3a50',mhOut:'#ffffff',zone:'#a8790f',fill:[201,150,30,.10]},dark:{main:'#5fd6a0',mh:'#e8eef5',mhOut:'#192737',zone:'#f2b632',fill:[242,182,50,.10]},aerial:{main:'#3dff9a',mh:'#ffe74a',mhOut:'#192737',zone:'#ffb627',fill:[255,182,39,.08]}};let boundary=null;
function styleLayers(k){const s=STYLE[k]||STYLE.light;if(layers.mains)layers.mains.renderer={type:'simple',symbol:{type:'simple-line',color:s.main,width:k==='aerial'?3:2.5}};if(layers.manholes)layers.manholes.renderer={type:'simple',symbol:{type:'simple-marker',color:s.mh,size:k==='aerial'?7:6,outline:{color:s.mhOut,width:k==='aerial'?1.2:.8}}};if(boundary)boundary.renderer={type:'simple',symbol:{type:'simple-fill',color:s.fill,outline:{color:s.zone,width:2.5,style:'dash'}}};}
function basemapFor(k){if(k==='aerial'){if(!cfg.aerialItemId)throw Error('No aerial imagery item is configured');return new Basemap({baseLayers:[new WMTSLayer({portalItem:{id:cfg.aerialItemId}})],title:'Aerial (TxGIO 2024)'});}return Basemap.fromId({light:'gray-vector',dark:'dark-gray-vector',osm:'osm'}[k]||'gray-vector');}
async function setBasemap(k){if(!map)return;const prev=map.basemap;$('basemap').value=k;try{const b=basemapFor(k);await timeout(b.load(),30000);let note='';for(const l of b.baseLayers.toArray()){await timeout(l.load(),30000);if(l.type==='wmts'){const want=l.sublayers?.find(s=>/most[\s_]*recent/i.test((s.title||'')+' '+(s.id||'')));if(want&&l.activeLayer!==want)l.activeLayer=want;note=' ('+(l.activeLayer?.title||l.activeLayer?.id||'imagery')+')';}}map.basemap=b;styleLayers(k);say('Basemap: '+$('basemap').selectedOptions[0].textContent+note+'.');}catch(e){map.basemap=prev;$('basemap').value=$('basemap').dataset.current||'light';styleLayers($('basemap').value);say('That basemap could not load ('+e.message+'). The previous basemap is kept.',true);return;}$('basemap').dataset.current=k;}
function fitMapHeight(){const m=$('map');if(!m)return;if(innerWidth<900){m.style.height='';return;}const top=m.getBoundingClientRect().top+scrollY,below=(document.querySelector('.map-bottom')?.offsetHeight||0)+(document.querySelector('.scope-details')?.offsetHeight||0)+12;m.style.height=Math.max(420,Math.floor(innerHeight-top-below))+'px';}
fitMapHeight();let fitTimer;addEventListener('resize',()=>{clearTimeout(fitTimer);fitTimer=setTimeout(fitMapHeight,150);});
function boxMode(on){$('boxSelect').setAttribute('aria-pressed',String(on));$('boxSelect').classList.toggle('active',on);$('map').classList.toggle('box-mode',on);}
$('boxSelect').onclick=()=>boxMode($('boxSelect').getAttribute('aria-pressed')!=='true');document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('boxSelect').getAttribute('aria-pressed')==='true'&&!document.querySelector('dialog[open]'))boxMode(false);});
async function startMap(){try{for(const k of keys)layers[k]=new FeatureLayer({url:cfg.sources[k],definitionExpression:cfg.sourceScope,outFields:['*'],popupEnabled:false,title:k==='mains'?'EARZ mains':'EARZ manholes'});boundary=new FeatureLayer({url:cfg.rechargeUrl,title:'Edwards Aquifer Recharge Zone',popupEnabled:false});const start=cfg.defaultBasemap||'light';$('basemap').value=start;$('basemap').dataset.current=start;styleLayers(start);map=new ArcGISMap({basemap:Basemap.fromId({light:'gray-vector',dark:'dark-gray-vector',osm:'osm'}[start]||'gray-vector'),layers:[boundary,layers.mains,layers.manholes]});planGL=new GraphicsLayer({title:'Saved and draft plan colours',listMode:'hide'});map.add(planGL);fitMapHeight();view=new MapView({container:'map',map,center:[-98.64,29.74],zoom:13,popupEnabled:false});await timeout(view.when());for(const k of keys)lvs[k]=await timeout(view.whenLayerView(layers[k]));$('basemap').onchange=()=>setBasemap($('basemap').value);
view.on('click',async e=>{const version=selectionVersion;try{const hit=await view.hitTest(e,{include:keys.map(k=>layers[k])}),g=hit.results.find(h=>h.type==='graphic')?.graphic;if(!g||version!==selectionVersion||state.busy)return;const k=keys.find(k=>g.layer===layers[k]),a=state.assets.find(a=>a.kind===k&&a.oid===g.attributes[layers[k].objectIdField]);if(!a)return;if(!$('multi').checked)clearSel();state.showAll=false;toggleAsset(a);detail(a);render();}catch(e){say('Map selection failed: '+e.message,true);}});
const box=document.createElement('div');box.className='box-select';box.hidden=true;$('map').append(box);let from=null;
view.on('drag',e=>{const boxing=from||($('boxSelect').getAttribute('aria-pressed')==='true'||e.native?.shiftKey);if(!boxing)return;e.stopPropagation();if(e.action==='start'){from={x:e.x,y:e.y};}if(!from)return;const x1=Math.min(from.x,e.x),y1=Math.min(from.y,e.y),w=Math.abs(e.x-from.x),h=Math.abs(e.y-from.y);Object.assign(box.style,{left:x1+'px',top:y1+'px',width:w+'px',height:h+'px'});box.hidden=false;if(e.action==='end'){box.hidden=true;const a=from;from=null;if(w<6||h<6)return;const p1=view.toMap({x:x1,y:y1}),p2=view.toMap({x:x1+w,y:y1+h});if(!p1||!p2)return;selectIn(new Extent({xmin:Math.min(p1.x,p2.x),ymin:Math.min(p1.y,p2.y),xmax:Math.max(p1.x,p2.x),ymax:Math.max(p1.y,p2.y),spatialReference:view.spatialReference}),'Box selection');}});
await refresh();await fit();}catch(e){say('Map startup failed: '+e.message+'. Existing dashboard remains available below.',true);}}
if(cfg.requireAuthForRead){$('mode').textContent='Staff sign-in required';$('setup').textContent='Online saving is paused. Sign in with an authorized City ArcGIS account to load inspection-planning records. In a new browser session ArcGIS may first ask you to allow the planner to use your account; choose Allow.';const go=async()=>{await signIn();if(state.user&&!view)await startMap();};$('signin').onclick=go;$('signin').hidden=!configured();const oauthError=/[?#&]error=/.test(location.search+location.hash);let signedOut=false;try{signedOut=sessionStorage.getItem('earzSignedOut')==='1'&&!/[?&]code=/.test(location.search);if(/[?&]code=/.test(location.search))sessionStorage.removeItem('earzSignedOut');}catch(e){}
$('signin').addEventListener('click',()=>{try{sessionStorage.removeItem('earzSignedOut');}catch(e){}});if(signedOut){say('You are signed out. Use Sign in to open the planning map.');}else if(configured()&&window.isSecureContext&&!oauthError){say('Signing in with your City ArcGIS account...');IdentityManager.registerOAuthInfos([new OAuthInfo({appId:cfg.oauthAppId,portalUrl:cfg.portal,popup:false,flowType:'authorization-code'})]);IdentityManager.checkSignInStatus(cfg.portal+'/sharing').then(go,go);}else say(configured()?'Sign in to open the planning map.'+(oauthError?' The last sign-in was cancelled or refused.':''):'Staff service configuration is not yet installed. No asset records have been queried.');}else startMap();
window.EARZPlanner={prepareSchedule,exportContext:()=>view&&state.ready&&!state.busy?{view,selected:new Set(state.selected),unmatched:unmatchedCount(),stale:planStale||state.unknownSave,exportRows:(drafts,filtered)=>workload(drafts,filtered).current,layers,lvs,assets:state.assets,plans:state.plans,staged:state.staged,year:state.year,user:state.user,clearHighlight,planOverlay:planGL,restore:()=>render()}:null,snapshot:()=>({recoverable:canRecover(),assets:state.assets.length,selected:state.selected.size,staged:[...state.staged.values()].map(d=>({kind:d.asset.kind,attributes:{...d.attributes},previous:d.previous?{...d.previous}:null})),year:state.year,ready:state.ready,writeReady:state.writeReady,busy:state.busy,unknownSave:state.unknownSave,lastSave:state.lastSave}),removeDraft:(kind,id)=>{if(state.busy||state.unknownSave)return;state.staged.delete(C.assetKey(kind,id));render();say('Removed that entry from the draft.');},refresh};
});})();
