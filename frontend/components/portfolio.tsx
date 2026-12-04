"use client";
// Portfolio home: every project at management level. Figures come from each project's trackers
// (TDS, Procurement, Drawing, WMS); a project without tracker items falls back to its older registers.
import {useAuth,AuthControls} from "@/components/auth-provider";
import React,{useEffect,useState} from "react";
import ProjectDialog from "./project-dialog";
import {AlertTriangle,ArrowRight,ArrowUpRight,Building2,ClipboardCheck,FileCheck2,Flame,Layers3,LayoutGrid,MapPin,PenTool,Receipt,Search,Server,Settings2,ShoppingBag,Wallet} from "lucide-react";
import {type Project,type Row,type Workspace,pct,money,sum,contractWithGst,purchaseBudget,marginRate,gstRate,projectStatus} from "@/lib/project";
import {overviewData} from "@/lib/overview";
import {trackerRows} from "@/lib/tracker-overview-rows";
import {projectSummary,projectHref,updatedLabel} from "@/lib/portfolio";
import {colors} from "@/lib/chart-palette";
import {latestStatus as drawingLatest} from "@/trackers/drawing/schema";
import type {FlatValues} from "@/trackers/shared/flat";

const accents=["#3979ed","#8270d8","#299d8a","#d98b3a","#c75d7a"];
const icons=[Building2,Server,Flame,Layers3,Building2];
const look=(index:number)=>({color:accents[index%accents.length],Icon:icons[index%icons.length]});
const isApproved=(s:string|null|undefined)=>s==="Approved"||s==="Approved with Comments";
const detailsHref=(id:string)=>`/project-details?project=${encodeURIComponent(id)}`;
/** Compact rupee label for charts: ₹186.5 Cr, ₹52 L. */
const short=(n:number)=>n>=1e7?`₹${+(n/1e7).toFixed(2)} Cr`:n>=1e5?`₹${+(n/1e5).toFixed(1)} L`:money(n);

type Live={rows:Row[];drawing:FlatValues[];wms:FlatValues[]};
const empty={items:[]};
/** Loads the four trackers of every project. A project is "loading" until its trackers have answered. */
function useLiveTrackers(projects:Project[]){
  const [live,setLive]=useState<Record<string,Live>>({});
  const ids=projects.map(p=>p.id).join("|");
  useEffect(()=>{
    let active=true;
    const get=(name:string,id:string)=>fetch(`/api/trackers/${name}?project=${encodeURIComponent(id)}`,{cache:"no-store",credentials:"same-origin"}).then(r=>r.ok?r.json():empty).catch(()=>empty);
    for(const id of ids.split("|").filter(Boolean)){
      Promise.all(["tds","procurement","drawing","wms"].map(n=>get(n,id))).then(([tds,proc,drawing,wms])=>{
        if(active)setLive(prev=>({...prev,[id]:{rows:trackerRows(tds.items??[],proc.items??[]),drawing:drawing.items??[],wms:wms.items??[]}}));
      });
    }
    return()=>{active=false;};
  },[ids]);
  return live;
}

function summarise(p:Project,live:Live|undefined){
  const base=projectSummary(p);
  const fromTrackers=!!live&&live.rows.length>0;
  const project=fromTrackers?{...p,items:live!.rows,trades:[...new Set(live!.rows.map(r=>r.trade))]}:p;
  const a=overviewData(project),total=a.items.length;
  const drawing=live?.drawing??[],wms=live?.wms??[];
  const attention=a.attention.tdsOverdue+a.attention.awaitingReply+a.attention.toResubmit+a.attention.approvedNotOrdered+a.attention.ordersLate;
  return {project:p,status:projectStatus(p),loading:!live,total,approved:a.approved,ordered:a.ordered,delivered:a.delivered,attention:a.attention,attentionCount:attention,
    cost:contractWithGst(p),purchase:purchaseBudget(p),billed:sum(p.bills,"billed"),
    drawings:{total:drawing.length,approved:drawing.filter(d=>isApproved(drawingLatest(d))).length},
    wms:{total:wms.length,approved:wms.filter(w=>isApproved(w.status as string)).length},
    hasRecords:base.hasRecords||total>0||drawing.length>0||wms.length>0,latest:base.latest};
}
type Summary=ReturnType<typeof summarise>;

