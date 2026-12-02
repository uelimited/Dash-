import { createHash } from 'node:crypto';

const stableId = (...parts) => `legacy-${createHash('sha256').update(JSON.stringify(parts)).digest('hex')}`;

function personKey(person) {
  return JSON.stringify([person.team, person.name.trim().toLowerCase(), Boolean(person.sample)]);
}

export function legacyProductivityPersonId(person) {
  return stableId('person', personKey(person));
}

export function collectLegacyProductivity(projects) {
  const people = new Map();
  const entries = [];
  for (const project of projects) {
    const rows = Array.isArray(project.productivity) ? project.productivity : [];
    const personIds = new Map();
    for (const row of rows) {
      if (row.kind !== 'person') continue;
      const key = personKey(row);
      const previous = people.get(key);
      const person = previous ?? { ...row, id: legacyProductivityPersonId(row) };
      if (row.joinedOn && (!person.joinedOn || row.joinedOn < person.joinedOn)) person.joinedOn = row.joinedOn;
      people.set(key, person);
      personIds.set(row.id, person.id);
    }
    for (const row of rows) {
      if (row.kind !== 'entry') continue;
      entries.push({
        ...row, id: stableId('entry', project.id, row.id), personId: personIds.get(row.personId),
        projectId: project.id, projectName: project.name, shift: 'full', stage: '', remarks: '',
      });
    }
  }
  return [...people.values(), ...entries];
}
