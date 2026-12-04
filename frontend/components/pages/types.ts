import type {Dispatch,SetStateAction} from "react";
import type {Project,Row} from "@/lib/project";
import type {TrackerFilters} from "@/lib/tracker";
import type {RegisterSection} from "@/lib/register-schema";
export type View="overview"|"tds"|"procurement"|"costs"|"design"|"monthly"|"site"|"settings"|"sources"|"trackers"|"trackersTds"|"trackersProcurement"|"trackersDrawing"|"trackersWms"|"documents";
export type PageProps={
  p:Project;
  go:(view:View,trade?:string,status?:string,workStage?:string,budget?:string)=>void;
  openRow:(section:RegisterSection,row?:Row)=>void;
  edit:(kind:string,row:Row)=>void;
  add:(kind:string)=>void;
  /** Saves the whole project (dashboard pages that change a project field directly). */
  save?:(next:Project,description:string)=>Promise<boolean>;
  registerFilters:TrackerFilters;
  setRegisterFilters:Dispatch<SetStateAction<TrackerFilters>>;
  setDetail:Dispatch<SetStateAction<Row|null>>;
};
export const pagePaths:Record<View,string>={overview:"/",tds:"/tds",procurement:"/procurement",costs:"/costs",design:"/design",monthly:"/monthly",site:"/site",settings:"/project-details",sources:"/source-files",trackers:"/trackers",trackersTds:"/trackers/tds",trackersProcurement:"/trackers/procurement",trackersDrawing:"/trackers/drawing",trackersWms:"/trackers/wms",documents:"/documents"};
