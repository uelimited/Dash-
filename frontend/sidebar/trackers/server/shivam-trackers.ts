import { createHash, randomUUID } from 'node:crypto';
import type { Project, Row, Workspace } from '@/lib/project';
import { inRegister } from '@/lib/project';
import { emptyRegisterRow, RowEditError } from '@/lib/row-edits';
import { emptyItem as emptyTds, latestRevision, latestStatus, newRevision, TdsValidationError, validateItemInput as validateTds, type TdsItem } from '@/sidebar/trackers/tds/schema';
import { emptyItem as emptyProcurement, expectedDelivery, newLot, ProcValidationError, stageOf, totalDelivered, validateItemInput as validateProcurement, type ProcItem } from '@/sidebar/trackers/procurement/schema';
import { DRAWING_FIELDS, emptyDrawing, latestRev, latestStatus as drawingStatus } from '@/sidebar/trackers/design/schema';
import { FlatValidationError, validateFlat, type FlatValues } from '@/sidebar/trackers/shared/flat';
import { WMS_FIELDS, WMS_DISCIPLINES, emptyWms } from '@/sidebar/trackers/wms/schema';

const kinds = ['tds', 'procurement', 'drawing', 'wms'] as const;
type Kind = typeof kinds[number];
const validKind = (value: unknown): value is Kind => kinds.some(kind => kind === value);
const services: Record<string, string> = { HVAC: 'HVAC', Electrical: 'ELE', Plumbing: 'PHE', Firefighting: 'FPS', BMS: 'FAVA', ELV: 'FAVA' };
const serviceForTrade = (trade: string) => Object.hasOwn(services, trade) ? services[trade] : undefined;
const trades: Record<string, string> = { HVAC: 'HVAC', ELE: 'Electrical', PHE: 'Plumbing', FPS: 'Firefighting', FAVA: 'BMS', ELV: 'ELV' };
const tdsStatuses: Record<string, string> = {
  'Under review': 'Under Review', Approved: 'Approved', 'Approved with comments': 'Approved with Comments',
  Rejected: 'Rejected', 'Revise & resubmit': 'Rejected',
};
const canonicalTds: Record<string, string> = {
  'Under Review': 'Under review', Approved: 'Approved', 'Approved with Comments': 'Approved with comments',
  Rejected: 'Rejected', 'Review & Resubmit': 'Revise & resubmit',
};
const canonicalStages: Record<string, string> = {
  'Not Started': 'Not started', 'RFQ Floated': 'RFQ sent', 'Comparison Done': 'In negotiation',
  'PO / LOI Issued': 'PO sent', 'Indent Received': 'PO sent', 'Under Manufacturing': 'PO sent',
  'Part Delivered': 'PO sent', 'Fully Delivered': 'Delivered',
};
const day = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) ? v : null;
const number = (v: unknown) => v !== '' && v !== null && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : null;
/** Revision saved on the drawing (R0-R3) when no revision is recorded in the tracker fields yet. */
const savedRevision = (row: Row) => { const n = /^R([0-3])$/.exec(String(row.revision ?? ''))?.[1]; return n ? Number(n) : 0; };
const documentNo = (row: Row) => String(row.trackerDocumentNo || row.tdsNo || row.id).slice(0, 100);

function identity(project: Project, row: Row, position: number, values: object) {
  const version = createHash('sha256').update(JSON.stringify(values)).digest().readUInt32BE(0);
  return { ...values, id: row.id, projectId: project.id, position, version };
}

function asTds(project: Project, row: Row, position: number): TdsItem {
  const extra = row.trackerTds ?? {};
  const revisions: TdsItem['revisions'] = extra.revisions?.length
    ? extra.revisions.map((rev: TdsItem['revisions'][number]) => ({ ...rev })) : [newRevision(0)];
  const latest = revisions[revisions.length - 1];
  latest.targetDate = day(row.submissionDue);
  latest.submissionDate = day(row.submitted);
  latest.replyDate = day(row.reply);
  latest.status = (tdsStatuses[row.tds] ?? null) as TdsItem['revisions'][number]['status'];
  return identity(project, row, position, {
    ...emptyTds(), ...extra, service: extra.service ?? serviceForTrade(row.trade) ?? row.trade ?? 'FPS', documentNo: documentNo(row),
    description: row.name, quantity: row.qty == null ? extra.quantity ?? '' : String(row.qty),
    unit: row.unit || '', finalMake: row.make || '', tenderMakes: row.trackerTenderMakes ?? extra.tenderMakes ?? '', priority: row.trackerPriority ?? extra.priority ?? null,
    installationPriority: row.trackerInstallationPriority ?? extra.installationPriority ?? null,
    leadTimeDays: row.trackerLeadTimeDays ?? extra.leadTimeDays ?? null, remarks: row.tdsNotes ?? extra.remarks ?? '', revisions,
  }) as TdsItem;
}

