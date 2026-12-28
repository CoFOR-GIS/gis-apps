/* EARZ schedule map export 1.0.0 (EARZ-PR-R4-20261203, WO-0038).
   Print PDF (Letter/Tabloid, portrait/landscape, City title block, month legend, schedule table pages) or PNG.
   Export current work with explicit scope and optional draft substitution. Drawn on a temporary
   graphics layer colored by target month; nothing is written to any service. jsPDF (UMD) loads before the SDK. */
(function(){'use strict';
const $=id=>document.getElementById(id),cfg=window.EARZ_CONFIG;
const MONTH_COLORS=['#1f77b4','#ff7f0e','#2ca02c','#d62728','#9467bd','#8c564b','#e377c2','#17becf','#bcbd22','#7f3c8d','#11a579','#e68310'];
const NOMONTH='#6b7280',BASE_GREY='#9aa5a0';
const PAPER={letter:[8.5,11],tabloid:[11,17]},DIGITAL={wide:[1920,1080],square:[1500,1500],portrait:[1200,1500]};
const DPI=150,MARGIN=0.4,TB=1.7,GAP=0.1;
const ORG='City of Fair Oaks Ranch',DEPT='Public Works | Wastewater Collection';
const CRS='Display: WGS 1984 Web Mercator (Auxiliary Sphere). Source data: NAD 1983 StatePlane Texas South Central (US feet).';
const DISCLAIMER='Staff planning map. Shows scheduled inspection work, not completed inspections, test results or compliance status. For general reference only.';
const ui={open:false,mode:'print',paper:'letter',orient:'landscape',digital:'wide',busy:false};let frame=null,drag=null;

function stage(s){window.EARZExportStage=s;}
function ctx(){const c=window.EARZPlanner?.exportContext?.();if(!c||!c.view)throw Error('The map is still loading. Try again in a moment.');return c;}
function months(year){const out=[];for(let i=0;i<12;i++){const m=(9+i)%12+1,y=m>=10?year-1:year;out.push({key:y+'-'+String(m).padStart(2,'0'),label:new Date(Date.UTC(y,m-1,1)).toLocaleString('en-US',{month:'short',timeZone:'UTC'})+' '+y,color:MONTH_COLORS[i]});}return out;}
const scopes={year:'Whole year',filtered:'Filtered',selected:'Selected'};
function entries(c){
 if(c.stale)throw Error('Refresh data before exporting. The last read is stale.');
 const scope=$('exScope').value,drafts=$('exDrafts').checked;
 if(c.unmatched&&scope==='year')throw Error('Whole-year export paused. '+c.unmatched+' unmatched. Choose filtered or selected work, or open GIS review.');
 const rows=c.exportRows(drafts,scope==='filtered'),valid=months(c.year).map(m=>m.key);
 return rows.filter(({a})=>scope!=='selected'||c.selected.has(a.key)).map(({a,p,draft})=>{
  if(Number(p.FiscalYear)!==Number(c.year)||(p.TargetMonth&&!valid.includes(p.TargetMonth)))
   throw Error('A target month or record is outside FY '+c.year+'. Check the plan before exporting.');
  return {asset:a,status:p.Status||'',month:p.TargetMonth||'',priority:p.Priority||'Routine',draft:!!draft};
 });
}
function scopeLine(year,list){
 const n=list.filter(e=>e.draft).length;
 return 'FY '+year+' | '+scopes[$('exScope').value]+' | '+(list.length-n)+' saved'+(n?' + '+n+' DRAFT':'');
}
function title(c){
 const value=$('exTitle').value.trim()||'EARZ Inspection Schedule FY'+c.year;
 for(const match of (value+' '+$('exSub').value).matchAll(/\b(?:FY|fiscal\s+year)[\s:-]*(\d{4}|\d{2})\b/gi))
  if(match[1]!==String(c.year).slice(-match[1].length))throw Error('Use FY '+c.year+' in the title and subtitle, or clear the year.');
 return value;
}
function bounds(c,list){
 if(!list.length)throw Error('No planned assets in this scope. Check the filters, selection and draft option.');
 let left=Infinity,right=-Infinity,top=-Infinity,bottom=Infinity;
 for(const {asset} of list){
  const g=asset.feature?.geometry,b=g?.extent;
  const coords=g?.type==='point'?[g.x,g.x,g.y,g.y]:[b?.xmin,b?.xmax,b?.ymin,b?.ymax];
  if(!coords.every(Number.isFinite)||!g.spatialReference?.equals(c.view.spatialReference))
   throw Error('Cannot locate '+asset.label+' on the map. Refresh data before exporting.');
  left=Math.min(left,coords[0]);right=Math.max(right,coords[1]);
  bottom=Math.min(bottom,coords[2]);top=Math.max(top,coords[3]);
 }
 return {left,right,top,bottom};
}
// Keep map symbols clear of the legend, and the PNG logo at bottom right.
function safeArea(){
 const w=frame.offsetWidth,h=frame.offsetHeight,x=frame.offsetLeft,y=frame.offsetTop;
 const pad=12,legend=ui.mode==='print'?3.42/mapBox().w:.34;
 const a={left:x+w*legend+pad,right:x+w-pad,top:y+pad,bottom:y+h*(ui.mode==='print'?1:.84)-pad};
 if(a.right-a.left<40||a.bottom-a.top<40)throw Error('Enlarge the map window before exporting.');
 return a;
}
function checkFrame(c,list){
 const v=c.view,b=bounds(c,list),a=safeArea(),p=v.center.clone();
 p.x=b.left;p.y=b.top;const tl=v.toScreen(p);p.x=b.right;p.y=b.bottom;const br=v.toScreen(p);
 if(!ui.open||!v.stationary||v.rotation!==0||!tl||!br||!(tl.x>=a.left&&br.x<=a.right&&tl.y>=a.top&&br.y<=a.bottom))
  throw Error('Work falls outside the clear area or the map is moving. Choose Fit work and wait for the map to settle.');
}
async function fitWork(){
 const c=ctx(),v=c.view,list=entries(c),b=bounds(c,list),a=safeArea(),center=v.center.clone();
 center.x=(b.left+b.right)/2;center.y=(b.top+b.bottom)/2;
 const resolution=Math.max((b.right-b.left)/(a.right-a.left),(b.top-b.bottom)/(a.bottom-a.top),0.3);
 await v.goTo({center,rotation:0,scale:v.scale*resolution*1.08/v.resolution},{animate:false});
 if(v.resolution<resolution*1.02)await v.goTo({zoom:v.zoom-1},{animate:false});
 center.x=(b.left+b.right)/2+(v.width-a.left-a.right)*v.resolution/2;
 center.y=(b.top+b.bottom)/2-(v.height-a.top-a.bottom)*v.resolution/2;
 await v.goTo({center},{animate:false});
}
function signature(c,list){
 const v=c.view;
 return JSON.stringify([c.year,title(c),$('exSub').value,scopeLine(c.year,list),$('exTable').checked,
  ui.mode,ui.paper,ui.orient,ui.digital,v.extent.toJSON(),v.rotation,frame.offsetLeft,frame.offsetTop,frame.offsetWidth,frame.offsetHeight,
  list.map(e=>[e.asset.key,e.asset.feet,e.asset.label,e.month,e.status,e.priority,e.draft])]);
}
function guard(c,list){
 checkFrame(c,list);
 const key=signature(c,list);
 return ()=>{
  const next=ctx(),rows=entries(next);
  checkFrame(next,rows);
  if(next.assets!==c.assets||next.plans!==c.plans||key!==signature(next,rows))
   throw Error('The map or schedule changed. Check the preview and try again.');
 };
}
function groups(list,year){const ms=months(year).map(m=>({...m,items:[]})),none={key:'',label:'No month set',color:NOMONTH,items:[]};for(const e of list)(ms.find(m=>m.key===e.month)||none).items.push(e);
 return [...ms,none].filter(g=>g.items.length).map(g=>({...g,mains:g.items.filter(e=>e.asset.kind==='mains').length,manholes:g.items.filter(e=>e.asset.kind==='manholes').length,feet:g.items.reduce((s,e)=>s+(e.asset.kind==='mains'&&e.asset.feet!==null?e.asset.feet:0),0),missing:g.items.filter(e=>e.asset.kind==='mains'&&e.asset.feet===null).length}));}
function totals(grp){return grp.reduce((t,g)=>({mains:t.mains+g.mains,manholes:t.manholes+g.manholes,feet:t.feet+g.feet,missing:t.missing+g.missing}),{mains:0,manholes:0,feet:0,missing:0});}
const ft=n=>Math.round(n).toLocaleString('en-US'),mi=n=>(n/5280).toFixed(2);
const plural=(n,w)=>n+' '+w+(n===1?'':'s');
function pageSize(){const [a,b]=PAPER[ui.paper];return ui.orient==='landscape'?[b,a]:[a,b];}
function mapBox(){const [W,H]=pageSize();return {x:MARGIN,y:MARGIN,w:W-2*MARGIN,h:H-2*MARGIN-TB-GAP};}
function aspect(){if(ui.mode==='digital'){const d=DIGITAL[ui.digital];return d[0]/d[1];}const b=mapBox();return b.w/b.h;}

// ---------------------------------------------------------------- extent frame (draggable, dims outside)
function placeFrame(keep){const host=$('map');if(!host)return;if(!frame){frame=document.createElement('div');frame.className='export-frame';frame.setAttribute('aria-hidden','true');frame.innerHTML='<span>Export area: drag this label to move</span>';host.append(frame);const handle=frame.firstChild;
 // R5: the frame itself ignores the pointer so the map keeps panning/zooming underneath; only the label moves it.
 handle.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY,l:frame.offsetLeft,t:frame.offsetTop};handle.setPointerCapture(e.pointerId);e.preventDefault();e.stopPropagation();});
 handle.addEventListener('pointermove',e=>{if(!drag)return;const W=host.clientWidth,H=host.clientHeight;frame.style.left=Math.max(0,Math.min(W-frame.offsetWidth,drag.l+e.clientX-drag.x))+'px';frame.style.top=Math.max(0,Math.min(H-frame.offsetHeight,drag.t+e.clientY-drag.y))+'px';e.stopPropagation();});
 handle.addEventListener('pointerup',()=>{drag=null;});handle.addEventListener('pointercancel',()=>{drag=null;});}
 const W=host.clientWidth,H=host.clientHeight,r=aspect();let w=W*0.88,h=w/r;if(h>H*0.88){h=H*0.88;w=h*r;}
 const cx=keep&&frame.offsetWidth?frame.offsetLeft+frame.offsetWidth/2:W/2,cy=keep&&frame.offsetHeight?frame.offsetTop+frame.offsetHeight/2:H/2;
 frame.style.width=Math.round(w)+'px';frame.style.height=Math.round(h)+'px';frame.style.left=Math.round(Math.max(0,Math.min(W-w,cx-w/2)))+'px';frame.style.top=Math.round(Math.max(0,Math.min(H-h,cy-h/2)))+'px';frame.hidden=!ui.open;}

