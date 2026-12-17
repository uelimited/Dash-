"use client";

import { useState } from "react";

export default function ServicePicker({ value, options, onChange, label }: {
  value: string;
  options: readonly string[];
  onChange: (value: string) => void;
  label: string;
}) {
  const [adding, setAdding] = useState(false);
  return <span>
    {adding ? <input aria-label={`New ${label.toLowerCase()}`} value={value} maxLength={60} autoFocus
      placeholder={`Enter ${label.toLowerCase()} name`} onChange={event=>onChange(event.target.value)}/>
      : <select value={value} onChange={event=>{
        if(event.target.selectedIndex===event.target.options.length-1){
          setAdding(true);
          onChange("");
        }else onChange(event.target.value);
      }}>
        {[...new Set([...options,value])].filter(Boolean).map(option=><option key={option}>{option}</option>)}
        <option value="">Add new {label.toLowerCase()}…</option>
      </select>}
    {adding&&<button type="button" className="tdt-link" onClick={()=>{
      onChange(options[0]??"");
      setAdding(false);
    }}>Choose existing {label.toLowerCase()}</button>}
  </span>;
}
