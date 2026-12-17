'use client';

import { useId, useState } from "react";
import { tenderMakeOptions } from "@/sidebar/trackers/tds/schema";
import { Popover } from "./sheet-ui";

type FinalMakePickerProps = {
  anchor: DOMRect;
  value: string;
  tenderMakes: string;
  proposedMakes?: readonly string[];
  onApply: (make: string) => void;
  onClose: () => void;
};

export function FinalMakePicker({anchor,value,tenderMakes,proposedMakes,onApply,onClose}:FinalMakePickerProps){
  const radioGroup = useId();
  const tenderGroups = tenderMakeOptions(tenderMakes);
  const groups = proposedMakes?.length ? [{ label: "Proposed in TDS", makes: proposedMakes }, ...tenderGroups] : tenderGroups;
  const known=groups.some(g=>g.makes.includes(value));
  const [picked,setPicked]=useState(known?value:"");
  const [other,setOther]=useState(known?"":value);
  const result=other.trim()||picked;
  return <Popover anchor={anchor} width={330} title="Final make" onClose={onClose}>
    <div className="tdt-makes-list">
      {!groups.length&&<p className="tdt-pop-hint">No makes listed in Tender Makes. Type the make below.</p>}
      {groups.map((g,i)=><div key={i} className="tdt-makes-group">{g.label&&<div className="tdt-makes-label">{g.label}</div>}
        {g.makes.map(m=><label key={m}><input type="radio" name={radioGroup} checked={!other.trim()&&picked===m&&groups.findIndex(group=>group.makes.includes(m))===i} onChange={()=>{setPicked(m);setOther("");}}/>{m}</label>)}
      </div>)}
      <div className="tdt-makes-group"><div className="tdt-makes-label">Other</div>
        <input className="tdt-other prt-other" value={other} onChange={e=>setOther(e.target.value)} aria-label="Other make" placeholder="Type make name" maxLength={200}/></div>
    </div>
    <div className="tdt-pop-foot">
      {value&&<button className="tdt-link" onClick={()=>onApply("")}>Clear</button>}
      <span className="tdt-spacer"/><button className="tdt-secondary small" onClick={onClose}>Cancel</button>
      <button className="tdt-primary small" disabled={!result} onClick={()=>onApply(result)}>Apply</button>
    </div>
  </Popover>;
}
