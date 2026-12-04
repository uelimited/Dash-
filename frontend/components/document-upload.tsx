"use client";
import React,{useEffect,useRef,useState} from "react";
import {Check,FileText,UploadCloud,X} from "lucide-react";
import {DOCUMENT_CATEGORIES,DRAWINGS_FOLDER,DRAWING_DISCIPLINES,MAX_DOCUMENT_BYTES,guessCategory,uploadDocument} from "@/lib/documents";

export type PickedDocument={id:string;file:File;folder:string;discipline:string;state?:"uploading"|"done"|"failed";error?:string};
const size=(bytes:number)=>bytes>=1048576?`${(bytes/1048576).toFixed(1)} MB`:`${Math.max(1,Math.round(bytes/1024))} KB`;

/** Choose files and say where each one goes (category, and discipline for drawings). */
export function DocumentPicker({items,setItems,disabled,defaultFolder}:{items:PickedDocument[];setItems:React.Dispatch<React.SetStateAction<PickedDocument[]>>;disabled?:boolean;defaultFolder?:string}){
  const input=useRef<HTMLInputElement>(null);
  const [dragging,setDragging]=useState(false);
  function add(files:FileList|null){
    if(!files?.length)return;
    const next=[...files].map(file=>{const guess=guessCategory(file.name);const folder=defaultFolder||guess.folder;return {id:crypto.randomUUID(),file,folder,discipline:folder===DRAWINGS_FOLDER?guess.discipline||"General":""};});
    setItems(current=>[...current,...next]);
    if(input.current)input.current.value="";
  }
  const update=(id:string,patch:Partial<PickedDocument>)=>setItems(current=>current.map(item=>item.id===id?{...item,...patch}:item));
  return <div className="doc-picker">
    <button type="button" className={`doc-drop ${dragging?"dragging":""}`} disabled={disabled} onClick={()=>input.current?.click()}
      onDragOver={e=>{e.preventDefault();setDragging(true);}} onDragLeave={()=>setDragging(false)} onDrop={e=>{e.preventDefault();setDragging(false);if(!disabled)add(e.dataTransfer.files);}}>
      <UploadCloud size={22} strokeWidth={1.5}/><b>Choose files or drop them here</b><small>PDF, Excel, Word, drawings (DWG, DXF) · up to 200 MB each</small>
    </button>
    <input ref={input} type="file" multiple hidden onChange={e=>add(e.target.files)}/>
    {items.length>0&&<ul className="doc-picked">{items.map(item=><li key={item.id} className={item.state||""}>
      <span className="doc-picked-name"><FileText size={15} strokeWidth={1.6}/><span><b title={item.file.name}>{item.file.name}</b><small>{item.state==="failed"?item.error:item.file.size>MAX_DOCUMENT_BYTES?"Larger than 200 MB":size(item.file.size)}</small></span></span>
      <select aria-label={`Category for ${item.file.name}`} value={item.folder} disabled={disabled||!!item.state} onChange={e=>update(item.id,{folder:e.target.value,discipline:e.target.value===DRAWINGS_FOLDER?item.discipline||"General":""})}>
        {DOCUMENT_CATEGORIES.map(c=><option key={c.folder} value={c.folder}>{c.label}</option>)}
      </select>
      {item.folder===DRAWINGS_FOLDER?<select aria-label={`Discipline for ${item.file.name}`} value={item.discipline} disabled={disabled||!!item.state} onChange={e=>update(item.id,{discipline:e.target.value})}>{DRAWING_DISCIPLINES.map(d=><option key={d}>{d}</option>)}</select>:<span/>}
      {item.state==="done"?<span className="doc-picked-state"><Check size={15}/></span>:item.state==="uploading"?<span className="doc-picked-state">…</span>:<button type="button" className="icon-button" aria-label={`Remove ${item.file.name}`} disabled={disabled} onClick={()=>setItems(current=>current.filter(x=>x.id!==item.id))}><X size={14}/></button>}
    </li>)}</ul>}
  </div>;
}

/** Uploads every picked file that is not uploaded yet. Returns how many failed. */
export async function uploadPicked(projectId:string,items:PickedDocument[],setItems:React.Dispatch<React.SetStateAction<PickedDocument[]>>){
  let failed=0;
  for(const item of items){
    if(item.state==="done")continue;
    const set=(patch:Partial<PickedDocument>)=>setItems(current=>current.map(x=>x.id===item.id?{...x,...patch}:x));
    if(item.file.size>MAX_DOCUMENT_BYTES){failed++;set({state:"failed",error:"Larger than 200 MB"});continue;}
    set({state:"uploading",error:""});
    try{await uploadDocument(projectId,item.file,item.folder,item.discipline);set({state:"done"});}
    catch(e){failed++;set({state:"failed",error:e instanceof Error?e.message:"Upload failed"});}
  }
  return failed;
}

/** Upload dialog on the Project documents page. */
export default function DocumentUploadDialog({projectId,projectName,defaultFolder,onClose,onUploaded}:{projectId:string;projectName:string;defaultFolder?:string;onClose:()=>void;onUploaded:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [items,setItems]=useState<PickedDocument[]>([]);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  useEffect(()=>{dialog.current?.showModal();},[]);
  async function upload(){
    setBusy(true);setError("");
    const failed=await uploadPicked(projectId,items,setItems);
    setBusy(false);onUploaded();
    if(failed)setError(`${failed} ${failed===1?"file was":"files were"} not uploaded. Fix or remove ${failed===1?"it":"them"} and try again.`);
    else onClose();
  }
  const pending=items.filter(i=>i.state!=="done").length;
  return <dialog ref={dialog} className="project-dialog doc-upload-dialog" onCancel={e=>{e.preventDefault();if(!busy)onClose();}} aria-labelledby="doc-upload-title">
    <form onSubmit={e=>{e.preventDefault();void upload();}}>
      <div><h2 id="doc-upload-title">Upload documents</h2><p className="project-dialog-hint doc-upload-sub">{projectName} · client inputs, drawings, specifications and BOQs</p></div>
      <DocumentPicker items={items} setItems={setItems} disabled={busy} defaultFolder={defaultFolder}/>
      {error&&<p role="alert" className="form-error">{error}</p>}
      <div className="project-dialog-actions"><button type="button" className="btn" disabled={busy} onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy||!pending}>{busy?"Uploading…":`Upload${pending?` ${pending} ${pending===1?"file":"files"}`:""}`}</button></div>
    </form>
  </dialog>;
}
