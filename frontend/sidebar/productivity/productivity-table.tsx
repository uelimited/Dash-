import { ArrowUpRight } from 'lucide-react';
import { formatProductivityDate, pendingWork, productivityShifts, productivityTeams, type ProductivityEntry, type ProductivityPerson } from '@/lib/productivity';

type Props = {
  entries: ProductivityEntry[];
  people: Map<string, ProductivityPerson>;
  projects: Map<string, string>;
  onPerson?: (person: ProductivityPerson) => void;
  onEdit?: (entry: ProductivityEntry, person: ProductivityPerson) => void;
};

export default function ProductivityTable({ entries, people, projects, onPerson, onEdit }: Props) {
  const showStage = entries.some(entry => people.get(entry.personId)?.team === 'procurement');
  if (!entries.length) return <p className="productivity-table-empty">No work entries for this period.</p>;
  return <div className="table-scroll productivity-history-table"><table aria-label="Daily work records">
    <thead><tr>
      <th scope="col">Date</th><th scope="col">Person</th><th scope="col">Team</th><th scope="col">Project</th>
      <th scope="col">Shift</th>{showStage && <th scope="col">Procurement stage</th>}<th scope="col">Target</th><th scope="col">Completed</th>
      <th scope="col">Pending</th><th scope="col">Remarks</th>{onEdit && <th scope="col">Action</th>}
    </tr></thead>
    <tbody>{entries.map(entry => {
      const person = people.get(entry.personId);
      if (!person) return null;
      return <tr key={entry.id}>
        <td className="productivity-table-date">{formatProductivityDate(entry.date)}</td>
        <th scope="row">{onPerson ? <button className="productivity-edit productivity-history-person" onClick={() => onPerson(person)}>{person.name}<ArrowUpRight size={13} aria-hidden="true"/></button> : person.name}
          {person.sample && <span className="productivity-sample">Sample</span>}
        </th>
        <td>{productivityTeams[person.team].name}</td>
        <td>{projects.get(entry.projectId) ?? entry.projectName}</td>
        <td>{productivityShifts[entry.shift]}</td>
        {showStage && <td>{person.team === 'procurement' ? entry.stage || '—' : null}</td>}
        <td>{entry.target}</td><td>{entry.completed}</td><td>{pendingWork(entry)}</td>
        <td className="productivity-remarks">{entry.remarks || '—'}</td>
        {onEdit && <td><button className="productivity-edit" onClick={() => onEdit(entry, person)}>Edit</button></td>}
      </tr>;
    })}</tbody>
  </table></div>;
}
