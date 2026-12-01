import {Building2} from 'lucide-react';

export default function WorkspaceLoading(){
  return <main className="workspace-loading">
    <div className="workspace-loading-card" role="status">
      <div className="workspace-loading-icon" aria-hidden="true"><Building2 size={27} strokeWidth={1.65}/></div>
      <strong>Opening project…</strong>
      <div className="workspace-loading-track" aria-hidden="true"/>
    </div>
  </main>;
}
