import { isDeepStrictEqual } from 'node:util';
import { STAGES, type Project } from '../../frontend/lib/project';
import {
  maxProductivityCount, maxProductivityRemarks, productivityShiftIds, productivityTeamIds,
  type ProductivityPerson, type ProductivityRecord, type ProductivityShift,
} from '../../frontend/lib/productivity';
import { RowEditError } from '../../frontend/lib/row-edits';

function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validCount(value: unknown, minimum: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= minimum && value <= maxProductivityCount;
}

export function validateProductivity(records: ProductivityRecord[]) {
  const people = new Map<string, ProductivityPerson>();
  const names = new Set<string>();
  for (const record of records) {
    if (record.kind === 'entry') continue;
    if (record.kind !== 'person' || typeof record.name !== 'string' || !record.name.trim() || record.name.length > 120 || !productivityTeamIds.includes(record.team)) {
      throw new RowEditError('Enter a name and choose a team.');
    }
    if (record.joinedOn !== undefined && !validDate(record.joinedOn)) {
      throw new RowEditError('Enter a valid joining date.');
    }
    if (record.sample !== undefined && typeof record.sample !== 'boolean') {
      throw new RowEditError('Invalid sample record.');
    }
    const key = `${record.team}:${record.name.trim().toLowerCase()}`;
    if (names.has(key)) throw new RowEditError('This person is already listed in the team.');
    names.add(key);
    people.set(record.id, record);
  }

  const personDays = new Set<string>();
  for (const record of records) {
    if (record.kind !== 'entry') continue;
    const person = people.get(record.personId);
    if (!person || !validDate(record.date)) {
      throw new RowEditError('Choose a team member and a valid work date.');
    }
    if (person.joinedOn && record.date < person.joinedOn) throw new RowEditError('Work date must be on or after the joining date.');
    if (!validCount(record.target, 1) || !validCount(record.completed, 0)) {
      throw new RowEditError('Enter a positive target and a completed count of zero or more, using whole numbers.');
    }
    if (typeof record.projectId !== 'string' || !record.projectId || typeof record.projectName !== 'string' || !record.projectName.trim() || !productivityShiftIds.includes(record.shift)) {
      throw new RowEditError('Choose a project and shift.');
    }
    if (typeof record.stage !== 'string' || (record.stage && (person.team !== 'procurement' || !STAGES.includes(record.stage)))) {
      throw new RowEditError('Choose a valid procurement stage.');
    }
    if (typeof record.remarks !== 'string' || record.remarks.length > maxProductivityRemarks) throw new RowEditError('Remarks can be up to 500 characters.');
    const key = JSON.stringify([record.personId, record.date, record.projectId, record.shift, record.stage]);
    if (personDays.has(key)) throw new RowEditError('This person already has an entry for that project, shift and stage. Edit the existing entry.', 409);
    personDays.add(key);
  }
}

export function updateProductivity(
  records: ProductivityRecord[], id: string, values: Record<string, unknown>, expected: unknown, projects: Project[],
): ProductivityRecord[] {
  const existing = records.find(record => record.id === id);
  if (!isDeepStrictEqual(existing ?? null, expected)) {
    throw new RowEditError('This entry changed. Close and reopen it before saving.', 409);
  }
  if (values.kind === 'person' && !existing) {
    if (!validDate(values.joinedOn)) throw new RowEditError('Enter a valid joining date.');
    return [...records, { id, kind: 'person', name: typeof values.name === 'string' ? values.name.trim() : '', team: values.team as ProductivityPerson['team'], joinedOn: values.joinedOn }];
  }
  if (values.kind !== 'entry' || (existing && existing.kind !== 'entry')) {
    throw new RowEditError('Choose a person or a daily target.');
  }
  const { personId, date, target, completed, projectId, shift, stage, remarks } = values;
  if (typeof personId !== 'string' || !validDate(date) || !validCount(target, 1) || !validCount(completed, 0)) {
    throw new RowEditError('Enter a valid date, a positive target, and a completed count of zero or more.');
  }
  if (existing && (existing.personId !== personId || existing.date !== date)) {
    throw new RowEditError('Choose the daily target you want to edit.');
  }
  const project = projects.find(project => project.id === projectId && !project.demo);
  const projectName = project?.name ?? (existing?.projectId === projectId ? existing?.projectName : undefined);
  if (typeof projectId !== 'string' || !projectName || !productivityShiftIds.includes(shift as ProductivityShift)) {
    throw new RowEditError('Choose a project and shift.');
  }
  if (typeof stage !== 'string' || typeof remarks !== 'string') throw new RowEditError('Enter valid stage and remarks.');
  const person = records.find(record => record.kind === 'person' && record.id === personId);
  if (person?.kind === 'person' && person.team === 'procurement' && !STAGES.includes(stage)) {
    throw new RowEditError('Choose a procurement stage.');
  }
  const record = { id, kind: 'entry' as const, personId, date, target, completed, projectId, projectName, shift: shift as ProductivityShift, stage, remarks: remarks.trim() };
  return existing ? records.map(item => item.id === id ? record : item) : [...records, record];
}