// ---------------------------------------------------------------- capture
function hav(a,b){const R=6371008.8,t=Math.PI/180,dLat=(b.latitude-a.latitude)*t,dLon=(b.longitude-a.longitude)*t,s=Math.sin(dLat/2)**2+Math.cos(a.latitude*t)*Math.cos(b.latitude*t)*Math.sin(dLon/2)**2;return 2*R*Math.asin(Math.sqrt(s));}
function withPlanLayer(c,grp,fn){return new Promise((resolve,reject)=>{require(['esri/layers/GraphicsLayer','esri/Graphic','esri/core/reactiveUtils'],async(GraphicsLayer,Graphic,ru)=>{
 const view=c.view,gl=new GraphicsLayer({title:'Planned schedule (export)'}),saved={};
 for(const g of grp)for(const e of g.items.filter(x=>x.asset.kind==='mains'))if(e.asset.feature?.geometry)gl.add(new Graphic({geometry:e.asset.feature.geometry,symbol:{type:'simple-line',color:g.color,width:4.5,cap:'round',join:'round'}}));
 for(const g of grp)for(const e of g.items.filter(x=>x.asset.kind==='manholes'))if(e.asset.feature?.geometry)gl.add(new Graphic({geometry:e.asset.feature.geometry,symbol:{type:'simple-marker',color:g.color,size:9,outline:{color:'#ffffff',width:1.3}}}));
 try{for(const k of ['mains','manholes']){saved[k]={op:c.layers[k].opacity,filter:c.lvs[k]?.filter};c.layers[k].opacity=0.35;if(c.lvs[k])c.lvs[k].filter=null;}c.clearHighlight();if(c.planOverlay)c.planOverlay.visible=false;view.map.add(gl);
  stage('layer');const glv=await view.whenLayerView(gl);await new Promise(r=>setTimeout(r,300));stage('waiting for map');
  const drawn=await Promise.race([ru.whenOnce(()=>!view.updating&&!glv.updating&&!c.lvs.mains?.updating&&!c.lvs.manholes?.updating).then(()=>true),new Promise(r=>setTimeout(()=>r(false),30000))]);
  if(!drawn||glv.suspended)throw Error('The map did not finish drawing the schedule, so nothing was exported. Keep this browser tab visible and try again.');
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));stage('capture');resolve(await fn());}
 catch(e){reject(e);}finally{view.map.remove(gl);gl.destroy();for(const k of ['mains','manholes'])if(saved[k]){c.layers[k].opacity=saved[k].op;if(c.lvs[k])c.lvs[k].filter=saved[k].filter;}c.restore();}},reject);});}
