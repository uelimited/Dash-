"use client";

import ProjectControl from "@/components/project-control";
import {useState} from "react";
import {ArrowUpRight,ChevronRight} from "lucide-react";
import {approved,dateLabel,inRegister,ordered,type Row} from "@/lib/project";
import {Empty} from "@/components/shared/page-ui";
import type {PageProps} from "@/sidebar/page-navigation";

const teams=["TDS","Procurement","Design"] as const;
type Team=typeof teams[number];
type Action={row:Row;team:Team;status:string;next:string;due?:string};
type Group={title:string;actions:Action[]};

function FocusPage({p}:PageProps){
  const [team,setTeam]=useState("All teams");
  const [trade,setTrade]=useState("All trades");
  const [query,setQuery]=useState("");
  const tds=p.items.filter(row=>inRegister(row,"tds")&&!approved(row));
  const procurement=p.items.filter(row=>inRegister(row,"procurement")&&!ordered(row));
  const needsSubmission=(row:Row)=>["Not started","In preparation"].includes(row.tds);
  const tdsAction=(row:Row,next:string,due:string|undefined):Action=>({row,team:"TDS",status:row.tds,next,due});
  const groups:Group[]=[
    {title:"PO sent, TDS pending",actions:tds.filter(row=>inRegister(row,"procurement")&&ordered(row)).map(row=>
      tdsAction(row,needsSubmission(row)?"Submit TDS":row.tds==="Under review"?"Follow up on approval":row.tds==="Not recorded"?"Confirm submission status":"Review comments and resubmit",needsSubmission(row)?row.submissionDue:row.due))},
    {title:"Submit these TDS next",actions:tds.filter(needsSubmission).map(row=>tdsAction(row,"Submit TDS",row.submissionDue))},
    {title:"Revise and resubmit these TDS",actions:tds.filter(row=>["Revise & resubmit","Rejected"].includes(row.tds)).map(row=>tdsAction(row,"Review comments and resubmit",row.due))},
    {title:"Chase these TDS approvals",actions:tds.filter(row=>row.tds==="Under review").map(row=>tdsAction(row,"Follow up on approval",row.due))},
    {title:"Move these packages to order",actions:procurement.filter(row=>row.stage==="Make final").map(row=>({row,team:"Procurement",status:row.stage,next:"Prepare LOI or purchase order",due:row.required}))},
    {title:"Get vendor inputs for these packages",actions:procurement.filter(row=>["Not started","Not recorded","RFQ sent","In negotiation"].includes(row.stage)).map(row=>({row,team:"Procurement",status:row.stage,next:row.stage==="Not recorded"?"Confirm procurement progress":row.stage==="Not started"?"Request vendor quotes":"Follow up with vendors",due:row.required}))},
    {title:"Submit these drawings next",actions:p.design.filter(row=>["Not started","In progress"].includes(row.status)).map(row=>({row,team:"Design",status:row.status,next:"Submit drawing",due:row.due}))},
    {title:"Revise and resubmit these drawings",actions:p.design.filter(row=>["Revise & resubmit","Rejected"].includes(row.status)).map(row=>({row,team:"Design",status:row.status,next:"Resolve comments and resubmit",due:row.due}))},
    {title:"Chase these drawing approvals",actions:p.design.filter(row=>row.status==="Under review").map(row=>({row,team:"Design",status:row.status,next:"Follow up on approval",due:row.due}))},
  ];
  const search=query.trim().toLowerCase();
  const visible=groups.map(group=>({...group,actions:group.actions.filter(action=>
    (team==="All teams"||action.team===team)&&(trade==="All trades"||action.row.trade===trade)&&
    (!search||[action.row.name,action.row.front,action.row.trade,action.row.tdsNo,action.row.drawingNo].join(" ").toLowerCase().includes(search))
  ).sort((a,b)=>(a.due||"9999").localeCompare(b.due||"9999"))})).filter(group=>group.actions.length);
  return <div className="project-section-stack">
    <div className="project-section-filters">
      <label>Team <select value={team} onChange={e=>setTeam(e.target.value)}><option>All teams</option>{teams.map(name=><option key={name}>{name}</option>)}</select></label>
      <label>Trade <select value={trade} onChange={e=>setTrade(e.target.value)}><option>All trades</option>{p.trades.map(name=><option key={name}>{name}</option>)}</select></label>
      <input aria-label="Search next focus" placeholder="Search next focus" value={query} onChange={e=>setQuery(e.target.value)}/>
    </div>
    {visible.map(group=><details key={group.title} className="surface next-focus-group">
      <summary className="section-title next-focus-group-toggle">
        <span className="next-focus-group-label">{group.title} <span className="portfolio-count">{group.actions.length}</span></span>
        <ChevronRight size={18} aria-hidden="true"/>
      </summary>
      <ul className="next-focus-tasks">
        {group.actions.map(({row,team,status,next,due})=><li key={row.id}>
          <details className="next-focus-task">
            <summary>
              <ChevronRight size={16} aria-hidden="true"/>
              <span>{row.name}</span>
              <small>{row.trade}</small>
            </summary>
            <div className="next-focus-task-body">
              <dl>
                <div><dt>Current position</dt><dd>{status}</dd></div>
                <div><dt>Next action</dt><dd>{next}</dd></div>
                <div><dt>Target date</dt><dd>{dateLabel(due||"")}</dd></div>
              </dl>
              <a href={`/${team.toLowerCase()}?project=${encodeURIComponent(p.id)}&search=${encodeURIComponent(row.id)}`}>
                Open {team} tracker <ArrowUpRight size={14} aria-hidden="true"/>
              </a>
            </div>
          </details>
        </li>)}
      </ul>
    </details>)}
    {!visible.length&&<section className="surface"><Empty/></section>}
  </div>;
}

export default function Page() {
  return <ProjectControl view="focus" ProjectPage={FocusPage}/>;
}