function asProcurement(project: Project, row: Row, position: number): ProcItem {
  const extra = row.trackerProcurement ?? {};
  const lot = { ...newLot(1), deliveredQty: number(row.delivered), deliveryDate: row.stage === 'Delivered' ? day(row.delivery) : null };
  const lots: ProcItem['lots'] = extra.lots ?? (lot.deliveredQty ? [lot] : []);
  // Older records kept the site's required date on each lot: use the earliest until this row is saved with its own date.
  const lotRequired = extra.materialRequiredDate === undefined
    ? lots.flatMap(l => day(l.requiredBy) ? [l.requiredBy as string] : []).sort()[0] : undefined;
  return identity(project, row, position, {
    ...emptyProcurement(), ...extra, service: extra.service ?? serviceForTrade(row.trade) ?? row.trade ?? 'FPS', documentNo: documentNo(row),
    description: row.name, boqQty: row.qty == null ? extra.boqQty ?? '' : String(row.qty), unit: row.unit || '',
    vendor: row.vendor || '', finalMake: row.make || '', tenderMakes: row.trackerTenderMakes ?? extra.tenderMakes ?? '',
    installationPriority: row.trackerInstallationPriority ?? extra.installationPriority ?? null,
    priority: row.trackerPriority ?? extra.priority ?? null, leadTimeDays: row.trackerLeadTimeDays ?? extra.leadTimeDays ?? null,
    rfqStatus: extra.rfqStatus ?? (['RFQ sent', 'In negotiation', 'Make final', 'LOI sent', 'PO sent', 'Delivered'].includes(row.stage) ? 'Done' : null),
    rfqTargetDate: day(row.rfqTarget), poTargetDate: day(row.poTarget), poDate: day(row.orderDate),
    materialRequiredDate: day(row.required) ?? lotRequired ?? null,
    orderType: row.loi && !row.po ? 'LOI' : row.po ? 'PO' : extra.orderType ?? null,
    poNo: row.po || row.loi || '', orderValue: number(row.commitment), remarks: row.procurementNotes ?? extra.remarks ?? '',
    lots, dashStage: row.stage,
  }) as ProcItem;
}

function valuesFor(project: Project, row: Row, position: number, kind: Kind) {
  if (kind === 'tds') return asTds(project, row, position);
  if (kind === 'procurement') return asProcurement(project, row, position);
  if (kind === 'wms') {
    const { id: _id, workbookCells: _cells, changeHistory: _history, ...values } = row;
    return identity(project, row, position, { ...emptyWms(), ...values }) as Record<string, unknown> & { id: string; version: number };
  }
  const extra = row.trackerDrawing ?? {};
  const service = extra.service ?? serviceForTrade(row.trade) ?? row.trade;
  const latest = latestRev(extra) ?? savedRevision(row);
  const submitted = day(row.submitted);
  return identity(project, row, position, {
    ...emptyDrawing(), ...extra, service: service || 'MEP (Coordinated)',
    title: row.name, ourDrawingNo: row.drawingNo || '', targetSubmission: day(row.due), remarks: row.notes || '',
    [`r${latest}Submitted`]: submitted,
    [`r${latest}Status`]: row.status === 'Revise & resubmit' ? 'Review & Resubmit' :
      ['Approved', 'Approved with comments', 'Rejected'].includes(row.status) ? tdsStatuses[row.status] :
      // Without a submitted date the sheet cannot work this out, so send it.
      row.status === 'Under review' && !submitted ? 'Under Review' : null,
  }) as Record<string, unknown> & { id: string; version: number };
}