async function capture(c,outW,outH,jpg){const view=c.view,area={x:frame.offsetLeft,y:frame.offsetTop,width:frame.offsetWidth,height:frame.offsetHeight};
 const p1=view.toMap({x:area.x,y:area.y+area.height/2}),p2=view.toMap({x:area.x+area.width,y:area.y+area.height/2});if(!p1||!p2)throw Error('Export area is outside the map.');
 const groundFt=hav(p1,p2)*3.28084;stage('screenshot');try{const shot=await view.takeScreenshot(jpg?{area,width:outW,height:outH,format:'jpg',quality:90}:{area,width:outW,height:outH,format:'png'});return {dataUrl:shot.dataUrl,groundFt};}finally{frame.hidden=!ui.open;}}
async function logoPng(){try{const txt=await (await fetch(cfg.logoUrl,{cache:'force-cache'})).text(),vb=(txt.match(/viewBox="([^"]+)"/)||[])[1],p=vb?vb.trim().split(/[\s,]+/).map(Number):null,ratio=p&&p[2]>0?p[3]/p[2]:1;
 const url=URL.createObjectURL(new Blob([txt],{type:'image/svg+xml'})),img=new Image();img.src=url;await img.decode();const w=900,h=Math.round(w*ratio),cv=document.createElement('canvas');cv.width=w;cv.height=h;cv.getContext('2d').drawImage(img,0,0,w,h);URL.revokeObjectURL(url);return {data:cv.toDataURL('image/png'),ratio,img:cv};}catch(e){return null;}}
