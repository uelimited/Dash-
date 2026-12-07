import {pct} from "@/lib/project";

export default function TdsProgressSummary({approved,submitted,total, stacked=false}:{
  approved:number;submitted:number;total:number;stacked?:boolean;
}){
  return <div className={`ref-tds-progress ${stacked?"ref-tds-stacked":""}`}>
    <div className="ref-tds-figures">
      <span><b>{approved}</b> approved</span>
      <span><b>{submitted-approved}</b> submitted <small>not approved</small></span>
    </div>
    <p>{total?`${submitted} of ${total} submitted in total`:"Awaiting TDS records"}</p>
    <div className="ref-progress-track" aria-hidden="true">
      <i style={{width:`${pct(approved,total)}%`}}/>
      <i style={{width:`${Math.max(0,pct(submitted,total)-pct(approved,total))}%`}}/>
    </div>
  </div>;
}
