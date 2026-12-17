import type { ReactNode } from "react";
import type { Row } from "@/lib/project";
import { Empty, SectionTitle } from "@/components/shared/page-ui";

export default function Records({title,headers,rows,cells,add,edit,addLabel}:{
  title:string;headers:string[];rows:Row[];cells:(row:Row)=>ReactNode[];
  add?:()=>void;edit?:(row:Row)=>void;addLabel?:string;
}){
  return <section className="surface">
    <SectionTitle action={add&&<button className="btn" onClick={add}>{addLabel}</button>}>{title}</SectionTitle>
    <div className="table-scroll"><table aria-label={title}>
      <thead><tr>{headers.map(header=><th key={header}>{header}</th>)}{edit&&<th>Actions</th>}</tr></thead>
      <tbody>{rows.map(row=><tr key={row.id}>
        {cells(row).map((cell,index)=><td key={headers[index]}>{cell}</td>)}
        {edit&&<td><button className="text-link" onClick={()=>edit(row)}>Edit</button></td>}
      </tr>)}</tbody>
    </table></div>
    {!rows.length&&<Empty/>}
  </section>;
}