function Ring({n,of,color,label}:{n:number;of:number;color:string;label:string}){
  const value=pct(n,of);
  return <span className="pf-ring" title={`${label}: ${n} of ${of}`}><svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="17" fill="none" stroke="#edf0f5" strokeWidth="5.5"/><circle cx="22" cy="22" r="17" fill="none" stroke={color} strokeWidth="5.5" strokeLinecap="round" pathLength="100" strokeDasharray={`${value} 100`} transform="rotate(-90 22 22)"/></svg><span><b>{of?`${value}%`:"—"}</b><small>{label}</small><em>{n} of {of}</em></span></span>;
}

type Group={label:string;sub?:string;href:string;values:number[]};
/** Nice axis top for money charts: four equal steps that cover the largest value. */
function niceTop(max:number){
  if(max<=0)return {top:4,step:1};
  const raw=max/4,p=Math.pow(10,Math.floor(Math.log10(raw)));
  const step=[1,2,2.5,5,10].map(m=>m*p).find(s=>s*4>=max)!;
  return {top:step*4,step};
}
/** Grouped column chart (SVG). Percent charts use a fixed 0–100 axis. */
function ColumnChart({groups,series,percent,format,groupWidth,ariaLabel}:{groups:Group[];series:{label:string;color:string}[];percent?:boolean;format:(v:number)=>string;groupWidth:number;ariaLabel:string}){
  const {top,step}=percent?{top:100,step:25}:niceTop(Math.max(0,...groups.flatMap(g=>g.values)));
  const gw=groupWidth,left=70,right=16,topPad=30,bottom=58,H=320,W=left+right+gw*groups.length;
  const plotH=H-topPad-bottom,y=(v:number)=>topPad+plotH-(Math.min(v,top)/top)*plotH;
  const gap=8,bw=Math.min(48,(gw-44-gap*(series.length-1))/series.length),inner=series.length*bw+(series.length-1)*gap;
  return <div className="pf-chart-scroll"><svg className="pf-columns" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel} style={{minWidth:Math.min(W,560)}}>
    {[0,1,2,3,4].map(i=>{const t=i*step;return <g key={t}><line x1={left} x2={W-right} y1={y(t)} y2={y(t)} stroke={i?"#e9eef5":"#cfd7e2"}/><text x={left-12} y={y(t)+4} textAnchor="end" className="pf-axis">{percent?`${t}%`:format(t)}</text></g>;})}
    {groups.map((g,gi)=>{const x0=left+gi*gw+(gw-inner)/2;return <g key={g.label}>
      {series.map((s,si)=>{const v=g.values[si],h=v>0?Math.max(3,plotH-(y(v)-topPad)):0,x=x0+si*(bw+gap);return <g key={s.label}>
        <rect x={x} y={y(0)-h} width={bw} height={h} rx={4} fill={s.color} opacity={v>0?1:.35}><title>{`${g.label} · ${s.label}: ${format(v)}`}</title></rect>
        <text x={x+bw/2} y={y(0)-h-7} textAnchor="middle" className="pf-value">{format(v)}</text></g>;})}
      <a href={g.href}><text x={x0+inner/2} y={H-bottom+24} textAnchor="middle" className="pf-xlabel">{g.label.length>24?g.label.slice(0,23)+"…":g.label}</text>{g.sub&&<text x={x0+inner/2} y={H-bottom+41} textAnchor="middle" className="pf-xsub">{g.sub}</text>}</a>
    </g>;})}
  </svg></div>;
}
function Legend({series}:{series:{label:string;color:string}[]}){return <div className="pf-legend">{series.map(s=><span key={s.label}><i style={{background:s.color}}/>{s.label}</span>)}</div>;}