function applyValues(project: Project, row: Row, kind: Kind, raw: unknown) {
  if (kind === 'wms') return { ...row, ...validateFlat(WMS_FIELDS, raw, 'method statement') };
  const tradeFor = (service: string) => {
    const represented = kind === 'drawing'
      ? row.trackerDrawing?.service ?? serviceForTrade(row.trade) ?? 'MEP (Coordinated)'
      : (kind === 'tds' ? row.trackerTds?.service : row.trackerProcurement?.service) ?? serviceForTrade(row.trade) ?? 'FPS';
    if (row.name && represented === service) return row.trade;
    const trade = Object.hasOwn(trades, service) ? trades[service] : service;
    if (!project.trades.includes(trade)) project.trades = [...project.trades, trade];
    return trade;
  };
  if (kind === 'drawing') {
    const input = validateFlat(DRAWING_FIELDS, raw, 'drawing');
    const rev = latestRev(input);
    const status = drawingStatus(input);
    // Keep the saved status (also ones the sheet does not list, such as Superseded) unless this edit changes it.
    const kept = row.status && status === drawingStatus(valuesFor(project, row, 0, 'drawing') as FlatValues) ? row.status : undefined;
    return { ...row, trackerDrawing: input, name: input.title, trade: tradeFor(String(input.service)), drawingNo: input.ourDrawingNo,
      due: input.targetSubmission ?? '', submitted: rev === null ? '' : input[`r${rev}Submitted`] ?? '',
      revision: rev === null ? row.revision : `R${rev}`,
      status: kept ?? canonicalTds[status] ?? (status === 'Under Review' ? 'Under review' : 'Not started'), notes: input.remarks };
  }
  const input = kind === 'tds' ? validateTds(raw) : validateProcurement(raw);
  const quantity = 'quantity' in input ? input.quantity : input.boqQty;
  const material = {
    ...row, name: input.description, trade: tradeFor(input.service), unit: input.unit, qty: number(quantity),
    trackerDocumentNo: input.documentNo, tdsNo: input.documentNo, trackerTenderMakes: input.tenderMakes,
    trackerPriority: input.priority, trackerLeadTimeDays: input.leadTimeDays, trackerInstallationPriority: input.installationPriority,
    ...(input.installationPriority ? { group: input.installationPriority.replace(/ Fix$/, ' fix') } : {}),
  };
  if ('revisions' in input) {
    const revision = latestRevision(input);
    return { ...material, trackerTds: input, make: typeof (raw as {finalMake?: unknown})?.finalMake === 'string' ? input.finalMake : row.make ?? '', tdsNotes: input.remarks, revision: `R${revision?.revision ?? 0}`,
      tds: revision?.status === (tdsStatuses[row.tds] ?? null) && row.tds ? row.tds : revision?.status ? canonicalTds[revision.status] : revision?.submissionDate ? 'Under review' : 'Not started',
      submissionDue: revision?.targetDate ?? '', submitted: revision?.submissionDate ?? '', reply: revision?.replyDate ?? '' };
  }
  const derived = stageOf(input);
  const stage = derived === 'Not Started' && !row.trackerProcurement && row.stage && row.stage !== 'Not recorded' ? row.stage
    : derived === 'Not Started' && input.rfqStatus === 'Done' ? 'RFQ sent'
    : derived === 'PO / LOI Issued' && input.orderType === 'LOI' ? 'LOI sent' : canonicalStages[derived];
  const savedDelivery = expectedDelivery(input);
  const oldInput = row.trackerProcurement;
  const keepDelivery = !input.mfgClearanceDate && !(oldInput?.mfgClearanceDate);
  return { ...material, trackerProcurement: input, procurementNotes: input.remarks, stage, vendor: input.vendor, make: input.finalMake,
    rfqTarget: input.rfqTargetDate ?? '', poTarget: input.poTargetDate ?? '', orderDate: input.poDate ?? '', commitment: input.orderValue,
    loi: input.orderType === 'LOI' ? input.poNo : '', po: input.orderType === 'LOI' ? '' : input.poNo,
    required: input.materialRequiredDate ?? '', delivery: savedDelivery ?? (keepDelivery ? row.delivery ?? '' : ''), delivered: totalDelivered(input) };
}

