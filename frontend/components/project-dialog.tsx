"use client";
import {useEffect,useRef,useState} from 'react';
import {workspaceRequest} from '@/lib/local-workspace';

export default function ProjectDialog({onClose}:{onClose:()=>void}){
  const [name,setName]=useState(''),[code,setCode]=useState(''),[location,setLocation]=useState(''),[contract,setContract]=useState(''),[gst,setGst]=useState(''),[margin,setMargin]=useState('15');
  const [saving,setSaving]=useState(false),[error,setError]=useState('');
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{dialog.current?.showModal();},[]);
  async function save(){
    setSaving(true);setError('');
    try{
      const response=await workspaceRequest({method:'POST',body:JSON.stringify({name,code,location,contract:contract===''?0:Number(contract),gst:gst===''?0:Number(gst),margin:margin===''?0:Number(margin)})});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error);
      onClose();
    }catch(e){setError(e instanceof Error?e.message:'Project could not be added.');}finally{setSaving(false);}
  }
  return <dialog ref={dialog} className="project-dialog" onCancel={e=>{e.preventDefault();if(!saving)onClose();}} aria-labelledby="project-dialog-title">
    <form onSubmit={e=>{e.preventDefault();void save();}}><h2 id="project-dialog-title">Add project</h2>
      <label>Project name<input required maxLength={250} autoFocus value={name} onChange={e=>setName(e.target.value)} disabled={saving}/></label>
      <label>Project code<input required maxLength={100} value={code} onChange={e=>setCode(e.target.value)} disabled={saving}/></label>
      <label>Location<input value={location} onChange={e=>setLocation(e.target.value)} disabled={saving}/></label>
      <label>Contract value (₹)<input type="number" min={0} step={1} inputMode="numeric" placeholder="Excluding GST, e.g. 200000000" value={contract} onChange={e=>setContract(e.target.value)} disabled={saving}/></label>
      <div className="project-dialog-row">
        <label>GST (%)<input type="number" min={0} max={100} step={0.01} inputMode="decimal" placeholder="0" value={gst} onChange={e=>setGst(e.target.value)} disabled={saving}/></label>
        <label>Margin kept (%)<input type="number" min={0} max={100} step={0.01} inputMode="decimal" value={margin} onChange={e=>setMargin(e.target.value)} disabled={saving}/></label>
      </div>
      <p className="project-dialog-hint">Project cost = contract value + GST. Purchase budget = project cost less the margin kept.</p>
      {error&&<p role="alert" className="form-error">{error}</p>}
      <div className="project-dialog-actions"><button type="button" className="btn" disabled={saving} onClick={onClose}>Cancel</button><button className="btn primary" disabled={saving}>{saving?'Adding…':'Add project'}</button></div>
    </form>
  </dialog>;
}
