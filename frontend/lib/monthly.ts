import { inRegister, STAGES, TDS, type Project } from './project';
import type { RegisterSection } from './register-schema';

export const targetCategories = [
  'TDS', 'WMS', 'Design', 'Planning', 'RFQ', 'PO', 'Delivery', 'Store & Logistics',
  'QA/QC', 'EHS', 'HR & Employee', 'Site Execution', 'Billings & Payments',
] as const;
export type TargetCategory = typeof targetCategories[number];
export type SavedTargetCategory = TargetCategory | 'TDS/WMS';

export function weeklyTargetCategory(category: SavedTargetCategory | undefined): TargetCategory {
  return category === 'TDS/WMS' ? 'TDS' : category ?? 'Planning';
}

export function isTargetCategory(value: unknown): value is TargetCategory {
  return targetCategories.some(category => category === value);
}

type TargetRegisterRule = {
  section: RegisterSection;
  field: 'tds' | 'stage' | 'status';
  label: string;
  statuses: readonly string[];
  defaultStatus?: string;
};

export type TargetRegisterLink = { rowId: string; status: string };

const targetRegisterRules: Partial<Record<TargetCategory, TargetRegisterRule>> = {
  TDS: { section: 'tds', field: 'tds', label: 'TDS', statuses: TDS.filter(status => status !== 'Not recorded') },
  Design: { section: 'design', field: 'status', label: 'Design', statuses: [
    'Not started', 'In progress', 'Under review', 'Revise & resubmit', 'Approved with comments', 'Approved', 'Superseded', 'Rejected',
  ] },
  RFQ: { section: 'procurement', field: 'stage', label: 'Procurement', statuses: ['RFQ sent'], defaultStatus: 'RFQ sent' },
  PO: { section: 'procurement', field: 'stage', label: 'Procurement', statuses: ['PO sent'], defaultStatus: 'PO sent' },
  Delivery: { section: 'procurement', field: 'stage', label: 'Procurement', statuses: ['Delivered'], defaultStatus: 'Delivered' },
};

export function targetRegisterRule(category: SavedTargetCategory | undefined) {
  return targetRegisterRules[weeklyTargetCategory(category)];
}

export function targetRegisterRows(project: Project, section: RegisterSection, trade: string) {
  const rows = section === 'design' ? project.design : project.items.filter(row => inRegister(row, section));
  return rows.filter(row => row.trade === trade);
}

export function weeklyTrackerRows(project: Project, category: TargetCategory) {
  const rule = targetRegisterRule(category);
  if (!rule) return [];
  const { section } = rule;
  const rows = section === 'design' ? project.design : project.items.filter(row => inRegister(row, section));
  if (category === 'RFQ') return rows.filter(row => !row.stage || ['Not started', 'Not recorded', 'RFQ sent', 'In negotiation'].includes(row.stage));
  if (category === 'PO') return rows.filter(row => ['Make final', 'LOI sent', 'PO sent'].includes(row.stage));
  return rows;
}

export function procurementStageAtLeast(current: string, requested: string) {
  return current !== 'Not recorded' && STAGES.indexOf(current) >= STAGES.indexOf(requested);
}

export type Proof={name:string;url:string};
export type WorkEvent={id:string;date:string;actor:string;kind:string;note:string;proof:Proof[]};
export type MonthlyTask={id:string;name:string;month:string;week?:string;category?:SavedTargetCategory;automatic?:true;registerLink?:TargetRegisterLink;manager:string;assigneeEmail?:string;location:string;trade:string;target:number;unit:string;done:number;start:string;originalDue:string;due:string;status:string;events:WorkEvent[];delay?:{due:string;reason:string;help:string;proposed:string;decision:string};createdAt:string;updatedAt:string};
export const indiaToday=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'});
export const overdue=(t:MonthlyTask,today=indiaToday())=>t.status!=='Completed'&&t.due<today;
export const delayRequired=(t:MonthlyTask,today=indiaToday())=>overdue(t,today)&&(!t.delay||t.delay.due!==t.due||t.delay.decision==='Rejected');
export function shiftDay(day: string, amount: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

export function weekStart(day: string) {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return shiftDay(day, -((weekday + 6) % 7));
}

export function targetWeek(task: MonthlyTask) {
  return task.week ?? weekStart(task.start.startsWith(task.month) ? task.start : `${task.month}-01`);
}

export function weekLabel(week: string) {
  const format = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  return format.formatRange(new Date(`${week}T00:00:00Z`), new Date(`${shiftDay(week, 6)}T00:00:00Z`));
}

export function visibleInWeek(task: MonthlyTask, week: string) {
  const assigned = targetWeek(task);
  if (assigned >= week) return assigned === week;
  if (task.status !== 'Completed') return true;
  const completion = [...task.events].reverse().find(event => ['Completion approved', 'Completed by checkbox'].includes(event.kind));
  if (!completion) return false;
  const completedDate = new Date(completion.date).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  return completedDate >= week && completedDate <= shiftDay(week, 6);
}
