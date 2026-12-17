import { approved, inRegister, type Project, type Row } from './project';
import { procurementStageAtLeast, weekStart, weeklyTargetCategory, type MonthlyTask, type SavedTargetCategory, type TargetCategory, type TargetRegisterLink } from './monthly';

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
  return /^register:(submission(?:-r[0-9]+)?|approval|rfq|po|delivery|comparison|drawing|model|wms):[\s\S]{1,191}$/.test(value);
}

export function registerDateTargets(project: Project): MonthlyTask[] {
  const saved = (project.monthly ?? []) as MonthlyTask[];
  const savedIds = new Set(saved.map(task => task.id));
  const savedLinks = new Set(saved.flatMap(task => task.category && task.registerLink
    ? [registerTargetLinkKey(task.category, task.registerLink.rowId, task.registerLink.status)] : []));
  const targets: MonthlyTask[] = [];

  function add(row: Row, key: string, category: TargetCategory, title: string, due: unknown, complete: boolean, link?: TargetRegisterLink) {
    if (!validRegisterDate(due)) return;
    const id = `register:${key}:${row.id}`;
    if (savedIds.has(id) || project.dismissedRegisterTargets?.[id] === due ||
        (link && savedLinks.has(registerTargetLinkKey(category, link.rowId, link.status)))) return;

    const week = weekStart(due);
    const timestamp = due + 'T00:00:00Z';
    targets.push({
      id, automatic: true, name: `${title} · ${row.name || row.title || row.id}`.slice(0, 250),
      category, month: week.slice(0, 7), week, trade: row.trade || row.discipline || project.trades[0] || '',
      manager: (typeof row.owner === 'string' && row.owner.trim().slice(0, 150)) || 'Unassigned',
      location: project.location || '', start: week, originalDue: due, due,
      target: 1, unit: 'task', done: complete ? 1 : 0, status: complete ? 'Completed' : 'Not started',
      createdAt: timestamp, updatedAt: timestamp, events: [],
      ...(link ? { registerLink: link } : {}),
    });
  }

  for (const row of project.items) {
    for (const milestone of milestones) {
      if (!inRegister(row, milestone.section)) continue;
      const link = project.trades.includes(row.trade) ? { rowId: row.id, status: milestone.status } : undefined;
      add(row, milestone.key, milestone.category, milestone.title, dueDate(row, milestone.key), isComplete(row, milestone.key), link);
    }

    if (inRegister(row, 'tds')) {
      const revisions: { revision: number; targetDate?: string; submissionDate?: string; status?: string }[] = row.trackerTds?.revisions ?? [];
      const latest = Math.max(-1, ...revisions.map(revision => revision.revision));
      for (const revision of revisions) {
        if (revision.revision === latest) continue;
        add(row, 'submission-r' + revision.revision, 'TDS', 'Submit TDS R' + revision.revision,
          revision.targetDate, Boolean(revision.submissionDate || revision.status));
      }
    }

    if (inRegister(row, 'procurement')) {
      const procurement = row.trackerProcurement;
      add(row, 'comparison', 'RFQ', 'Complete comparison for', procurement?.comparisonTargetDate,
        Boolean(procurement?.comparisonDate || procurement?.comparisonStatus === 'Approved' ||
          procurementStageAtLeast(row.stage, 'Make final')));
    }
  }

  for (const row of project.design) {
    const drawing = row.trackerDrawing;
    const link = project.trades.includes(row.trade) ? { rowId: row.id, status: 'Under review' } : undefined;
    add(row, 'drawing', 'Design', 'Submit drawing', drawing?.targetSubmission ?? row.due,
      Boolean(row.submitted || ['Under review', 'Revise & resubmit', 'Approved with comments', 'Approved', 'Rejected'].includes(row.status)), link);
    add(row, 'model', 'Design', 'Submit model', drawing?.lodTarget,
      Boolean(drawing?.lodSubmitted || (drawing?.lodStatus && drawing.lodStatus !== 'Pending')));
  }

  for (const row of project.wms ?? []) {
    add(row, 'wms', 'WMS', 'Submit WMS', row.targetDate,
      Boolean(row.submissionDate || (row.status && row.status !== 'Pending')));
  }

  return targets;
}
