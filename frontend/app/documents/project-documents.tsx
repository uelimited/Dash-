"use client";
import React,{useCallback,useEffect,useMemo,useState} from "react";
import {Download,Trash2,FileSpreadsheet,FileText,File,PencilRuler,Search,Upload} from "lucide-react";
import DocumentUploadDialog from "@/components/document-upload";
import {dateLabel} from "@/lib/project";
import {DOCUMENT_CATEGORIES,DRAWINGS_FOLDER,documentLabel} from "@/lib/documents";
import {SectionTitle} from "@/components/shared/page-ui";

type Doc={name:string;path:string;size:number;modified:string;sub:string};
type Category={folder:string;files:Doc[]};

const size=(bytes:number)=>bytes>=1048576?`${(bytes/1048576).toFixed(1)} MB`:`${Math.max(1,Math.round(bytes/1024))} KB`;
const ext=(name:string)=>name.split(".").pop()?.toLowerCase()||"";
const title=(name:string)=>name.replace(/\.[^.]+$/,"");
function Icon({name}:{name:string}){const e=ext(name);return e==="pdf"?<FileText size={18} strokeWidth={1.6}/>:/^xls/.test(e)?<FileSpreadsheet size={18} strokeWidth={1.6}/>:/^(dwg|dxf)$/.test(e)?<PencilRuler size={18} strokeWidth={1.6}/>:<File size={18} strokeWidth={1.6}/>;}

export default function ProjectDocuments({projectId,projectName}:{projectId:string;projectName:string}){
  const canEdit=true;
  const [categories,setCategories]=useState<Category[]|null>(null);
  const [error,setError]=useState("");
  const [search,setSearch]=useState("");
  const [uploading,setUploading]=useState<{folder?:string}|null>(null);
  const load=useCallback(()=>fetch(`/dash-api/project-documents?project=${encodeURIComponent(projectId)}`,{cache:"no-store"})
    .then(async r=>{const data=await r.json();if(!r.ok)throw new Error(data.error||"Documents could not be loaded.");setCategories(DOCUMENT_CATEGORIES.map(({folder})=>({folder,files:data
      .filter((file:{folder?:string})=>(file.folder||"06 Other Documents")===folder)
      .map((file:{id:string;name:string;size:number;uploadedAt:string;discipline?:string})=>({
        name:file.name,path:file.id,size:file.size,modified:file.uploadedAt,sub:file.discipline||"",
      }))})));setError("");})
    .catch(e=>setError(e.message)),[projectId]);
  useEffect(()=>{void load();},[load]);
  const q=search.trim().toLowerCase();
  const shown=useMemo(()=>(categories||[]).map(c=>({...c,files:q?c.files.filter(f=>`${f.name} ${f.sub} ${documentLabel(c.folder)}`.toLowerCase().includes(q)):c.files})).filter(c=>!q||c.files.length),[categories,q]);
  const link=(doc:Doc,download?:boolean)=>`/dash-api/project-documents?project=${encodeURIComponent(projectId)}&file=${encodeURIComponent(doc.path)}${download?"&download=1":""}`;
  async function remove(doc:Doc){
    if(!window.confirm(`Delete “${doc.name}” from this project?`))return;
    try{
      const response=await fetch(link(doc),{method:"DELETE",headers:{"X-Dash-Request":"1"}});
      if(!response.ok)throw new Error((await response.json()).error||"Could not delete the document.");
      await load();
    }catch(error){setError(error instanceof Error?error.message:"Could not delete the document.");}
  }
  const total=(categories||[]).reduce((n,c)=>n+c.files.length,0);
  const filled=(categories||[]).filter(c=>c.files.length).length;

  if(error&&!categories)return <div className="error-banner" role="alert"><span>{error}</span></div>;
  if(!categories)return <div className="empty" role="status">Loading documents…</div>;

  const row=(doc:Doc)=><li key={doc.path}>
    <a className="documents-file" href={link(doc)} download>
      <span className={`documents-icon ${ext(doc.name)}`}><Icon name={doc.name}/></span>
      <span className="documents-name"><b>{title(doc.name)}</b><small>{ext(doc.name).toUpperCase()} · {size(doc.size)} · Added {dateLabel(doc.modified.slice(0,10))}</small></span>
    </a>
    <div className="documents-actions">
      <button type="button" className="btn" onClick={()=>void remove(doc)} aria-label={`Delete ${doc.name}`}><Trash2 size={13}/></button>
      <a className="btn" href={link(doc,true)} download><Download size={13}/>Download</a>
    </div>
  </li>;

  return <div className="documents">
    <div className="documents-bar">
      <div className="documents-count"><strong>{total}</strong><span>{total===1?"document":"documents"}</span><i/><strong>{filled}</strong><span>of {categories.length} categories</span></div>
      <div className="documents-tools">
        <label className="search-field documents-search"><Search size={14}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search documents" aria-label="Search documents"/></label>
        {canEdit&&<button className="btn primary documents-upload" onClick={()=>setUploading({})}><Upload size={14}/>Upload documents</button>}
      </div>
    </div>
    {error&&<div className="error-banner" role="alert"><span>{error}</span></div>}
    {shown.length?shown.map(c=>{
      const subs=[...new Set(c.files.map(f=>f.sub))];
      return <section className="surface documents-group" key={c.folder}>
        <SectionTitle action={<span className="documents-group-actions"><span className="documents-group-count">{c.files.length} {c.files.length===1?"file":"files"}</span>{canEdit&&<button className="text-link" onClick={()=>setUploading({folder:c.folder})}><Upload size={13}/>Upload</button>}</span>}>{documentLabel(c.folder)}</SectionTitle>
        {!c.files.length?<p className="documents-none">{c.folder===DRAWINGS_FOLDER?"No client drawings yet. Upload them by discipline: architectural, structural, electrical, HVAC, PHE, fire and ELV.":"No documents in this category yet."}</p>
          :subs.length===1&&!subs[0]?<ul className="documents-list">{c.files.map(row)}</ul>
          :subs.map(sub=><div className="documents-sub" key={sub||"_"}><h3>{sub||"General"}<small>{c.files.filter(f=>f.sub===sub).length}</small></h3><ul className="documents-list">{c.files.filter(f=>f.sub===sub).map(row)}</ul></div>)}
      </section>;
    }):<div className="empty">No documents match “{search}”.</div>}
    {uploading&&<DocumentUploadDialog projectId={projectId} projectName={projectName} defaultFolder={uploading.folder} onClose={()=>setUploading(null)} onUploaded={()=>void load()}/>}
  </div>;
}
