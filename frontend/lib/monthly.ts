export const targetCategories = [
  'TDS/WMS', 'Design', 'Planning', 'RFQ', 'PO', 'Delivery', 'Store & Logistics',
  'QA/QC', 'EHS', 'HR & Employee', 'Site Execution', 'Billings & Payments',
] as const;
export type TargetCategory = typeof targetCategories[number];

export function isTargetCategory(value: unknown): value is TargetCategory {
  return targetCategories.some(category => category === value);
}

export type Proof={name:string;url:string};
export type WorkEvent={id:string;date:string;actor:string;kind:string;note:string;proof:Proof[]};
export type MonthlyTask={id:string;name:string;month:string;week?:string;category?:TargetCategory;manager:string;location:string;trade:string;target:number;unit:string;done:number;start:string;originalDue:string;due:string;status:string;events:WorkEvent[];delay?:{due:string;reason:string;help:string;proposed:string;decision:string};createdAt:string;updatedAt:string};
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
  const completion = [...task.events].reverse().find(event => event.kind === 'Completion approved');
  if (!completion) return false;
  const completedDate = new Date(completion.date).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  return completedDate >= week;
}
