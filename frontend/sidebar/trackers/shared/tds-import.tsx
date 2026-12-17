"use client";

import {useEffect,useId,useRef,useState} from "react";
import {Upload} from "lucide-react";
import {workspaceEvent,type SavedWorkspace} from "@/lib/local-workspace";
import type {TdsPreview,TdsImportEntry,ImportRow,WorkbookTracker} from "@/sidebar/trackers/import/server-tds-import";


const rowKey=(row:ImportRow)=>row.tracker+":"+row.id;
const names={tds:"TDS",procurement:"Procurement",design:"Drawing",wms:"WMS"};
type Preview=TdsPreview&{version:number;digest:string};

export default function TdsImport({projectId}:{projectId:string}){
  const titleId=useId();
  const dialog=useRef<HTMLDialogElement>(null);
  const fileInput=useRef<HTMLInputElement>(null);
  const [file,setFile]=useState<File>();
  const [preview,setPreview]=useState<Preview>();
  const [selected,setSelected]=useState<Set<string>>(new Set());
  const [tracker,setTracker]=useState<WorkbookTracker>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [success,setSuccess]=useState("");

  async function submit(review?:Preview){
    if(!file||busy)return;
    setBusy(true);
    setError("");
    setSuccess("");
    if(!review){setPreview(undefined);setSelected(new Set());}
    try{
      const params=new URLSearchParams({project:projectId,name:file.name});
      const headers:Record<string,string>={"Content-Type":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","X-Dash-Request":"1"};
      if(review){
        headers["X-Dash-Preview-Version"]=String(review.version);
        headers["X-Dash-Preview-Digest"]=review.digest;
        headers["X-Dash-Preview-Selection"]=review.rows.map(row=>selected.has(rowKey(row))?"1":"0").join("");
      }
      const response=await fetch("/dash-api/tds-import?"+params,{method:"POST",headers,body:file});
      const result=await response.json();
      if(!response.ok){
        if(response.status===409)setPreview(undefined);
        throw new Error(result.error||"The workbook could not be imported.");
      }
      if(!review){
        const resultPreview=result as Preview;
        setPreview(resultPreview);
        setSelected(new Set(resultPreview.rows.map(rowKey)));
        setTracker(resultPreview.rows[0]?.tracker??resultPreview.trackers?.[0]?.section);
        return;
      }
      const applied=result as {entry:TdsImportEntry;saved:SavedWorkspace};
      window.dispatchEvent(new CustomEvent(workspaceEvent,{detail:applied.saved}));
      setSuccess(`${applied.entry.updated} updated · ${applied.entry.added??0} added.`);
      setPreview(undefined);
      setFile(undefined);
      dialog.current?.close();
    }catch(error){
      setError(error instanceof Error?error.message:"Could not import the workbook.");
    }finally{setBusy(false);}
  }

  const visible=preview?.rows.filter(row=>row.tracker===tracker)??[];
  const issues=preview?.issues.filter(issue=>issue.tracker===tracker)??[];
  const allChosen=visible.length>0&&visible.every(row=>selected.has(rowKey(row)));
  const sections=[...new Set(preview?.trackers?.map(item=>item.section)??[])];
  return <>
    <button className="btn" type="button" onClick={()=>{
      setPreview(undefined);setFile(undefined);setError("");
      if(fileInput.current)fileInput.current.value="";
      dialog.current?.showModal();
    }}><Upload size={14} aria-hidden="true"/>Upload workbook</button>
    {success&&<p role="status" className="tds-import-message">{success}</p>}
    <dialog className="tds-import-dialog" aria-labelledby={titleId} ref={dialog} onCancel={event=>{if(busy)event.preventDefault();}}>
      <h2 id={titleId}>Upload workbook</h2>
      <p>Review the updates and new rows found in TDS, WMS, Procurement and Drawing. Unchanged rows are skipped and blank cells preserve saved values. Clear any selection you want to skip before applying.</p>
      <form onSubmit={event=>{event.preventDefault();void submit();}}>
        <label>Excel workbook (.xlsx, up to 5 MB)
          <input ref={fileInput} type="file" accept=".xlsx" disabled={busy} onChange={event=>{
            setFile(event.target.files?.[0]);setPreview(undefined);setError("");
          }}/>
        </label>
        <button className="btn" disabled={!file||busy}>{busy?"Working…":"Preview changes"}</button>
      </form>
      {error&&<p role="alert" className="form-error">{error}</p>}
      {preview&&<>
        <div className="tds-import-actions" role="group" aria-label="Trackers found in the workbook">
          {sections.map(section=>{
            const changes=preview.rows.filter(row=>row.tracker===section);
            const chosen=changes.filter(row=>selected.has(rowKey(row))).length;
            return <button type="button" key={section} className="btn" aria-pressed={tracker===section} disabled={busy} onClick={()=>setTracker(section)}>
              {names[section]} · {chosen} of {changes.length} selected
            </button>;
          })}
        </div>
        <p role="status">{preview.trackers?.filter(item=>item.section===tracker).map(item=>item.sheet).join(" · ")} · {visible.filter(row=>!row.isNew).length} updates · {visible.filter(row=>row.isNew).length} additions · {preview.trackers?.filter(item=>item.section===tracker).reduce((total,item)=>total+item.unchanged,0)??0} unchanged</p>
        {visible.length===0&&issues.length===0&&<p>No rows to add or update in this sheet.</p>}
        {issues.length>0&&<details open key={tracker}>
          <summary>{issues.length} issues to review</summary>
          <ul className="tds-import-review">{issues.map((issue,index)=><li key={index}>{issue.sheet}{issue.line>0?" · Row "+issue.line:""} · {issue.message}</li>)}</ul>
        </details>}
        {visible.length>0&&<>
          <button className="btn" type="button" disabled={busy} onClick={()=>setSelected(previous=>{
            const next=new Set(previous);
            for(const row of visible)if(allChosen)next.delete(rowKey(row));else next.add(rowKey(row));
            return next;
          })}>{allChosen?"Deselect all":"Select all"} {tracker&&names[tracker]} changes</button>
          <div className="table-scroll tds-import-review" tabIndex={0}>
          <table aria-label={tracker?names[tracker]+" import changes":"Import changes"}>
            <thead><tr><th>Excel row / material</th><th>Field</th><th>In Dash</th><th>In Excel</th><th>Decision</th></tr></thead>
            {visible.map(row=>{
              const chosen=selected.has(rowKey(row));
              const changes=[...row.changes];
              if(row.addToTds)changes.push({key:"tds-membership",label:"TDS register",before:null,after:"Include in TDS"});
              if(row.addToProcurement||(row.isNew&&row.tracker==="tds"&&!sections.includes("procurement")))changes.push({key:"procurement-membership",label:"Procurement register",before:null,after:"Include in Procurement"});
              return <tbody key={rowKey(row)}>{changes.map((change,index)=><tr key={(change.section??"tds")+":"+change.key}>
                {index===0&&<td rowSpan={changes.length}>{row.sheet} · Row {row.line}<br/>{row.name}<br/><strong>{row.isNew?"New record":"Existing record"}</strong></td>}
                <td>{change.label}{change.manual&&<small> · Manually edited</small>}</td><td>{change.before??"—"}</td><td>{change.after}</td>
                {index===0&&<td rowSpan={changes.length}>
                  <button className="btn" type="button" aria-pressed={chosen} disabled={busy}
                    aria-label={`${chosen?"Skip":row.isNew?"Yes, add":"Yes, update"} Excel row ${row.line}`}
                    onClick={()=>setSelected(previous=>{
                      const next=new Set(previous);
                      if(next.has(rowKey(row)))next.delete(rowKey(row));else next.add(rowKey(row));
                      return next;
                    })}>{chosen?"Selected · Skip":row.isNew?"Yes, add":"Yes, update"}</button>
                </td>}
              </tr>)}</tbody>;
            })}
          </table>
        </div></>}
      </>}
      <div className="tds-import-actions">
        <button className="btn" type="button" disabled={busy} onClick={()=>dialog.current?.close()}>Close</button>
        {!!preview?.rows.length&&<button className="btn primary" type="button" disabled={busy||!selected.size} onClick={()=>void submit(preview)}>Apply {selected.size} selected</button>}
      </div>
    </dialog>
  </>;
}

export function TdsImportHistory({projectId}:{projectId:string}){
  const [entries,setEntries]=useState<TdsImportEntry[]>();
  const [error,setError]=useState("");
  const query="/dash-api/tds-import?project="+encodeURIComponent(projectId);
  useEffect(()=>{
    const controller=new AbortController();
    fetch(query,{cache:"no-store",signal:controller.signal}).then(async response=>{
      const body=await response.json();
      if(!response.ok)throw new Error(body.error);
      setEntries(body);
    }).catch(error=>{if(!controller.signal.aborted)setError(error.message);});
    return ()=>controller.abort();
  },[query]);

  return <section className="surface spaced">
    <div className="section-title"><h2>Workbook import history</h2></div>
    {error?<p className="empty" role="alert">{error}</p>:!entries?<p className="empty">Loading import history…</p>:
      entries.length===0?<p className="empty">No workbooks have been applied yet.</p>:
      <div className="table-scroll"><table aria-label="Workbook import history">
        <thead><tr><th>Workbook</th><th>Applied by</th><th>Applied at (IST)</th><th>Rows updated</th><th>Rows added</th><th>Issues</th></tr></thead>
        <tbody>{entries.map(entry=><tr key={entry.id}>
          <td><a href={query+"&file="+encodeURIComponent(entry.id)} download>{entry.filename}</a></td>
          <td>{entry.email}</td>
          <td>{new Date(entry.importedAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"})}</td>
          <td>{entry.updated}</td><td>{entry.added??0}</td><td>{entry.issues}</td>
        </tr>)}</tbody>
      </table></div>}
  </section>;
}
