import type {Dispatch,SetStateAction} from "react";
import type {Project,Row} from "@/lib/project";
import type {TrackerFilters} from "@/lib/tracker";
import type {RegisterSection} from "@/lib/register-schema";
export type View="overview"|"focus"|"site-org"|"site-setup"|"tds"|"procurement"|"costs"|"design"|"monthly"|"site"|"settings"|"sources";
export type PageProps={
  p:Project;
  workspaceVersion:number;
  view:View;
  go:(view:View,trade?:string,status?:string,workStage?:string,budget?:string)=>void;
  openRow:(section:RegisterSection,row?:Row)=>void;
  edit:(kind:string,row:Row)=>void;
  add:(kind:string)=>void;
  registerFilters:TrackerFilters;
  setRegisterFilters:Dispatch<SetStateAction<TrackerFilters>>;
  setDetail:Dispatch<SetStateAction<Row|null>>;
};
export const pagePaths:Record<View,string>={overview:"/",focus:"/next-focus","site-org":"/site-org","site-setup":"/site-setup",tds:"/tds",procurement:"/procurement",costs:"/costs",design:"/design",monthly:"/monthly",site:"/site",settings:"/project-details",sources:"/source-files"};