export function shivamTracker(workspace: Workspace, kind: unknown, projectId: string, method: string, input: any) {
  if (!validKind(kind)) throw new RowEditError('Unknown tracker.', 404);
  const source = workspace.projects.find(project => project.id === projectId);
  if (!source) throw new RowEditError('Project not found.', 404);
  const project = { ...source };
  const material = kind === 'tds' || kind === 'procurement';
  const register = material ? 'items' : kind === 'drawing' ? 'design' : 'wms';
  const records = [...(project[register] ?? [])];
  const relevant = (row: Row) => !material || inRegister(row, kind);
  const view = (row: Row) => valuesFor(project, row, records.indexOf(row), kind);
  const summary = { id: project.id, code: project.code, name: project.name };
  if (method === 'GET') {
    const section = kind === 'drawing' ? 'design' : kind;
    const orderKey = `order:${section}`;
    const serialKey = `serial:${section}`;
    // The Excel row order is saved in one of two places, depending on when the row was imported. Prefer the newer one.
    const place = (row: Row): number => row.trackerSourceOrder?.[kind]?.order ?? row.workbookCells?.[orderKey] ?? Number.MAX_SAFE_INTEGER;
    const ordered = records.filter(relevant).sort((a, b) => place(a) - place(b));
    const items = ordered.map(view);
    const serials = Object.fromEntries(ordered.flatMap(row=>
      row.workbookCells?.[serialKey] == null ? [] : [[row.id,row.workbookCells[serialKey]]]));
    const tds = kind === 'procurement' ? Object.fromEntries(records.filter(row => inRegister(row, 'tds')).map((row, i) => {
      const entry = asTds(project, row, i);
      return [entry.documentNo, { status: latestStatus(entry), makes: entry.proposedMakes, priority: entry.priority }];
    })) : undefined;
    const procurementMakes = kind === 'tds' ? Object.fromEntries(records.filter(row=>row.make).map(row=>[documentNo(row),row.make])) : undefined;
    // Per Document No. and per row id: a material in both trackers is one record, even when a Document No. is used twice.
    const fromProcurement = <T>(value: (row: Row) => T): Record<string, T> | undefined => kind !== 'tds' ? undefined
      : Object.fromEntries(records.filter(row => inRegister(row, 'procurement')).flatMap(row => [
        [documentNo(row).trim().toLowerCase(), value(row)], [row.id, value(row)],
      ]));
    const procurementStatuses = fromProcurement(row =>
      row.stage && !['Not started','Not Started','Not recorded'].includes(row.stage) ? row.stage : 'Pending');
    const procurementReleasedDates = fromProcurement(row => day(row.orderDate));
    const layout = {tds:project.trackerWorkbook,procurement:project.procurementWorkbook,drawing:project.drawingWorkbook,wms:project.wmsWorkbook}[kind];
    const workbook = layout ? {
      columns: layout.columns,
      cells: Object.fromEntries(records.filter(relevant).flatMap(row=>row.workbookCells ? [[row.id,row.workbookCells]] : [])),
    } : undefined;
    return { response: { project: summary, projects: [summary], items, tds, procurementMakes, procurementStatuses, procurementReleasedDates, workbook, serials } };
  }
  const confirmRow = (change: any) => {
    const index = records.findIndex(row => relevant(row) && row.id === change?.id);
    if (index < 0 || view(records[index]).version !== change?.version) throw new RowEditError('This row changed. Reload the tracker and try again.', 409);
    return index;
  };
  const update = (change: any) => {
    const index = confirmRow(change);
    const previous = records[index];
    const updated = applyValues(project, previous, kind, change.item);
    ensureUnique(updated, previous);
    records[index] = updated;
    return view(updated);
  };
  function ensureUnique(row: Row, previous?: Row) {
    const key = (value: Row) => String(kind === 'wms' ? value.documentNo : documentNo(value)).toLowerCase();
    if (kind === 'drawing' || (previous && key(previous) === key(row))) return;
    if (records.some(item => item.id !== row.id && key(item) === key(row))) throw new RowEditError('That document number is already in this project.', 409);
  }
  let response;
  try {
    if (method === 'POST') {
      if (records.length >= 10000) throw new RowEditError('This register is full.');
      const id = randomUUID();
      const row = material ? { ...emptyRegisterRow('tds',id), registerSections: ['tds', 'procurement'] }
        : kind === 'drawing' ? emptyRegisterRow('design',id) : { id, discipline: WMS_DISCIPLINES[0] };
      const added = applyValues(project, row, kind, input?.item);
      ensureUnique(added);
      records.push(added);
      response = { item: view(added) };
    } else if (method === 'PATCH') response = { item: update(input) };
    else if (method === 'PUT') {
      if (!Array.isArray(input?.changes) || !input.changes.length || input.changes.length > 500) throw new RowEditError('Select up to 500 changes.');
      response = { items: input.changes.map(update) };
    } else if (method === 'DELETE') {
      const index = confirmRow(input);
      const row = records[index];
      const other = kind === 'tds' ? 'procurement' : 'tds';
      if (material && inRegister(row, other)) records[index] = { ...row, registerSections: [other] };
      else records.splice(index, 1);
      response = { ok: true };
    } else throw new RowEditError('Unsupported tracker operation.', 405);
  } catch (error) {
    if (error instanceof TdsValidationError || error instanceof ProcValidationError || error instanceof FlatValidationError) {
      throw new RowEditError(error.message, error.status);
    }
    throw error;
  }
  project[register] = records;
  return { response, workspace: { ...workspace, projects: workspace.projects.map(p => p.id === projectId ? project : p) } };
}