function niceScale(feetPerIn){const maxIn=1.6,cands=[1,2,5,10,20,25,50,100,200,250,500,1000,1500,2000,2500,5000].map(v=>({v,u:'ft',f:v})).concat([0.5,1,2,3,5,10].map(v=>({v,u:'mi',f:v*5280})));let best=cands[0];for(const c of cands)if(c.f/feetPerIn<=maxIn)best=c;return {...best,inches:best.f/feetPerIn};}
function deliver(kind,blob,name){if(typeof window.EARZExportHook==='function'){window.EARZExportHook(kind,blob,name);return;}const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),15000);}
function stamp(){const d=new Date();return {file:d.getFullYear()+String(d.getMonth()+1).padStart(2,'0')+String(d.getDate()).padStart(2,'0'),text:(d.getMonth()+1)+'/'+d.getDate()+'/'+d.getFullYear()};}

// ---------------------------------------------------------------- PDF
function legendRows(grp,tot){const rows=grp.map(g=>({color:g.color,text:g.label+': '+plural(g.mains,'main')+', '+ft(g.feet)+' ft, '+plural(g.manholes,'manhole')+(g.missing?' ('+g.missing+' no length)':'')}));rows.push({color:BASE_GREY,faded:true,text:'Other EARZ mains and manholes (context)'});rows.push({color:'#a8790f',zone:true,text:'Edwards Aquifer Recharge Zone boundary'});return rows;}
function drawLegendPdf(doc,box,grp,tot,scope){const rows=legendRows(grp,tot),lh=0.17,w=Math.min(3.3,box.w*0.55),h=0.5+rows.length*lh;const x=box.x+0.12,y=box.y+0.12;
 doc.setFillColor(255,255,255);doc.setDrawColor(25,39,55);doc.setLineWidth(0.01);doc.rect(x,y,w,h,'FD');doc.setTextColor(25,39,55);doc.setFont('helvetica','bold');doc.setFontSize(8.5);doc.text(scope,x+0.1,y+0.2);
 doc.setFont('helvetica','normal');doc.setFontSize(7);rows.forEach((r,i)=>{const ry=y+0.36+i*lh;doc.setDrawColor(r.color);doc.setLineWidth(r.faded?0.02:r.zone?0.025:0.045);if(r.zone)doc.setLineDashPattern([0.05,0.03],0);doc.line(x+0.1,ry,x+0.32,ry);doc.setLineDashPattern([],0);if(!r.zone){doc.setFillColor(r.color);doc.circle(x+0.42,ry,0.035,'F');}doc.setTextColor(r.faded?110:25,r.faded?120:39,r.faded?115:55);doc.setFontSize(7);doc.setFontSize(Math.min(7,7*(w-0.6)/doc.getTextWidth(r.text)));doc.text(r.text,x+0.52,ry+0.025);});
 doc.setTextColor(25,39,55);doc.setFont('helvetica','bold');doc.text('Total planned: '+plural(tot.mains,'main')+', '+ft(tot.feet)+' ft ('+mi(tot.feet)+' mi), '+plural(tot.manholes,'manhole'),x+0.1,y+h-0.1);}