const STATE:Record<string,{cls:string;text:string}>={"Active":{cls:"on",text:"Active"},"On hold":{cls:"hold",text:"On hold"},"Discontinued":{cls:"off",text:"Discontinued"}};

export default function Portfolio({workspace}:{workspace:Workspace;version:number}){
  const {canEdit}=useAuth();
  const [search,setSearch]=useState("");
  const [adding,setAdding]=useState(false);
  const projects=workspace.projects.filter(p=>!p.demo);
  const live=useLiveTrackers(projects);
  const all=projects.map(p=>summarise(p,live[p.id]));
  const shown=all.filter(s=>`${s.project.name} ${s.project.code} ${s.project.location}`.toLowerCase().includes(search.trim().toLowerCase()));
  const tot=(k:(s:Summary)=>number,list=all)=>list.reduce((n,s)=>n+k(s),0);
  const totals={cost:tot(s=>s.cost),purchase:tot(s=>s.purchase),billed:tot(s=>s.billed),items:tot(s=>s.total),approved:tot(s=>s.approved),attention:tot(s=>s.attentionCount)};
  const active=all.filter(s=>s.status==="Active").length,hold=all.filter(s=>s.status==="On hold").length,closed=all.filter(s=>s.status==="Discontinued").length;
  const loading=all.some(s=>s.loading);
  const kpis=[
    {Icon:Layers3,label:"Projects",value:String(all.length),note:[`${active} active`,hold?`${hold} on hold`:"",closed?`${closed} discontinued`:""].filter(Boolean).join(" · "),color:colors.blue},
    {Icon:Wallet,label:"Portfolio value",value:short(totals.cost),note:"Project cost of all projects, incl. GST",color:colors.blue},
    {Icon:ShoppingBag,label:"Purchase budget",value:short(totals.purchase),note:`${pct(totals.purchase,totals.cost)}% of portfolio value after margin`,color:colors.purple},
    {Icon:Receipt,label:"Billed to date",value:short(totals.billed),note:`${pct(totals.billed,totals.cost)}% of portfolio value`,color:colors.teal},
    {Icon:FileCheck2,label:"TDS approved",value:totals.items?`${pct(totals.approved,totals.items)}%`:"—",note:totals.items?`${totals.approved} of ${totals.items} submittals`:"Awaiting TDS records",color:colors.blue},
    {Icon:AlertTriangle,label:"Needs attention",value:String(totals.attention),note:"Overdue, rejected or waiting for orders",color:totals.attention?"#ce6473":"#8a95a6"},
  ];
  const cols=[
    {key:"tdsOverdue",label:"TDS overdue"},{key:"awaitingReply",label:"Reply > 14 days"},{key:"toResubmit",label:"Rejected / resubmit"},{key:"approvedNotOrdered",label:"Approved, not ordered"},{key:"ordersLate",label:"Orders past target"},
  ] as const;
  const progressSeries=[{label:"TDS approved",color:colors.blue},{label:"Ordered",color:colors.purple},{label:"Delivered",color:colors.teal}];
  const costSeries=[{label:"Project cost",color:"#9fb3cc"},{label:"Purchase budget",color:colors.purple},{label:"Billed to date",color:colors.teal}];
  return <div className="app portfolio-app">
    <aside className="sidebar"><div className="brand"><span className="brand-mark">u</span><span>Project Control</span></div><div className="project-name"><span>Unique Engineers</span><small>Project portfolio</small></div><nav><a className="selected" href="/" aria-current="page"><LayoutGrid size={18}/>Overview</a></nav><div className="portfolio-nav-label">Projects</div><nav className="portfolio-project-nav">{projects.map((p,i)=><a key={p.id} href={projectHref(p.id)}><i style={{background:look(i).color}}/><span>{p.name}</span><ArrowUpRight size={13}/></a>)}</nav><div className="sidebar-bottom"><div className="sidebar-foot">Unique Engineers<small>Private workspace</small></div></div></aside>
    <div className="workspace portfolio-workspace"><header className="topbar"><span>All projects</span><span>MySQL · {projects.length} projects</span><AuthControls/></header><main>
      <div className="page-heading"><div><p className="eyebrow">Unique Engineers</p><h1>Portfolio</h1><p className="portfolio-subtitle">Cost, approvals and orders across every project.{loading?" Loading tracker figures…":""}</p></div>{canEdit&&<button className="btn primary" onClick={()=>setAdding(true)}>Add project</button>}</div>
      {canEdit&&adding&&<ProjectDialog onClose={()=>setAdding(false)}/>}

      <div className="pf-kpis">{kpis.map(k=><div className="pf-kpi" key={k.label} style={{"--tone":k.color} as React.CSSProperties}><span><k.Icon size={14}/>{k.label}</span><strong>{k.value}</strong><small>{k.note}</small></div>)}</div>

      <div className="portfolio-section-heading"><h2>Projects</h2><label className="portfolio-search"><Search size={16}/><input aria-label="Search projects" placeholder="Search projects" value={search} onChange={e=>setSearch(e.target.value)}/></label></div>
      <div className="pf-cards">{shown.map(s=>{const i=projects.indexOf(s.project),{color,Icon}=look(i),p=s.project,state=STATE[s.status];return <article className={`pf-card status-${state.cls}`} key={p.id} style={{"--accent":color} as React.CSSProperties}>
        <div className="pf-card-head"><span className="pf-symbol"><Icon size={20} strokeWidth={1.7}/></span><div className="pf-card-title"><a href={projectHref(p.id)}><h3>{p.name}</h3></a><span className="pf-meta"><b>{p.code}</b>{p.location&&<span><MapPin size={11}/>{p.location}</span>}{p.client&&<span>{p.client}</span>}</span></div><span className={`pf-state ${state.cls}`}>{s.loading?"Loading":s.status==="Active"&&!s.hasRecords?"Awaiting records":state.text}</span></div>
        <div className="pf-cost-row">
          <a className="pf-cost" href={detailsHref(p.id)} title="Open project details"><small>Project cost</small><strong>{p.contract?short(s.cost):"—"}</strong><span>{p.contract?gstRate(p)?`incl. ${gstRate(p)}% GST`:"GST not applicable":"Set in project details"}</span></a>
          <a className="pf-cost" href={detailsHref(p.id)} title="Open project details"><small>Purchase budget</small><strong>{p.contract?short(s.purchase):"—"}</strong><span>{`${100-marginRate(p)}% after ${marginRate(p)}% margin`}</span></a>
          <a className="pf-cost" href={`/costs?project=${encodeURIComponent(p.id)}`} title="Open project costs"><small>Billed to date</small><strong>{short(s.billed)}</strong><span>{`${pct(s.billed,s.cost)}% of project cost`}</span></a>
        </div>
        <div className="pf-rings">
          <Ring n={s.approved} of={s.total} color={colors.blue} label="TDS approved"/>
          <Ring n={s.ordered} of={s.total} color={colors.purple} label="Ordered"/>
          <Ring n={s.delivered} of={s.total} color={colors.teal} label="Delivered"/>
        </div>
        <div className="pf-facts"><span><PenTool size={12}/>Drawings approved <b>{s.drawings.approved} / {s.drawings.total}</b></span><span><ClipboardCheck size={12}/>WMS approved <b>{s.wms.approved} / {s.wms.total}</b></span><span className={s.attentionCount?"warn":""}><AlertTriangle size={12}/>Needs attention <b>{s.attentionCount}</b></span></div>
        <div className="pf-card-foot"><span>{s.latest?`Updated ${updatedLabel(s.latest)}`:"No updates yet"}</span><div className="pf-actions"><a href={detailsHref(p.id)} className="pf-btn" title="Project details: edit, status, delete"><Settings2 size={13}/>Details</a><a href={projectHref(p.id)} className="pf-btn primary">Open<ArrowRight size={13}/></a></div></div>
      </article>;})}</div>
      {!shown.length&&<div className="portfolio-empty"><Search size={24}/><h2>{all.length?"No matching projects":"No projects yet"}</h2><p>{all.length?"Try a different name, code or location.":"Add a project to start its trackers."}</p><button className="btn" onClick={()=>setSearch("")}>Clear search</button></div>}

      {shown.length>0&&<div className="pf-charts">
        <section className="chart-card"><div className="chart-heading"><div><h2>Progress by project</h2><p>TDS approved, ordered and delivered, as a share of each project’s material packages</p></div></div>
          <ColumnChart percent groupWidth={190} ariaLabel="Progress by project" series={progressSeries} format={v=>`${v}%`}
            groups={shown.map(s=>({label:s.project.name,sub:`${s.total} packages`,href:projectHref(s.project.id),values:[pct(s.approved,s.total),pct(s.ordered,s.total),pct(s.delivered,s.total)]}))}/>
          <Legend series={progressSeries}/>
        </section>
        <section className="chart-card"><div className="chart-heading"><div><h2>Cost position</h2><p>Project cost incl. GST, purchase budget after margin, and billing to date, per project</p></div></div>
          <ColumnChart groupWidth={250} ariaLabel="Cost position by project" series={costSeries} format={short}
            groups={shown.map(s=>({label:s.project.name,sub:s.project.contract?`${marginRate(s.project)}% margin kept`:"contract value not set",href:detailsHref(s.project.id),values:[s.cost,s.purchase,s.billed]}))}/>
          <Legend series={costSeries}/>
        </section>
      </div>}

      {shown.length>0&&<section className="chart-card pf-table-card"><div className="chart-heading"><div><h2>Needs attention</h2><p>Items in each project that need a decision or follow-up. Open a project for the detail.</p></div></div>
        <div className="pf-table-wrap"><table className="pf-table" aria-label="Attention items by project"><thead><tr><th>Project</th><th>Status</th><th>Project cost</th>{cols.map(c=><th key={c.key}>{c.label}</th>)}<th>Last updated</th><th><span className="sr-only">Details</span></th></tr></thead><tbody>
          {shown.map(s=><tr key={s.project.id}><td><a href={projectHref(s.project.id)}>{s.project.name}</a><small>{s.project.code}</small></td><td><span className={`pf-state ${STATE[s.status].cls}`}>{STATE[s.status].text}</span></td><td>{s.project.contract?short(s.cost):"—"}</td>{cols.map(c=><td key={c.key} className={s.attention[c.key]?"warn":""}>{s.attention[c.key]}</td>)}<td>{updatedLabel(s.latest)}</td><td><a className="pf-btn pf-btn-compact" href={detailsHref(s.project.id)} title={`${s.project.name} details`}><Settings2 size={12}/>Details</a></td></tr>)}
          <tr className="pf-total"><td>All projects</td><td/><td>{short(tot(s=>s.cost,shown))}</td>{cols.map(c=><td key={c.key}>{tot(s=>s.attention[c.key],shown)}</td>)}<td/><td/></tr>
        </tbody></table></div>
      </section>}
      <p className="portfolio-note">Figures come from each project’s trackers (TDS, Procurement, Drawing, WMS). TDS approval includes approvals with comments; ordered means LOI or PO issued. Project status, cost and deletion are managed from each project’s details page.</p>
      <footer><span>Unique Engineers</span><span>INR</span></footer>
    </main></div>
  </div>;
}
