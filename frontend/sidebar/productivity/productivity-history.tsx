import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Trash2, X } from 'lucide-react';
import { workspaceRequest } from '@/lib/local-workspace';
import { formatProductivityDate, productivityTeams, teamProgress, type ProductivityEntry, type ProductivityPerson, type ProductivityTeam } from '@/lib/productivity';
import ProductivityTable from './productivity-table';

export type HistorySelection = { team: ProductivityTeam; personId?: string; fromTeam?: boolean };

type Props = {
  selection: HistorySelection | null;
  people: Map<string, ProductivityPerson>;
  projects: Map<string, string>;
  entries: ProductivityEntry[];
  today: string;
  canEdit: boolean;
  onChange: (selection: HistorySelection | null) => void;
};

export default function ProductivityHistory({ selection, people, projects, entries, today, canEdit, onChange }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const open = selection !== null;
  const [deleteConfirmation, setDeleteConfirmation] = useState<{ id: string; entryCount: number } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  useEffect(() => {
    const element = dialog.current;
    if (open && element && !element.open) element.showModal();
    if (!open && element?.open) element.close();
  }, [open]);

  const team = selection?.team;
  const person = selection?.personId ? people.get(selection.personId) : undefined;
  const rows = selection ? entries.filter(entry => entry.date <= today &&
    (person ? entry.personId === person.id : people.get(entry.personId)?.team === team)) : [];
  const firstEntry = rows.at(-1)?.date;
  const totals = teamProgress(rows);
  const confirmingDelete = canEdit && !!person && deleteConfirmation?.id === person.id;

  function changeView(next: HistorySelection | null) {
    setDeleteConfirmation(null);
    setDeleteError('');
    onChange(next);
  }

  async function deletePerson() {
    if (!canEdit || !person || deleteConfirmation?.id !== person.id || deleting) return;
    setDeleting(true);
    setDeleteError('');
    try {
      const response = await workspaceRequest({
        method: 'DELETE',
        body: JSON.stringify({ section: 'productivity', kind: 'person', id: person.id, entryCount: deleteConfirmation.entryCount }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error || 'The person could not be deleted. Please try again.');
      }
      changeView(selection?.fromTeam ? { team: person.team } : null);
    } catch (failure) {
      setDeleteError(failure instanceof Error ? failure.message : 'The person could not be deleted.');
    } finally {
      setDeleting(false);
    }
  }

  return <dialog ref={dialog} className="productivity-dialog productivity-history" aria-labelledby="productivity-history-title"
    onCancel={event => { event.preventDefault(); if (!deleting) changeView(null); }}>
    {selection && team && <div key={person?.id ?? team}>
      <div className="productivity-dialog-title">
        <div>
          {selection.fromTeam && <button className="productivity-edit productivity-history-back" disabled={deleting} onClick={() => changeView({ team })}><ArrowLeft size={15}/> Back to team</button>}
          <h2 id="productivity-history-title">{person?.name ?? productivityTeams[team].name}</h2>
          <p className="productivity-history-meta">
            {person ? <>{productivityTeams[team].name} · {person.joinedOn ? `Joined ${formatProductivityDate(person.joinedOn)}` : firstEntry ? `First recorded ${formatProductivityDate(firstEntry)}` : 'Joining date unavailable'} · Through {formatProductivityDate(today)}</> : <>Daily work history · {productivityTeams[team].unit}</>}
          </p>
        </div>
        <button className="icon-button" aria-label="Close history" disabled={deleting} onClick={() => changeView(null)}><X size={18}/></button>
      </div>
      {person?.sample && <span className="productivity-sample">Sample data</span>}
      <dl className="productivity-history-totals">
        <div><dt>Target</dt><dd>{totals.target}</dd></div>
        <div><dt>{team === 'engineering' ? 'Submitted' : 'Completed'}</dt><dd>{totals.completed}</dd></div>
        <div><dt>Pending</dt><dd>{totals.pending}</dd></div>
      </dl>
      {canEdit && person && <div className="productivity-delete">
        {confirmingDelete && deleteConfirmation ? <>
          <p>Delete <strong>{person.name}</strong> and all {deleteConfirmation.entryCount} work {deleteConfirmation.entryCount === 1 ? 'entry' : 'entries'} across projects? This cannot be undone.</p>
          <div className="productivity-dialog-actions">
            <button className="btn" autoFocus disabled={deleting} onClick={() => { setDeleteConfirmation(null); setDeleteError(''); }}>Cancel</button>
            <button className="btn productivity-delete-button" disabled={deleting} onClick={() => void deletePerson()}>{deleting ? 'Deleting…' : 'Delete person and work'}</button>
          </div>
        </> : <button className="btn productivity-delete-button" onClick={() => setDeleteConfirmation({
          id: person.id, entryCount: entries.filter(entry => entry.personId === person.id).length,
        })}><Trash2 size={15}/> Delete person</button>}
        {deleteError && <p className="form-error" role="alert">{deleteError}</p>}
      </div>}
      <ProductivityTable entries={rows} people={people} projects={projects} onPerson={person ? undefined : member => changeView({ team, personId: member.id, fromTeam: true })}/>
    </div>}
  </dialog>;
}
