import { approved, inRegister, type Project, type Row } from './project';
import { procurementStageAtLeast, weekStart, weeklyTargetCategory, type MonthlyTask, type SavedTargetCategory } from './monthly';

const milestones = [
  { key: 'submission', category: 'TDS', section: 'tds', title: 'Submit TDS', status: 'Under review' },
  { key: 'approval', category: 'TDS', section: 'tds', title: 'Get TDS approval', status: 'Approved' },
  { key: 'rfq', category: 'RFQ', section: 'procurement', title: 'Send RFQ for', status: 'RFQ sent' },
  { key: 'po', category: 'PO', section: 'procurement', title: 'Issue PO for', status: 'PO sent' },
  { key: 'delivery', category: 'Delivery', section: 'procurement', title: 'Deliver', status: 'Delivered' },
] as const;

type Milestone = typeof milestones[number];

export function validRegisterDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = new Date(value + 'T00:00:00Z');
  return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === value;
}

function dueDate(row: Row, key: Milestone['key']) {
  const value = key === 'submission' ? row.submissionDue : key === 'approval' ? row.due
    : key === 'rfq' ? row.rfqTarget : key === 'po' ? row.poTarget
    : validRegisterDate(row.required) ? row.required : row.delivery;
  return validRegisterDate(value) ? value : undefined;
}

function isComplete(row: Row, key: Milestone['key']) {
  if (key === 'rfq' || key === 'po') return procurementStageAtLeast(row.stage, key === 'rfq' ? 'RFQ sent' : 'PO sent');
  if (key === 'delivery') return row.stage === 'Delivered';
  if (key === 'approval') return approved(row);
  return validRegisterDate(row.submitted) || ['Under review', 'Revise & resubmit', 'Rejected'].includes(row.tds) || approved(row);
}

export function registerTargetLinkKey(category: SavedTargetCategory, rowId: string, status: string) {
  const tab = weeklyTargetCategory(category);
  const outcome = tab === 'TDS' && status === 'Approved with comments' ? 'Approved' : status;
  return JSON.stringify([tab, rowId, outcome]);
}

export function registerTargetId(value: string) {
  return /^register:(submission|approval|rfq|po|delivery):[\s\S]{1,191}$/.test(value);
}

export function registerDateTargets(project: Project): MonthlyTask[] {
  const saved = (project.monthly ?? []) as MonthlyTask[];
  const savedIds = new Set(saved.map(task => task.id));
  const savedLinks = new Set(saved.flatMap(task => task.category && task.registerLink
    ? [registerTargetLinkKey(task.category, task.registerLink.rowId, task.registerLink.status)] : []));
  const targets: MonthlyTask[] = [];

  for (const row of project.items) {
    for (const milestone of milestones) {
      const due = dueDate(row, milestone.key);
      if (!due || !inRegister(row, milestone.section) || !project.trades.includes(row.trade)) continue;
      const id = `register:${milestone.key}:${row.id}`;
      if (savedIds.has(id) || project.dismissedRegisterTargets?.[id] === due || savedLinks.has(registerTargetLinkKey(milestone.category, row.id, milestone.status))) continue;

      const week = weekStart(due);
      const complete = isComplete(row, milestone.key);
      const timestamp = due + 'T00:00:00Z';
      targets.push({
        id, automatic: true, name: `${milestone.title} · ${row.name || row.id}`.slice(0, 250),
        category: milestone.category, month: week.slice(0, 7), week, trade: row.trade,
        manager: (typeof row.owner === 'string' && row.owner.trim().slice(0, 150)) || 'Unassigned',
        location: project.location || '', start: week, originalDue: due, due,
        target: 1, unit: 'task', done: complete ? 1 : 0, status: complete ? 'Completed' : 'Not started',
        createdAt: timestamp, updatedAt: timestamp, events: [],
        registerLink: { rowId: row.id, status: milestone.status },
      });
    }
  }

  return targets;
}