function drawTitleBlock(doc,W,H,meta,logo,scale){const y0=H-MARGIN-TB,x0=MARGIN,w=W-2*MARGIN;doc.setDrawColor(25,39,55);doc.setLineWidth(0.015);doc.rect(x0,y0,w,TB);
 let lw=Math.min(1.9,1.15/logo.ratio),lh=lw*logo.ratio;if(lh>1.3){lh=1.3;lw=lh/logo.ratio;}doc.addImage(logo.data,'PNG',x0+0.15,y0+(TB-lh)/2,lw,lh);
 const rightW=Math.min(3.1,w*0.38),tx=x0+0.15+lw+0.2,tw=w-(tx-x0)-rightW-0.2;doc.setTextColor(25,39,55);doc.setFont('helvetica','bold');doc.setFontSize(W>=11?16:13);
 let ty=y0+0.38;for(const line of doc.splitTextToSize(meta.title,tw).slice(0,2)){doc.text(line,tx,ty);ty+=W>=11?0.26:0.22;}
 doc.setFont('helvetica','normal');doc.setFontSize(8.5);doc.setTextColor(65,80,106);const lines=[];if(meta.subtitle)lines.push(meta.subtitle);lines.push(meta.fy);lines.push('Prepared by '+ORG+', '+DEPT);lines.push('Printed '+meta.date+(meta.user?' | Signed in as '+meta.user:''));
 for(const l of lines)for(const s of doc.splitTextToSize(l,tw)){if(ty>y0+TB-0.12)break;doc.text(s,tx,ty);ty+=0.16;}
 if(meta.draft&&ty<=y0+TB-0.1){doc.setTextColor(154,48,39);doc.setFont('helvetica','bold');doc.text(doc.splitTextToSize(meta.draft,tw)[0],tx,ty);}
 const rx=x0+w-rightW-0.1;doc.setTextColor(25,39,55);doc.setFont('helvetica','bold');doc.setFontSize(9);doc.text('N',rx+0.22,y0+0.26,{align:'center'});doc.setFillColor(25,39,55);doc.triangle(rx+0.22,y0+0.32,rx+0.1,y0+0.68,rx+0.34,y0+0.68,'F');doc.setFillColor(255,255,255);doc.triangle(rx+0.22,y0+0.5,rx+0.1,y0+0.68,rx+0.34,y0+0.68,'F');doc.setDrawColor(25,39,55);doc.setLineWidth(0.01);doc.triangle(rx+0.22,y0+0.32,rx+0.1,y0+0.68,rx+0.34,y0+0.68,'S');
 const sx=rx+0.6,sy=y0+0.5,seg=scale.inches/4;for(let i=0;i<4;i++){i%2?doc.setFillColor(255,255,255):doc.setFillColor(25,39,55);doc.rect(sx+i*seg,sy,seg,0.07,'FD');}doc.setFont('helvetica','normal');doc.setFontSize(6.5);doc.text('0',sx,sy-0.05,{align:'center'});doc.text(String(scale.v/2),sx+scale.inches/2,sy-0.05,{align:'center'});doc.text(scale.v+' '+(scale.u==='ft'?'ft':scale.v===1?'mile':'miles'),sx+scale.inches,sy-0.05,{align:'center'});doc.text('1 in = '+ft(meta.feetPerIn)+' ft (approximate)',sx,sy+0.2);
 doc.setFontSize(6.2);doc.setTextColor(65,80,106);let cy=y0+0.95;for(const s of doc.splitTextToSize(CRS,rightW)){doc.text(s,rx,cy);cy+=0.11;}cy+=0.03;for(const s of doc.splitTextToSize(DISCLAIMER,rightW)){if(cy>y0+TB-0.08)break;doc.text(s,rx,cy);cy+=0.11;}}
