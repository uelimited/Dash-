"use client";
// Portfolio home: every project at management level. Figures come from each project's trackers
// (TDS, Procurement, Drawing, WMS); a project without tracker items falls back to its older registers.
import Link from "next/link";
import {deleteWorkspaceProject} from "@/lib/local-workspace";
import React,{useState} from "react";
import ProjectDialog from "./project-dialog";
import TdsProgressSummary from "@/components/shared/tds-progress-summary";
import {ArrowRight,ArrowUpRight,Building2,BarChart3,Files,FlaskConical,Menu,Trash2,Flame,Layers3,LayoutGrid,Search,Server,Settings2,ShoppingBag,Wallet} from "lucide-react";
import {type Project,type Workspace,dateLabel,pct,money,sum,contractWithGst,purchaseBudget,marginRate,projectStatus} from "@/lib/project";
import {overviewData} from "@/lib/overview";
import {portfolioSummary,projectSummary,projectHref,updatedLabel} from "@/lib/portfolio";
import {colors} from "@/lib/chart-palette";
import {countWms} from "@/sidebar/trackers/wms/schema";

const accents=["#3979ed","#8270d8","#299d8a","#d98b3a","#c75d7a"];
const icons=[Building2,Server,Flame,Layers3,Building2];
const look=(index:number)=>({color:accents[index%accents.length],Icon:icons[index%icons.length]});
const isApproved=(s:string|null|undefined)=>s==="Approved"||s==="Approved with Comments"||s==="Approved with comments";
const detailsHref=(id:string)=>`/project-details?project=${encodeURIComponent(id)}`;
/** Compact rupee label for charts: ₹186.5 Cr, ₹52 L. */
const short=(n:number)=>n>=1e7?`₹${+(n/1e7).toFixed(2)} Cr`:n>=1e5?`₹${+(n/1e5).toFixed(1)} L`:money(n);

function summarise(p:Project){
  const base=projectSummary(p);
  const a=overviewData(p),total=a.items.length;
  const drawing=p.design,wms=countWms(p.wms??[],p.asOf);
  const attention=a.attention.tdsOverdue+a.attention.awaitingReply+a.attention.toResubmit+a.attention.approvedNotOrdered+a.attention.ordersLate;
  return {...base,project:p,status:projectStatus(p),total,approved:a.approved,ordered:a.ordered,delivered:a.delivered,attention:a.attention,attentionCount:attention,
    cost:contractWithGst(p),purchase:purchaseBudget(p),billed:sum(p.bills,"billed"),
    drawings:{total:drawing.length,approved:drawing.filter(d=>isApproved(d.status)).length},wms,
    hasRecords:base.hasRecords||total>0||drawing.length>0||wms.total>0,latest:base.latest};
}
type Summary=ReturnType<typeof summarise>;

