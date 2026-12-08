import type { Metadata } from 'next';
import { WorkspaceProvider } from '@/components/workspace-provider';
import '../styles/globals.css';
import '../styles/charts.css';
import '../styles/documents.css';
import '../styles/tracker.css';
import '../styles/costs.css';
import '../styles/portfolio.css';
import '../styles/management.css';
import '../styles/site-stock.css';
import '../monthly.css';
import '../styles/productivity.css';
import '../styles/template-overview.css';
import '../styles/project-sections.css';
import '../styles/overview-reference.css';
export const metadata: Metadata = { title: 'Project Control', description: 'Unique Engineers project portfolio, TDS and procurement.' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><WorkspaceProvider>{children}</WorkspaceProvider></body></html>;
}