function tablePages(doc,W,H,grp,tot,meta,list){const fmt=PAPER[ui.paper];const order=new Map(grp.map((g,i)=>[g.key,i]));const sorted=[...list].sort((a,b)=>(order.get(a.month)??99)-(order.get(b.month)??99)||a.asset.kind.localeCompare(b.asset.kind)||a.asset.label.localeCompare(b.asset.label,'en',{numeric:true}));
 const monthLabel=new Map(grp.map(g=>[g.key,g.label]));doc.addPage(fmt,ui.orient);let y=MARGIN+0.25;const head=t=>{doc.setFont('helvetica','bold');doc.setFontSize(12);doc.setTextColor(25,39,55);for(const line of doc.splitTextToSize(t,W-2*MARGIN)){doc.text(line,MARGIN,y);y+=0.23;}y+=0.07;};
 head(meta.title+': schedule summary');if(meta.draft){doc.setFontSize(8.5);doc.setTextColor(154,48,39);doc.text(meta.draft,MARGIN,y-0.08);y+=0.14;}
 const sumCols=[['Target month',2.2],['Mains',0.9],['Length (ft)',1.1],['Length (mi)',1.0],['Manholes',0.9]];const row=(cells,cols,bold,fill)=>{let x=MARGIN;if(fill){doc.setFillColor(237,242,238);doc.rect(MARGIN,y-0.13,cols.reduce((s,c)=>s+c[1],0),0.19,'F');}doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(8);doc.setTextColor(25,39,55);cells.forEach((v,i)=>{doc.text(doc.splitTextToSize(String(v),cols[i][1]-0.08)[0]||'',x+0.04,y);x+=cols[i][1];});y+=0.2;};
 row(sumCols.map(c=>c[0]),sumCols,true,true);for(const g of grp)row([g.label,g.mains,ft(g.feet),mi(g.feet),g.manholes],sumCols);row(['Total',tot.mains,ft(tot.feet),mi(tot.feet),tot.manholes],sumCols,true,true);
 if(tot.missing){doc.setFontSize(7.5);doc.setTextColor(65,80,106);doc.text(tot.missing+' planned main(s) have no recorded length and are not in the length totals.',MARGIN,y);y+=0.2;}
 y+=0.15;head('Planned assets ('+sorted.length+')');const cols=[['#',0.35],['Asset',W>=11?2.6:1.9],['Type',0.75],['Target month',1.05],['Status',0.95],['Priority',0.7],['Length (ft)',0.85],['Record',W>=11?1.0:0.7]];
 const header=()=>row(cols.map(c=>c[0]),cols,true,true);header();sorted.forEach((e,i)=>{if(y>H-MARGIN-0.45){doc.addPage(fmt,ui.orient);y=MARGIN+0.25;header();}row([i+1,e.asset.label,e.asset.kind==='mains'?'Main':'Manhole',monthLabel.get(e.month)||'No month set',e.status,e.priority,e.asset.kind==='mains'?(e.asset.feet===null?'not recorded':ft(e.asset.feet)):'',e.draft?'DRAFT':'Saved'],cols);});}
