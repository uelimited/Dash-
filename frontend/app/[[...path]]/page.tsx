import { notFound, redirect } from "next/navigation";
import {
  Home,
  CompletedProjects,
  Costs,
  Design,
  Documents,
  NextFocus,
  Procurement,
  ProcurementRegister,
  Productivity,
  ProjectDetails,
  Site,
  SiteOrg,
  SiteSetup,
  SiteStock,
  Tds,
  TdsRegister,
  WeeklyTargets,
  Wms,
} from "./screens";

const pages = new Map(Object.entries({
  "": Home,
  "completed-projects": CompletedProjects,
  "costs": Costs,
  "design": Design,
  "documents": Documents,
  "next-focus": NextFocus,
  "procurement": Procurement,
  "procurement/register": ProcurementRegister,
  "productivity": Productivity,
  "project-details": ProjectDetails,
  "site": Site,
  "site-org": SiteOrg,
  "site-setup": SiteSetup,
  "site-stock": SiteStock,
  "tds": Tds,
  "tds/register": TdsRegister,
  "weekly-targets": WeeklyTargets,
  "wms": Wms,
}));

type PageProps = {
  params: Promise<{ path?: string[] }>;
};

export function generateStaticParams() {
  return Array.from(pages.keys(), path => ({ path: path ? path.split("/") : [] }));
}

export default async function Page({ params }: PageProps) {
  const { path = [] } = await params;
  const route = path.join("/");
  const Screen = pages.get(route);
  if (Screen) return <Screen />;

  if (route === "projects" || route === "reports") redirect("/");
  if (path.length === 2 && path[0] === "projects") {
    redirect("/?project=" + encodeURIComponent(path[1]));
  }
  notFound();
}
