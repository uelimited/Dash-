"use client";

import dynamic from "next/dynamic";

export const Home = dynamic(() => import("@/sidebar/overview/home-page"));
export const Costs = dynamic(() => import("@/sidebar/costs/screen"));
export const Design = dynamic(() => import("@/sidebar/trackers/design/screen"));
export const Documents = dynamic(() => import("@/sidebar/documents/screen"));
export const NextFocus = dynamic(() => import("@/sidebar/next-focus/screen"));
export const Procurement = dynamic(() => import("@/sidebar/trackers/procurement/screen"));
export const ProcurementRegister = dynamic(() => import("@/sidebar/trackers/procurement/register/screen"));
export const Productivity = dynamic(() => import("@/sidebar/productivity/screen"));
export const ProjectDetails = dynamic(() => import("@/sidebar/project-details/screen"));
export const Site = dynamic(() => import("@/sidebar/site/screen"));
export const SiteOrg = dynamic(() => import("@/sidebar/site/org/screen"));
export const SiteSetup = dynamic(() => import("@/sidebar/site/setup/screen"));
export const SiteStock = dynamic(() => import("@/sidebar/site/stock/screen"));
export const Tds = dynamic(() => import("@/sidebar/trackers/tds/screen"));
export const TdsRegister = dynamic(() => import("@/sidebar/trackers/tds/register/screen"));
export const WeeklyTargets = dynamic(() => import("@/sidebar/weekly-targets/screen"));
export const Wms = dynamic(() => import("@/sidebar/trackers/wms/screen"));

export const CompletedProjects = dynamic(() => import("@/sidebar/overview/completed-projects"));
