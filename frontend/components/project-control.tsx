"use client";
import {workspaceRequest,workspaceEvent,SavedWorkspace} from '@/lib/local-workspace';
import React,{useEffect,useRef,useState} from 'react';
import {Workspace} from '@/lib/project';
import Dashboard from './dashboard-shell';
import Portfolio from './portfolio';
import DatabaseStart from './database-start';
import WorkspaceLoading from './workspace-loading';
import type { PageProps } from "@/lib/page-navigation";

export default function ProjectControl({view='overview',ProjectPage,PortfolioPage}:{view?:PageProps['view'];ProjectPage?:React.ComponentType<PageProps>;PortfolioPage?:React.ComponentType<{workspace:Workspace}>}){
  const [workspace,setWorkspace]=useState<Workspace>({projects:[]});
  const [selected,setSelected]=useState<string|null>(null),[ready,setReady]=useState(false),[loadFailed,setLoadFailed]=useState(false),[needsImport,setNeedsImport]=useState(false);
  const version=useRef(-1);
  useEffect(()=>{
    let active=true,pending=false;
    setSelected(ProjectPage?new URLSearchParams(window.location.search).get('project'):null);
    function receive(data:SavedWorkspace){
      if(!active||data.version<version.current)return;
      if(data.version!==version.current){version.current=data.version;setWorkspace(data.workspace);}
      setNeedsImport(!data.initialized);setReady(true);setLoadFailed(false);
    }
    async function refresh(){
      if(pending||document.hidden)return;
      pending=true;
      try {
        const response=await workspaceRequest();
        if(!response.ok){
          if(active)setLoadFailed(true);
          return;
        }
        receive(await response.json());
      } catch {
        if(active)setLoadFailed(true);
      }
      finally{pending=false;}
    }
    const changed=(event:Event)=>receive((event as CustomEvent<SavedWorkspace>).detail);
    const focused=()=>void refresh();
    window.addEventListener(workspaceEvent,changed);window.addEventListener('focus',focused);document.addEventListener('visibilitychange',focused);
    void refresh();const interval=window.setInterval(refresh,5000);
    return()=>{active=false;clearInterval(interval);window.removeEventListener(workspaceEvent,changed);window.removeEventListener('focus',focused);document.removeEventListener('visibilitychange',focused);};
  },[ProjectPage]);
  if(!ready){
    if(!loadFailed)return selected&&view==='overview'?<WorkspaceLoading/>:null;
    return <main className="portfolio-loading">
      <div role="alert"><h1>Projects couldn’t load</h1><p>Please try again in a moment.</p></div>
      <a className="btn" href="">Try again</a>
    </main>;
  }
  if(needsImport)return <DatabaseStart/>;
  if(selected&&!workspace.projects.some(p=>p.id===selected))return <div className="portfolio-loading"><h1>Project not found</h1><p>This project may have been deleted.</p><a className="btn primary" href="/">All projects</a></div>;
  return <>{loadFailed&&<div className="database-offline" role="status">Updates are temporarily unavailable. Showing the last loaded records.</div>}{selected&&ProjectPage?<Dashboard ProjectPage={ProjectPage} view={view} key={selected} projectId={selected} workspace={workspace} setWorkspace={setWorkspace} version={version}/>:<Portfolio workspace={workspace} version={version.current} view={PortfolioPage?"productivity":"overview"} PortfolioPage={PortfolioPage}/>}</>;
}
