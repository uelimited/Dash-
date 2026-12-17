"use client";

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, type ComponentType } from 'react';
import type { Workspace } from '@/lib/project';
import type { PageProps } from '@/sidebar/page-navigation';
import Dashboard from '@/sidebar/dashboard-shell';
import Portfolio from '@/sidebar/overview/portfolio';
import DatabaseStart from './database-start';
import WorkspaceLoading from './workspace-loading';
import { useWorkspace } from './workspace-provider';

type Props = {
  view?: PageProps['view'];
  ProjectPage?: ComponentType<PageProps>;
  completedProjects?: boolean;
  PortfolioPage?: ComponentType<{ workspace: Workspace }>;
};

function WorkspaceView({ view = 'overview', ProjectPage, PortfolioPage, completedProjects }: Props) {
  const query = useSearchParams();
  const selected = ProjectPage ? query.get('project') : null;
  const { data, version, loadFailed } = useWorkspace();

  if (!data) {
    if (!loadFailed) return <WorkspaceLoading />;
    return <main className="portfolio-loading">
      <div role="alert"><h1>Projects couldn’t load</h1><p>Please try again in a moment.</p></div>
      <a className="btn" href="">Try again</a>
    </main>;
  }
  if (!data.initialized) return <DatabaseStart />;
  const { workspace } = data;
  if (selected && !workspace.projects.some(project => project.id === selected)) {
    return <div className="portfolio-loading">
      <h1>Project not found</h1><p>This project may have been deleted.</p>
      <Link className="btn primary" href="/">All projects</Link>
    </div>;
  }
  return <>
    {loadFailed && <div className="database-offline" role="status">Updates are temporarily unavailable. Showing the last loaded records.</div>}
    {selected && ProjectPage
      ? <Dashboard key={`${view}:${query}`} ProjectPage={ProjectPage} view={view} projectId={selected} workspace={workspace} version={version} />
      : <Portfolio workspace={workspace} version={data.version} view={completedProjects ? 'completed' : PortfolioPage ? 'productivity' : 'overview'} PortfolioPage={PortfolioPage} />}
  </>;
}

export default function ProjectControl(props: Props) {
  return <Suspense fallback={<WorkspaceLoading />}><WorkspaceView {...props} /></Suspense>;
}
