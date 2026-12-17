"use client";

import {Plus,SlidersHorizontal,X} from "lucide-react";
import {STAGES,TDS} from "@/lib/project";
import {
  columnNeedsValue,columnOperators,WORK_STAGES,
  type ColumnCondition,type ColumnOperator,type TrackerColumn,
} from "@/lib/tracker";

export default function TrackerColumnFilters({columns,trades,conditions,onChange}:{
  columns:TrackerColumn[];trades:string[];conditions:ColumnCondition[];onChange:(conditions:ColumnCondition[])=>void;
}){
  const update=(index:number,condition:ColumnCondition)=>onChange(conditions.map((current,i)=>i===index?condition:current));

  return <div className="tracker-column-filters" role="group" aria-label="Column filters">
    <div className="tracker-column-header">
      <div><SlidersHorizontal size={15}/><strong>Filter columns</strong><small>All conditions must match</small></div>
      <div>
        <button className="btn" type="button" onClick={()=>onChange([...conditions,{column:"name",operator:"contains",value:""}])}><Plus size={14}/>Add condition</button>
        {!!conditions.length&&<button className="btn" type="button" onClick={()=>onChange([])}>Clear conditions</button>}
      </div>
    </div>
    {conditions.map((condition,index)=>{
      const column=columns.find(item=>item.key===condition.column)??columns[0];
      const choices=column.key==="trade"?trades:column.key==="group"?WORK_STAGES.slice(1):
        column.key==="tds"?TDS:column.key==="stage"?STAGES:undefined;
      const numeric=column.kind==="number"||column.kind==="money";
      const inputType=column.kind==="date"?"date":column.kind==="month"?"month":numeric?"number":"text";
      return <div className="tracker-condition" key={index}>
        <span aria-hidden="true">{index===0?"Where":"And"}</span>
        <select aria-label={`Filter column ${index+1}`} value={column.key} onChange={event=>{
          const next=columns.find(item=>item.key===event.target.value)!;
          update(index,{column:next.key,operator:columnOperators(next)[0].key,value:""});
        }}>
          {columns.map(item=><option key={item.key} value={item.key}>{item.group!=="Workbook"&&item.key.startsWith("xlsx:")?item.group+" / "+item.label:item.label}</option>)}
        </select>
        <select aria-label={`Filter operator ${index+1}`} value={condition.operator}
          onChange={event=>update(index,{...condition,operator:event.target.value as ColumnOperator})}>
          {columnOperators(column).map(operator=><option key={operator.key} value={operator.key}>{operator.label}</option>)}
        </select>
        <div>
          {columnNeedsValue(condition.operator)&&(choices?
            <select aria-label={`Filter value ${index+1}`} value={condition.value} onChange={event=>update(index,{...condition,value:event.target.value})}>
              <option value="">Select value</option>{choices.map(value=><option key={value}>{value}</option>)}
            </select>:
            <input aria-label={`Filter value ${index+1}`} type={inputType} step={numeric?"any":undefined} placeholder="Enter value"
              value={condition.value} onChange={event=>update(index,{...condition,value:event.target.value})}/>)}
        </div>
        <button className="icon-button" type="button" aria-label={`Remove condition ${index+1}`} onClick={()=>onChange(conditions.filter((_,i)=>i!==index))}><X size={14}/></button>
      </div>;
    })}
  </div>;
}