async function exportPdf(){if(!window.jspdf?.jsPDF)throw Error('The PDF library did not load. Check the connection and refresh.');const c=ctx(),list=entries(c);const verify=guard(c,list);
 stage('logo');const grp=groups(list,c.year),tot=totals(grp),box=mapBox(),[W,H]=pageSize(),logo=await logoPng();if(!logo)throw Error('The City logo did not load, so the export was stopped. Refresh and try again.');
 const cap=await withPlanLayer(c,grp,()=>{verify();return capture(c,Math.round(box.w*DPI),Math.round(box.h*DPI),true)});stage('pdf');const feetPerIn=cap.groundFt/box.w,scale=niceScale(feetPerIn),d=stamp(),drafts=list.filter(e=>e.draft).length;
 const meta={title:title(c),scope:scopeLine(c.year,list),subtitle:$('exSub').value.trim(),fy:'Fiscal year '+c.year+': October 1, '+(c.year-1)+' to September 30, '+c.year,date:d.text,user:c.user||'',feetPerIn,draft:drafts?'DRAFT: '+plural(drafts,'entry').replace('entrys','entries')+' not saved to City planning records.':''};
 const doc=new window.jspdf.jsPDF({orientation:ui.orient,unit:'in',format:ui.paper});doc.setProperties({title:meta.title,subject:'EARZ inspection schedule FY'+c.year,creator:ORG+' EARZ planner'});
 doc.setDrawColor(25,39,55);doc.setLineWidth(0.014);doc.rect(0.25,0.25,W-0.5,H-0.5);doc.addImage(cap.dataUrl,'JPEG',box.x,box.y,box.w,box.h);doc.setLineWidth(0.012);doc.rect(box.x,box.y,box.w,box.h);drawLegendPdf(doc,box,grp,tot,meta.scope);drawTitleBlock(doc,W,H,meta,logo,scale);
 if($('exTable').checked)tablePages(doc,W,H,grp,tot,meta,list);const n=doc.getNumberOfPages();for(let i=1;i<=n;i++){doc.setPage(i);doc.setFont('helvetica','normal');doc.setFontSize(6.5);doc.setTextColor(110,120,115);doc.text(ORG+' | '+meta.scope+' | Printed '+d.text+' | Page '+i+' of '+n,W/2,H-0.12,{align:'center'});}
 verify();deliver('pdf',doc.output('blob'),'CoFOR_EARZ_Schedule_FY'+c.year+'_'+$('exScope').value+(drafts?'_DRAFT_':'_')+d.file+'.pdf');return {pages:n,entries:list.length,scale,meta};}

// ---------------------------------------------------------------- PNG
async function exportPng(){const c=ctx(),list=entries(c);const verify=guard(c,list);const grp=groups(list,c.year),tot=totals(grp),[w,h]=DIGITAL[ui.digital],logo=await logoPng();if(!logo)throw Error('The City logo did not load, so the export was stopped. Refresh and try again.');
 const cap=await withPlanLayer(c,grp,()=>{verify();return capture(c,w,h)});const img=new Image();img.src=cap.dataUrl;await img.decode();const cv=document.createElement('canvas');cv.width=w;cv.height=h;const g=cv.getContext('2d');g.drawImage(img,0,0,w,h);
 const fs=Math.max(14,Math.round(w/85)),lh=fs*1.45,rows=legendRows(grp,tot),heading=title(c),drafts=list.filter(e=>e.draft).length,bw=Math.min(w*0.5,fs*27),bh=lh*(rows.length+3.4),x=fs,y=fs;
 g.fillStyle='rgba(255,255,255,0.93)';g.strokeStyle='#192737';g.lineWidth=1.5;g.fillRect(x,y,bw,bh);g.strokeRect(x,y,bw,bh);g.fillStyle='#192737';g.font='700 '+Math.round(fs*1.05)+'px Manrope, Segoe UI, Arial';g.fillText(heading,x+fs*0.7,y+lh,bw-fs*1.4);
 g.font='400 '+fs+'px Manrope, Segoe UI, Arial';rows.forEach((r,i)=>{const ry=y+lh*(i+2);g.strokeStyle=r.color;g.lineWidth=r.faded?2:r.zone?3:5;if(r.zone)g.setLineDash([fs*0.45,fs*0.3]);g.beginPath();g.moveTo(x+fs*0.7,ry-fs*0.35);g.lineTo(x+fs*2,ry-fs*0.35);g.stroke();g.setLineDash([]);if(!r.zone){g.fillStyle=r.color;g.beginPath();g.arc(x+fs*2.5,ry-fs*0.35,fs*0.3,0,7);g.fill();}g.fillStyle=r.faded?'#6b7570':'#192737';g.fillText(r.text,x+fs*3.1,ry,bw-fs*3.8);});
 g.fillStyle='#192737';g.font='700 '+fs+'px Manrope, Segoe UI, Arial';g.fillText('Total: '+plural(tot.mains,'main')+', '+ft(tot.feet)+' ft, '+plural(tot.manholes,'manhole'),x+fs*0.7,y+lh*(rows.length+2),bw-fs*1.4);{g.fillStyle=drafts?'#9a3027':'#192737';g.fillText(scopeLine(c.year,list),x+fs*0.7,y+lh*(rows.length+3),bw-fs*1.4);}
 const lw=Math.round(w*0.11),lhh=Math.round(lw*logo.ratio);g.globalAlpha=0.6;g.drawImage(logo.img,w-lw-fs,h-lhh-fs,lw,lhh);g.globalAlpha=1;
 const d=stamp(),blob=await new Promise(r=>cv.toBlob(r,'image/png'));verify();deliver('png',blob,'CoFOR_EARZ_Schedule_FY'+c.year+'_'+$('exScope').value+(drafts?'_DRAFT_':'_')+d.file+'.png');return {width:w,height:h,entries:list.length};}

