import type {Dispatch,SetStateAction} from "react";
import type {Project,Row} from "@/lib/project";
import type {TrackerFilters} from "@/lib/tracker";
import type {RegisterSection} from "@/lib/register-schema";
export type View="overview"|"focus"|"site-org"|"site-setup"|"site-stock"|"tds"|"procurement"|"costs"|"design"|"monthly"|"site"|"settings"|"trackersTds"|"trackersProcurement"|"trackersWms"|"documents";
export type PageProps={
  p:Project;
  workspaceVersion:number;
  view:View;
  go:(view:View,trade?:string,status?:string,workStage?:string,budget?:string)=>void;
  openRow:(section:RegisterSection,row?:Row)=>void;
  edit:(kind:string,row:Row)=>void;
  add:(kind:string,initial?:Partial<Row>)=>void;
  saveProject:(project:Project,description:string)=>Promise<boolean>;
  registerFilters:TrackerFilters;
  setRegisterFilters:Dispatch<SetStateAction<TrackerFilters>>;
  setDetail:Dispatch<SetStateAction<Row|null>>;
};
export const pagePaths:Record<View,string>={overview:"/",focus:"/next-focus","site-org":"/site-org","site-setup":"/site-setup","site-stock":"/site-stock",tds:"/tds/register",procurement:"/procurement/register",costs:"/costs",design:"/design",monthly:"/weekly-targets",site:"/site",settings:"/project-details",trackersTds:"/tds",trackersProcurement:"/procurement",trackersWms:"/wms",documents:"/documents"};
