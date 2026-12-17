"use client";

import type { ReactNode } from 'react';
import type { PageProps } from '@/sidebar/page-navigation';

export default function SiteTabs({ view, go, children }: Pick<PageProps, 'view' | 'go'> & { children: ReactNode }) {
  const tabs = [
    { label: 'Site progress', view: 'site' },
    { label: 'Site setup', view: 'site-setup' },
    { label: 'Site org', view: 'site-org' },
    { label: 'Site stock', view: 'site-stock' },
  ] as const;
  return <div className="project-section-stack">
    <nav className="project-section-tabs" aria-label="Site views">
      {tabs.map(tab => <button key={tab.view} type="button" className={view === tab.view ? 'selected' : ''}
        aria-current={view === tab.view ? 'page' : undefined} onClick={() => go(tab.view)}>{tab.label}</button>)}
    </nav>
    {children}
  </div>;
}
