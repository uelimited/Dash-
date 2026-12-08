export const productivityTeams = {
  engineering: { name: 'Engineering Team', unit: 'TDS submissions' },
  procurement: { name: 'Procurement Team', unit: 'Procurement packages' },
  design: { name: 'Design Team', unit: 'Drawings' },
} as const;

export type ProductivityTeam = keyof typeof productivityTeams;
export const productivityTeamIds = Object.keys(productivityTeams) as ProductivityTeam[];
export const maxProductivityCount = 99999;
export const maxProductivityRemarks = 500;
export const productivityShifts = { first: 'First half', second: 'Second half', full: 'Full day' } as const;
export type ProductivityShift = keyof typeof productivityShifts;
export const productivityShiftIds = Object.keys(productivityShifts) as ProductivityShift[];

export type ProductivityPerson = {
  id: string;
  kind: 'person';
  name: string;
  team: ProductivityTeam;
  joinedOn?: string;
  sample?: boolean;
};

export type ProductivityEntry = {
  id: string;
  kind: 'entry';
  personId: string;
  projectId: string;
  projectName: string;
  date: string;
  shift: ProductivityShift;
  stage: string;
  remarks: string;
  target: number;
  completed: number;
};

export type ProductivityRecord = ProductivityPerson | ProductivityEntry;

const productivityDateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export function formatProductivityDate(date: string) {
  return productivityDateFormat.format(new Date(`${date}T00:00:00Z`));
}

export function pendingWork(entry: ProductivityEntry) {
  return Math.max(0, entry.target - entry.completed);
}

export function teamProgress(entries: ProductivityEntry[]) {
  return entries.reduce((totals, entry) => ({
    target: totals.target + entry.target,
    completed: totals.completed + entry.completed,
    pending: totals.pending + pendingWork(entry),
  }), { target: 0, completed: 0, pending: 0 });
}
