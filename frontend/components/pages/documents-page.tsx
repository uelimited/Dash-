"use client";
import React,{useEffect,useMemo,useState} from "react";
import {Download,ExternalLink,FileSpreadsheet,FileText,File,FolderOpen,Search} from "lucide-react";
import {dateLabel} from "@/lib/project";
import {SectionTitle} from "../shared/page-ui";
import type {PageProps} from "./types";

type Doc={name:string;path:string;size:number;modified:string};
type Category={name:string;files:Doc[]};

const size=(bytes:number)=>bytes>=1048576?`${(bytes/1048576).toFixed(1)} MB`:`${Math.max(1,Math.round(bytes/1024))} KB`;
const ext=(name:string)=>name.split(".").pop()?.toLowerCase()||"";
const title=(name:string)=>name.replace(/\.[^.]+$/,"");
// Folder names are numbered for ordering on disk ("01 Contract & LOI"); the number is not shown.
const heading=(name:string)=>name.replace(/(^|\/ )\d+\s+/g,"$1");
function Icon({name}:{name:string}){const e=ext(name);return e==="pdf"?<FileText size={18} strokeWidth={1.6}/>:/^xls/.test(e)?<FileSpreadsheet size={18} strokeWidth={1.6}/>:<File size={18} strokeWidth={1.6}/>;}

export default function ProjectDocumentsPage({p}:PageProps){
  const [categories,setCategories]=useState<Category[]|null>(null);
  const [error,setError]=useState("");
  const [search,setSearch]=useState("");
  useEffect(()=>{
    let active=true;
    fetch(`/api/project-documents?project=${encodeURIComponent(p.id)}`,{cache:"no-store"})
      .then(async r=>{const data=await r.json();if(!r.ok)throw new Error(data.error||"Documents could not be loaded.");if(active)setCategories(data.categories);})
      .catch(e=>{if(active)setError(e.message);});
    return()=>{active=false;};
  },[p.id]);
  const shown=useMemo(()=>{
    const q=search.trim().toLowerCase();
    return (categories||[]).map(c=>({...c,files:q?c.files.filter(f=>f.name.toLowerCase().includes(q)||c.name.toLowerCase().includes(q)):c.files})).filter(c=>c.files.length);
  },[categories,search]);
  const link=(doc:Doc,download?:boolean)=>`/api/project-documents?project=${encodeURIComponent(p.id)}&file=${encodeURIComponent(doc.path)}${download?"&download=1":""}`;
  const total=(categories||[]).reduce((n,c)=>n+c.files.length,0);

  if(error)return <div className="error-banner" role="alert"><span>{error}</span></div>;
  if(!categories)return <div className="empty" role="status">Loading documents…</div>;
  if(!total)return <section className="surface"><div className="documents-empty"><FolderOpen size={28} strokeWidth={1.4}/><h2>No documents yet</h2><p>Client input documents for {p.name} will appear here once they are added to the project.</p></div></section>;

  return <div className="documents">
    <div className="documents-bar">
      <div className="documents-count"><strong>{total}</strong><span>documents</span><i/><strong>{categories.length}</strong><span>categories</span></div>
      <label className="search-field documents-search"><Search size={14}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search documents" aria-label="Search documents"/></label>
    </div>
    {shown.length?shown.map(c=><section className="surface documents-group" key={c.name}>
      <SectionTitle action={<span className="documents-group-count">{c.files.length} {c.files.length===1?"file":"files"}</span>}>{heading(c.name)}</SectionTitle>
      <ul className="documents-list">{c.files.map(doc=><li key={doc.path}>
        <a className="documents-file" href={link(doc)} target="_blank" rel="noopener">
          <span className={`documents-icon ${ext(doc.name)}`}><Icon name={doc.name}/></span>
          <span className="documents-name"><b>{title(doc.name)}</b><small>{ext(doc.name).toUpperCase()} · {size(doc.size)} · Added {dateLabel(doc.modified.slice(0,10))}</small></span>
        </a>
        <div className="documents-actions">
          <a className="btn" href={link(doc)} target="_blank" rel="noopener"><ExternalLink size={13}/>Open</a>
          <a className="btn" href={link(doc,true)} download><Download size={13}/>Download</a>
        </div>
      </li>)}</ul>
    </section>):<div className="empty">No documents match “{search}”.</div>}
  </div>;
}
