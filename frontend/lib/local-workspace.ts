import type {Workspace} from './project';

// Retained only to recover the pre-MySQL browser records. New saves use the API.
export const storageKey='unique-engineers-project-control-v1';
export const workspaceEvent='project-workspace-updated';
export type SavedWorkspace={workspace:Workspace;version:number;initialized:boolean;storage:'sqlite'|'supabase'};

export async function workspaceRequest(options:RequestInit={}, knownVersion?:number){
  const method=options.method||'GET';
  const headers=new Headers(options.headers);
  if(method!=='GET'){headers.set('Content-Type','application/json');headers.set('X-Dash-Request','1');}
  const query=knownVersion===-1?'?initial=1':knownVersion!==undefined?`?version=${knownVersion}`:'';
  const response=await fetch('/dash-api/workspace'+query,{...options,method,headers,cache:'no-store',credentials:'same-origin'});
  if(response.ok&&method!=='GET'){
    const saved=await response.clone().json() as SavedWorkspace;
    window.dispatchEvent(new CustomEvent(workspaceEvent,{detail:saved}));
  }
  return response;
}

export async function deleteWorkspaceProject(projectId: string, version: number) {
  const response = await workspaceRequest({
    method: 'DELETE',
    body: JSON.stringify({ kind: 'project', projectId, version }),
  });
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw new Error(result?.error || 'Project could not be deleted.');
  }
}
