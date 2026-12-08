export const tdsProgressColors = ["#3979ed", "#e5ab50", "#e4e8ef"] as const;

export function tdsSegments({total,approved,submitted}:{total:number;approved:number;submitted:number}) {
  return [
    {label:"Approved",count:approved,color:tdsProgressColors[0]},
    {label:"Submitted, not approved",count:submitted-approved,color:tdsProgressColors[1]},
    {label:"Not submitted",count:total-submitted,color:tdsProgressColors[2]},
  ];
}

export default function TdsProgress({total,approved,submitted,showBar=true}:{
  total:number;approved:number;submitted:number;showBar?:boolean;
}){
  const segments=tdsSegments({total,approved,submitted});
  return <div className="tds-progress">
    <div className="tds-progress-counts">
      <span><strong>{approved}</strong> approved</span>
      <span><strong>{submitted-approved}</strong> submitted <small>not approved</small></span>
    </div>
    <div className="tds-progress-total">{submitted} of {total} submitted in total</div>
    {showBar&&<div className="tds-progress-track" role="img"
      aria-label={segments.map(segment=>segment.label+": "+segment.count).join(", ")}>
      {segments.map(segment=><i key={segment.label} style={{width:(total?segment.count/total*100:0)+"%",background:segment.color}}/>)}
    </div>}
  </div>;
}
