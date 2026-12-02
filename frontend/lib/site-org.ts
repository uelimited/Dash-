import type { Row } from './project';

export type Point = { x: number; y: number };
export type OrgNote = Point & { id: string; text: string };
export type SiteOrgBoard = { positions: Record<string, Point>; notes: OrgNote[] };
export const cardWidth = 190;
export const cardHeight = 92;
export const noteWidth = 180;
export const noteHeight = 105;

export function arrangePeople(people: Row[]) {
  const byId = new Set(people.map(person => person.id));
  const reports = new Map<string, Row[]>();
  const roots = people.filter(person => !byId.has(person.manager));
  for (const person of people) {
    if (!byId.has(person.manager)) continue;
    const group = reports.get(person.manager) ?? [];
    group.push(person);
    reports.set(person.manager, group);
  }
  const points = new Map<string, Point>();
  const visited = new Set<string>();
  let column = 0;

  function place(person: Row, depth: number): number | undefined {
    if (visited.has(person.id)) return;
    visited.add(person.id);
    const children = (reports.get(person.id) ?? []).flatMap(report => {
      const x = place(report, depth + 1);
      return x === undefined ? [] : [x];
    });
    const x = children.length ? (children[0] + children[children.length - 1]) / 2 : column++ * 228;
    points.set(person.id, { x, y: depth * 160 });
    return x;
  }

  for (const person of [...roots, ...people]) {
    if (place(person, 0) !== undefined) column += 0.25;
  }
  return points;
}

export function canConnect(people: Row[], manager: string, report: string) {
  const managers = new Map(people.map(person => [person.id, person.manager]));
  if (!managers.has(manager) || !managers.has(report)) return false;
  const seen = new Set([report]);
  let current = manager;
  while (current) {
    if (seen.has(current) || !managers.has(current)) return false;
    seen.add(current);
    current = managers.get(current);
  }
  return true;
}