// ---------------------------------------------------------------- panel
function summary(){
 const go=$('exGo'),fit=$('exFit'),s=$('exSummary');
 go.disabled=fit.disabled=true;
 try{
  const c=ctx(),list=entries(c),t=totals(groups(list,c.year));
  const skipped=$('exScope').value==='selected'?c.selected.size-list.length:0;
  const label='EARZ Inspection Schedule FY'+c.year;
  if(!$('exTitle').value||$('exTitle').value===ui.defaultTitle)$('exTitle').value=label;
  ui.defaultTitle=label;
  s.textContent=(c.unmatched?'Matched only. '+c.unmatched+' excluded for GIS review. ':'')+scopeLine(c.year,list)+' | '+plural(t.mains,'main')+' ('+ft(t.feet)+' ft'+(t.missing?', '+t.missing+' missing lengths':'')+'), '+plural(t.manholes,'manhole')+'.'+(skipped?' '+skipped+' selected without a matching plan excluded.':'');
  if(!list.length){s.textContent+=' No matching work. Check the scope and draft option.';return;}
  fit.disabled=ui.busy;
  title(c);
  go.disabled=ui.busy;
 }catch(e){s.textContent=e.message;}
}
function sync(){
 ui.mode=document.querySelector('input[name=exMode]:checked').value;
 ui.paper=$('exPaper').value;ui.orient=$('exOrient').value;ui.digital=$('exSize').value;
 $('exPrint').hidden=ui.mode!=='print';$('exDigital').hidden=ui.mode!=='digital';
 $('exGo').textContent=ui.busy?'Preparing...':ui.mode==='print'?'Download PDF':'Download PNG';
 $('exError').hidden=true;
 placeFrame(true);summary();
}
function open(v){
 ui.open=v;$('exportPanel').hidden=!v;$('exportOpen').setAttribute('aria-expanded',String(v));
 if(v){
  const fromList=$('exportOpen').dataset.fromList==='true';
  $('exScope').value=fromList?'filtered':'year';
  $('exDrafts').checked=fromList&&$('includeDrafts').checked;
  sync();$('exScope').focus({preventScroll:true});
 }else{if(frame)frame.hidden=true;$('exportOpen').focus({preventScroll:true});}
}
async function run(fit){
 if(ui.busy)return;
 ui.busy=true;sync();
 const fields=document.querySelectorAll('#exportPanel input,#exportPanel select');
 fields.forEach(el=>el.disabled=true);
 let message='';
 try{
  if(fit){await fitWork();message='Work fitted. Check the frame before downloading.';}
  else{
   const r=ui.mode==='print'?await exportPdf():await exportPng();
   message='Export ready: '+(r.pages?r.pages+'-page PDF':'PNG '+r.width+' x '+r.height)+' with '+plural(r.entries,'planned asset')+'.';
   window.EARZExportLast=r;
  }
 }catch(e){$('exError').textContent=e.message;$('exError').hidden=false;}
 finally{
  fields.forEach(el=>el.disabled=false);ui.busy=false;
  $('exGo').textContent=ui.mode==='print'?'Download PDF':'Download PNG';
  summary();if(message)$('exSummary').textContent+=' '+message;
 }
}
function init(){
 if(!$('exportPanel'))return;
 $('exportOpen').onclick=()=>open(!ui.open);$('exportClose').onclick=()=>open(false);
 $('exGo').onclick=()=>run(false);$('exFit').onclick=()=>run(true);
 $('exportPanel').addEventListener('change',sync);
 for(const id of ['exTitle','exSub'])$(id).addEventListener('input',summary);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&ui.open&&!document.querySelector('dialog[open]'))open(false);});
 new ResizeObserver(()=>{if(ui.open)placeFrame(true);}).observe($('map'));
 document.addEventListener('earz:state',()=>{if(ui.open&&!ui.busy)summary();});
}
window.EARZExport={open,exportPdf,exportPng,entries:()=>entries(ctx()),months};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
