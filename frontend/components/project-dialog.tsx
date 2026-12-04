"use client";
import {useEffect,useRef,useState} from 'react';
import {Upload} from 'lucide-react';
import {workspaceRequest,type SavedWorkspace} from '@/lib/local-workspace';
import {DocumentPicker,uploadPicked,type PickedDocument} from './document-upload';

export default function ProjectDialog({onClose}:{onClose:()=>void}){
  const [name,setName]=useState(''),[code,setCode]=useState(''),[location,setLocation]=useState(''),[contract,setContract]=useState(''),[gst,setGst]=useState(''),[margin,setMargin]=useState('15');
  const [saving,setSaving]=useState(false),[error,setError]=useState('');
  // Optional client documents, uploaded into the new project once it exists.
  const [documents,setDocuments]=useState<PickedDocument[]>([]),[showDocuments,setShowDocuments]=useState(false),[createdId,setCreatedId]=useState('');
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{dialog.current?.showModal();},[]);
  async function save(){
    setSaving(true);setError('');
    try{
      // After a failed upload the project already exists: a retry only uploads what is left.
      let id=createdId;
      if(!id){
        const current=await workspaceRequest();
        const before=new Set((await current.json() as SavedWorkspace).workspace.projects.map(p=>p.id));
        const response=await workspaceRequest({method:'POST',body:JSON.stringify({name,code,location,contract:contract===''?0:Number(contract),gst:gst===''?0:Number(gst),margin:margin===''?0:Number(margin)})});
        const data=await response.json();
        if(!response.ok)throw new Error(data.error);
        id=(data as SavedWorkspace).workspace.projects.find(p=>!before.has(p.id))?.id||'';
        if(!id&&documents.length)throw new Error('Project added. Upload its documents from Project documents inside the project.');
        setCreatedId(id);
      }
      if(documents.some(d=>d.state!=='done')){
        const failed=await uploadPicked(id,documents,setDocuments);
        if(failed)throw new Error(`Project added, but ${failed} ${failed===1?'document was':'documents were'} not uploaded. Remove ${failed===1?'it':'them'} or try again.`);
      }
      onClose();
    }catch(e){setError(e instanceof Error?e.message:'Project could not be added.');}finally{setSaving(false);}
  }
  const locked=saving||!!createdId;
  return <dialog ref={dialog} className={`project-dialog ${showDocuments?'with-documents':''}`} onCancel={e=>{e.preventDefault();if(!saving)onClose();}} aria-labelledby="project-dialog-title">
    <form onSubmit={e=>{e.preventDefault();void save();}}><h2 id="project-dialog-title">Add project</h2>
      <label>Project name<input required maxLength={250} autoFocus value={name} onChange={e=>setName(e.target.value)} disabled={locked}/></label>
      <label>Project code<input required maxLength={100} value={code} onChange={e=>setCode(e.target.value)} disabled={locked}/></label>
      <label>Location<input value={location} onChange={e=>setLocation(e.target.value)} disabled={locked}/></label>
      <label>Contract value (₹)<input type="number" min={0} step={1} inputMode="numeric" placeholder="Excluding GST, e.g. 200000000" value={contract} onChange={e=>setContract(e.target.value)} disabled={locked}/></label>
      <div className="project-dialog-row">
        <label>GST (%)<input type="number" min={0} max={100} step={0.01} inputMode="decimal" placeholder="0" value={gst} onChange={e=>setGst(e.target.value)} disabled={locked}/></label>
        <label>Margin kept (%)<input type="number" min={0} max={100} step={0.01} inputMode="decimal" value={margin} onChange={e=>setMargin(e.target.value)} disabled={locked}/></label>
      </div>
      <p className="project-dialog-hint">Project cost = contract value + GST. Purchase budget = project cost less the margin kept.</p>
      <div className="project-dialog-docs">
        {showDocuments?<><div className="project-dialog-docs-head"><b>Project documents</b><small>Client inputs: LOI, contract, specifications, BOQ and drawings. Optional.</small></div><DocumentPicker items={documents} setItems={setDocuments} disabled={saving}/></>
          :<button type="button" className="btn project-dialog-docs-add" onClick={()=>setShowDocuments(true)} disabled={saving}><Upload size={14}/>Upload project documents</button>}
      </div>
      {error&&<p role="alert" className="form-error">{error}</p>}
      <div className="project-dialog-actions"><button type="button" className="btn" disabled={saving} onClick={onClose}>{createdId?'Close':'Cancel'}</button><button className="btn primary" disabled={saving}>{saving?(documents.length?'Saving & uploading…':'Adding…'):createdId?'Retry upload':'Add project'}</button></div>
    </form>
  </dialog>;
}
