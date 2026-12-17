"use client";

import ProjectControl from "@/components/project-control";
import SiteTabs from "@/sidebar/site/site-tabs";
import Records from "@/sidebar/site/site-records";
import type { PageProps } from "@/sidebar/page-navigation";
import { dateLabel } from "@/lib/project";
import { Status, SectionTitle } from "@/components/shared/page-ui";
function SiteProgress(props: PageProps) {
  const { p, edit, add } = props;
  return <SiteTabs {...props}>
      <Records title="Fronts" headers={["Front","Trade","Availability","Actual","Planned","Target finish"]}
        rows={p.fronts} cells={row=>[row.name,row.trade,<Status value={row.availability}/>,row.progress==null?"—":row.progress+"%",row.planned==null?"—":row.planned+"%",dateLabel(row.finish)]}
        addLabel="Add front" add={()=>add("fronts")} edit={row=>edit("fronts",row)}/>
      <Records title="Key dates" headers={["Milestone","Front","Target date","Status"]}
        rows={p.milestones} cells={row=>[row.name,row.front||"—",dateLabel(row.due),<Status value={row.status}/>]}
        addLabel="Add milestone" add={()=>add("milestones")} edit={row=>edit("milestones",row)}/>
  </SiteTabs>;
}

export default function Page() {
  return <ProjectControl view="site" ProjectPage={SiteProgress}/>;
}