function CardProgress({label,value,total,color}:{label:string;value:number;total:number;color:string}){
  return <div className="ref-card-progress">
    <div><span>{label}</span><strong>{total?<>{value}<small> / {total}</small></>:"—"}</strong></div>
    <div className="ref-progress-track" aria-hidden="true"><i style={{width:pct(value,total)+"%",background:color}}/></div>
  </div>;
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

const STATE:Record<string,{cls:string;text:string}>={"Active":{cls:"on",text:"Active"},"On hold":{cls:"hold",text:"On hold"},"Discontinued":{cls:"off",text:"Discontinued"},"Completed":{cls:"on",text:"Completed"}};

export default function Portfolio({workspace,version,view,PortfolioPage}:{workspace:Workspace;version:number;view:"overview"|"productivity"|"completed";PortfolioPage?:React.ComponentType<{workspace:Workspace}>}){
  const [mobileNav,setMobileNav]=useState(false);
  const canEdit=true;
  const [search,setSearch]=useState("");
  const [adding,setAdding]=useState(false),[deleting,setDeleting]=useState<string|null>(null),[error,setError]=useState("");
  async function deleteProject(id:string,name:string){
    if(!window.confirm(`Delete ${name} and its project records and uploaded workbooks? This cannot be undone.`))return;
    setDeleting(id);setError("");
    try{
      await deleteWorkspaceProject(id,version);
    }catch(e){setError(e instanceof Error?e.message:"Project could not be deleted.");}finally{setDeleting(null);}
  }
  const completed = view === "completed";
  const liveProjects = workspace.projects.filter(project => !project.demo);
  const completedCount = liveProjects.filter(project => projectStatus(project) === "Completed").length;
  const projects = liveProjects.filter(project => (projectStatus(project) === "Completed") === completed);
  const samples=workspace.projects.filter(project=>project.demo);
  const all=projects.map(summarise);
  const shown=all.filter(s=>`${s.project.name} ${s.project.code} ${s.project.location}`.toLowerCase().includes(search.trim().toLowerCase()));
  const tot=(k:(s:Summary)=>number,list=all)=>list.reduce((n,s)=>n+k(s),0);
  const metrics=portfolioSummary({ ...workspace, projects });
  const cols=[
    {key:"tdsOverdue",label:"TDS overdue"},{key:"awaitingReply",label:"Reply > 14 days"},{key:"toResubmit",label:"Rejected / resubmit"},{key:"approvedNotOrdered",label:"Approved, not ordered"},{key:"ordersLate",label:"Orders past target"},
  ] as const;
  const progressSeries=[{label:"TDS approved",color:colors.blue},{label:"Ordered",color:colors.purple},{label:"Delivered",color:colors.teal}];
  const costSeries=[{label:"Project cost",color:"#9fb3cc"},{label:"Purchase budget",color:colors.purple},{label:"Billed to date",color:colors.teal}];
  return <div className={`app portfolio-app${mobileNav?" nav-open":""}`}>
    <aside className="sidebar"><div className="brand"><span className="brand-mark">u</span><span>Project Control</span></div><div className="project-name"><span>Unique Engineers</span><small>Project portfolio</small></div><nav><Link className={view==="overview"?"selected":undefined} href="/" aria-current={view==="overview"?"page":undefined}><LayoutGrid size={18}/>Overview</Link><Link className={view==="productivity"?"selected":undefined} href="/productivity" aria-current={view==="productivity"?"page":undefined}><BarChart3 size={18}/>Productivity Analysis</Link></nav><div className="portfolio-nav-label">Projects</div><nav className="portfolio-project-nav">{all.map((s,i)=><Link key={s.project.id} href={projectHref(s.project.id)}><i style={{background:look(i).color}}/><span>{s.project.name}</span><ArrowUpRight size={13}/></Link>)}</nav><div className="sidebar-bottom">{samples.map(p=><Link key={p.id} className="sample-link" href={projectHref(p.id)}><FlaskConical size={16}/>{samples.length===1?"Sample dashboard":p.name}</Link>)}<div className="sidebar-foot">Unique Engineers<small>Private workspace</small></div></div></aside>
    {mobileNav&&<button className="nav-scrim" aria-label="Close navigation" onClick={()=>setMobileNav(false)}/>}
    <div className="workspace portfolio-workspace"><header className="topbar"><button className="menu-button icon-button" aria-label="Open navigation" onClick={()=>setMobileNav(!mobileNav)}><Menu size={20}/></button><span>{completed ? "Completed projects" : "All projects"}</span><div className="portfolio-top-actions"><span>{all.length} projects · INR</span></div></header><main>
      {PortfolioPage?<><div className="page-heading"><div><p className="eyebrow">Unique Engineers</p><h1>Productivity Analysis</h1></div></div><PortfolioPage workspace={workspace}/></>:<>
      <div className="page-heading ref-portfolio-heading"><div><p className="eyebrow">Unique Engineers</p><h1>{completed ? "Completed projects" : "Project overview"}</h1><p className="portfolio-subtitle">{completed ? "Open a completed project to see its records and reports." : "TDS, procurement and costs across your projects."}</p></div><span className="ref-project-count">{all.length} {all.length===1?"project":"projects"}</span></div>
      {error&&<p className="form-error" role="alert">{error}</p>}{canEdit&&adding&&<ProjectDialog onClose={()=>setAdding(false)}/>}

      <section className="ref-portfolio-metrics" aria-label="Portfolio metrics">
        <div><span><Layers3 size={19}/>Projects</span><strong>{all.length}</strong><small>{metrics.withRecords} with records · {all.length-metrics.withRecords} awaiting records</small></div>
        <div><span><Files size={19}/>TDS progress</span><TdsProgressSummary {...metrics.tds} stacked/><small>Approved includes approval with comments</small></div>
        <div><span><ShoppingBag size={19}/>Orders placed</span><strong>{metrics.ordered}<em> / {metrics.total}</em></strong><small>LOI, PO and delivered packages</small></div>
        <div><span><Wallet size={19}/>Order value</span><strong>{metrics.pricedOrders?short(metrics.orderValue):"—"}</strong><small>{metrics.pricedOrders?`${metrics.pricedOrders} orders with recorded values`:"No order values recorded"}</small></div>
      </section>

      <div className="portfolio-section-heading ref-project-tools"><h2>Projects</h2><div>{completed ? <Link className="btn" href="/">Back to overview</Link> : <Link className="btn" href="/completed-projects">Completed projects ({completedCount})</Link>}<label className="portfolio-search"><Search size={16}/><input aria-label="Search projects" placeholder="Search projects" value={search} onChange={e=>setSearch(e.target.value)}/></label>{canEdit&&!completed&&<button className="btn primary" onClick={()=>setAdding(true)}>Add project</button>}</div></div>
      <div className="ref-project-cards">{shown.map(s=>{
        const p=s.project, {color,Icon}=look(projects.indexOf(p)), href=projectHref(p.id);
        const status=s.status==="Active"?(s.hasRecords?"Records added":"Awaiting records"):s.status;
        return <article className="ref-project-card" key={p.id} style={{"--accent":color} as React.CSSProperties}>
          <div className="ref-card-body">
            <div className="ref-card-top"><span className="ref-card-icon"><Icon size={24}/></span><span className={s.hasRecords&&s.status==="Active"?"has-records":""}>{status}</span></div>
            <Link className="ref-card-title" href={href}><h3>{p.name}</h3><ArrowUpRight size={19}/></Link>
            <p>{p.code}{p.location?` · ${p.location}`:""}</p>
            <div className="ref-card-sources">
              <p>TDS: {p.sources?.tds?.asOf?dateLabel(p.sources.tds.asOf):"—"}</p>
              <p>Procurement: {p.sources?.procurement?.asOf?dateLabel(p.sources.procurement.asOf):"—"}</p>
            </div>
            <h4>TDS progress</h4>
            <TdsProgressSummary {...s.tds}/>
            <CardProgress label="Orders placed" value={s.ordered} total={s.total} color={colors.purple}/>
            <CardProgress label="First fix delivered" value={s.firstFix.delivered} total={s.firstFix.hasDeliveryStatus?s.firstFix.total:0} color={colors.purple}/>
            <div className="ref-card-budget"><div><span>Procurement vs budget</span><strong>{s.comparable?money(s.difference):"—"}</strong></div><p>{s.comparable?`${s.comparable} comparable orders`:"Awaiting budget and order values"}</p></div>
          </div>
          <footer className="ref-card-footer">
            <div><small>Last updated</small><span>{updatedLabel(s.latest)}</span>{s.latest&&<span>{new Date(s.latest).toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata",hour:"numeric",minute:"2-digit"})} IST</span>}</div>
            <div><Link href={detailsHref(p.id)} aria-label={`Details for ${p.name}`} title="Project details"><Settings2 size={14}/></Link><button type="button" className="icon-button" disabled={deleting!==null} onClick={()=>void deleteProject(p.id,p.name)} aria-label={`Delete ${p.name}`}><Trash2 size={14}/></button><Link className="ref-open-project" href={href}>Open project<ArrowRight size={16}/></Link></div>
          </footer>
        </article>;
      })}</div>
      {!shown.length&&<div className="portfolio-empty"><Search size={24}/><h2>{all.length?"No matching projects":completed?"No completed projects yet":"No projects yet"}</h2><p>{all.length?"Try a different name, code or location.":completed?"Projects appear here after you set their status to Completed in Project details.":"Add a project to start its trackers."}</p>{search && <button className="btn" onClick={()=>setSearch("")}>Clear search</button>}</div>}

      {shown.length>0&&<details className="ref-portfolio-reports"><summary>Portfolio reports</summary><div className="pf-charts">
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
      </div>

      <section className="chart-card pf-table-card"><div className="chart-heading"><div><h2>Needs attention</h2><p>Items in each project that need a decision or follow-up. Open a project for the detail.</p></div></div>
        <div className="pf-table-wrap"><table className="pf-table" aria-label="Attention items by project"><thead><tr><th>Project</th><th>Status</th><th>Project cost</th>{cols.map(c=><th key={c.key}>{c.label}</th>)}<th>Last updated</th><th><span className="sr-only">Details</span></th></tr></thead><tbody>
          {shown.map(s=><tr key={s.project.id}><td><Link href={projectHref(s.project.id)}>{s.project.name}</Link><small>{s.project.code}</small></td><td><span className={`pf-state ${STATE[s.status].cls}`}>{STATE[s.status].text}</span></td><td>{s.project.contract?short(s.cost):"—"}</td>{cols.map(c=><td key={c.key} className={s.attention[c.key]?"warn":""}>{s.attention[c.key]}</td>)}<td>{updatedLabel(s.latest)}</td><td><Link className="pf-btn pf-btn-compact" href={detailsHref(s.project.id)} title={`${s.project.name} details`}><Settings2 size={12}/>Details</Link></td></tr>)}
          <tr className="pf-total"><td>All projects</td><td/><td>{short(tot(s=>s.cost,shown))}</td>{cols.map(c=><td key={c.key}>{tot(s=>s.attention[c.key],shown)}</td>)}<td/><td/></tr>
        </tbody></table></div>
      </section></details>}
      <p className="portfolio-note">Figures come from each project’s trackers (TDS, Procurement, Drawing, WMS). TDS approval includes approvals with comments; ordered means LOI or PO issued. Project status, cost and deletion are managed from each project’s details page.</p>
      <footer><span>Unique Engineers</span><span>INR</span></footer>
    </>}</main></div>
  </div>;
}
