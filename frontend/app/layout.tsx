import type { Metadata } from 'next';
import { WorkspaceProvider } from '@/components/workspace-provider';
import '../styles/globals.css';
import '../styles/charts.css';
import '../sidebar/documents/documents.css';
import '../sidebar/trackers/shared/tracker.css';
import '../sidebar/costs/costs.css';
import '../sidebar/overview/portfolio.css';
import '../styles/management.css';
import '../sidebar/site/stock/site-stock.css';
import '../sidebar/weekly-targets/weekly-targets.css';
import '../sidebar/productivity/productivity.css';
import '../sidebar/overview/template-overview.css';
import '../styles/project-sections.css';
import '../sidebar/next-focus/next-focus.css';
import '../sidebar/overview/overview-reference.css';
import '../sidebar/trackers/design/drawing-files.css';
export const metadata: Metadata = { title: 'Project Control', description: 'Unique Engineers project portfolio, TDS and procurement.' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><WorkspaceProvider>{children}</WorkspaceProvider></body></html>;
}
