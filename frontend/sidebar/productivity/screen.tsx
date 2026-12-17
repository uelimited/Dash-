"use client";

import ProjectControl from "@/components/project-control";
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowUpRight, BarChart3, CalendarDays, Plus, Users, X } from 'lucide-react';
import { workspaceRequest } from '@/lib/local-workspace';
import { indiaToday } from '@/lib/monthly';
import { STAGES, uid, type Workspace } from '@/lib/project';
import {
  formatProductivityDate, maxProductivityCount, maxProductivityRemarks, productivityShiftIds, productivityShifts, productivityTeamIds, productivityTeams, teamProgress,
  type ProductivityEntry, type ProductivityPerson, type ProductivityTeam,
} from '@/lib/productivity';
import ProductivityTable from './productivity-table';
import ProductivityHistory, { type HistorySelection } from './productivity-history';

import WeeklyProductivity from './weekly-productivity';

type Editor = { kind: 'person'; team: ProductivityTeam } | {
  kind: 'entry'; person: ProductivityPerson; date: string; entry?: ProductivityEntry;
};

function ProductivityPage({ workspace }: { workspace: Workspace }) {
  const canEdit=true;
  const today = indiaToday();
  const [date, setDate] = useState(indiaToday);
  const [history, setHistory] = useState<HistorySelection | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const people = (workspace.productivity ?? []).filter(record => record.kind === 'person');
  const peopleById = new Map(people.map(person => [person.id, person]));
  const projects = new Map(workspace.projects.map(project => [project.id, project.name]));
  const assignableProjects = workspace.projects.filter(project => !project.demo);
  const dailyRecords = (workspace.productivity ?? []).filter(record => record.kind === 'entry')
    .sort((a, b) => b.date.localeCompare(a.date) || productivityShiftIds.indexOf(a.shift) - productivityShiftIds.indexOf(b.shift));
  const daily = dailyRecords.filter(entry => entry.date === date);
  const entries = new Map<string, ProductivityEntry[]>();
  for (const entry of daily) {
    const personEntries = entries.get(entry.personId) ?? [];
    personEntries.push(entry);
    entries.set(entry.personId, personEntries);
  }

  useEffect(() => {
    if (editor && canEdit) dialog.current?.showModal();
    else dialog.current?.close();
  }, [editor, canEdit]);

  function open(next: Editor) {
    setError('');
    setEditor(next);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || busy || !canEdit) return;
    const form = new FormData(event.currentTarget);
    const values = editor.kind === 'person'
      ? { kind: 'person', name: String(form.get('name')), team: String(form.get('team')), joinedOn: String(form.get('joinedOn')) }
      : {
        kind: 'entry', personId: editor.person.id, date: editor.date,
        projectId: String(form.get('projectId')), shift: String(form.get('shift')),
        stage: String(form.get('stage') ?? ''), remarks: String(form.get('remarks') ?? ''),
        target: Number(form.get('target')), completed: Number(form.get('completed')),
      };
    const existing = editor.kind === 'entry' ? editor.entry : undefined;
    setBusy(true);
    setError('');
    try {
      const response = await workspaceRequest({
        method: 'PATCH',
        body: JSON.stringify({ section: 'productivity', id: existing?.id ?? uid(), expected: existing ?? null, values }),
      });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error || 'Changes could not be saved.');
      }
      setEditor(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Changes could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  return <div className="productivity-page">
    <div className="productivity-toolbar">
      <label><CalendarDays size={17}/> Work date<input type="date" value={date} onChange={event => { if (event.target.value) setDate(event.target.value); }}/></label>
      {canEdit && <button className="btn primary" onClick={() => open({ kind: 'person', team: 'engineering' })}><Plus size={16}/> Add person</button>}
    </div>

    <div className="productivity-teams">
      {productivityTeamIds.map(team => {
        const members = people.filter(person => person.team === team).sort((a, b) => a.name.localeCompare(b.name));
        const totals = teamProgress(members.flatMap(person => entries.get(person.id) ?? []));
        const met = totals.target - totals.pending;
        const rate = totals.target ? met / totals.target : 0;
        const extra = totals.completed - met;

        return <section className="productivity-team surface" key={team} aria-labelledby={`productivity-${team}`}>
          <header><h2 id={`productivity-${team}`}><button className="productivity-card-link" onClick={() => setHistory({ team })}>
            {productivityTeams[team].name}<ArrowUpRight size={16} aria-hidden="true"/>
          </button></h2><p>{productivityTeams[team].unit}</p></header>
          <div className="productivity-summary">
            <div className={`productivity-donut${totals.target ? '' : ' is-empty'}`} style={{ backgroundImage: totals.target ? `conic-gradient(var(--productivity-done) ${rate * 100}%, var(--productivity-pending) 0)` : undefined }}
              role="img" aria-label={totals.target ? `${met} of ${totals.target} assigned completed, ${totals.pending} pending` : 'No targets assigned'}>
              <div aria-hidden="true"><strong>{totals.target ? `${Math.round(rate * 100)}%` : '—'}</strong><small>of target</small></div>
            </div>
            <dl className="productivity-totals">
              <div><dt>Target</dt><dd>{totals.target}</dd></div>
              <div><dt><i className="is-done"/>{team === 'engineering' ? 'Submitted' : 'Completed'}</dt><dd>{totals.completed}</dd></div>
              <div><dt><i className="is-pending"/>Pending</dt><dd>{totals.pending}</dd></div>
              {extra > 0 && <div><dt>Above target</dt><dd>+{extra}</dd></div>}
            </dl>
          </div>

          {members.length ? <table className="productivity-members" aria-label={`${productivityTeams[team].name} daily progress`}>
            <thead><tr><th scope="col">Person</th><th scope="col">Daily progress</th></tr></thead><tbody>
            {members.map(person => {
              const personEntries = entries.get(person.id) ?? [];
              const progress = teamProgress(personEntries);
              const { pending } = progress;
              const scale = Math.max(1, progress.completed + pending);
              return <tr key={person.id}>
                <th scope="row"><button className="productivity-card-link" onClick={() => setHistory({ team, personId: person.id })}>
                  {person.name}<ArrowUpRight size={13} aria-hidden="true"/>
                </button>{person.sample && <span className="productivity-sample">Sample</span>}</th>
                <td>{personEntries.length ? <>
                  <div className="productivity-bar" aria-hidden="true">
                    <span className="is-done" style={{ width: `${progress.completed / scale * 100}%` }}/>
                    <span className="is-pending" style={{ width: `${pending / scale * 100}%` }}/>
                  </div>
                  <div className="productivity-counts">
                    <span>{progress.target} target</span><span>{progress.completed} {team === 'engineering' ? 'submitted' : 'completed'}</span><span>{pending} pending</span>
                  </div>
                </> : <p className="productivity-no-target">{person.joinedOn && date < person.joinedOn ? 'Before joining' : 'No target assigned'}</p>}
                  {canEdit && assignableProjects.length > 0 && (!person.joinedOn || date >= person.joinedOn) && <button className="productivity-edit" aria-label={`Add work entry for ${person.name}`}
                    onClick={() => open({ kind: 'entry', person, date })}>Add work entry</button>}
                </td>
              </tr>;
            })}
          </tbody></table> : <div className="productivity-empty"><Users size={19} aria-hidden="true"/><p>No team members yet</p>
            {canEdit && <button className="productivity-edit" onClick={() => open({ kind: 'person', team })}>Add a team member</button>}
          </div>}
        </section>;
      })}
    </div>

    <section className="surface productivity-daily" aria-labelledby="productivity-daily-heading">
      <div className="productivity-daily-heading"><h2 id="productivity-daily-heading">Daily work</h2><p>{formatProductivityDate(date)}</p></div>
      <ProductivityTable entries={daily} people={peopleById} projects={projects}
        onPerson={person => setHistory({ team: person.team, personId: person.id })}
        onEdit={canEdit ? (entry, person) => open({ kind: 'entry', person, date: entry.date, entry }) : undefined}/>
    </section>

    <ProductivityHistory selection={history} onChange={setHistory} people={peopleById} projects={projects} entries={dailyRecords} today={today} canEdit={canEdit}/>

    <dialog ref={dialog} className="productivity-dialog" aria-labelledby="productivity-editor-title"
      onCancel={event => { event.preventDefault(); if (!busy) setEditor(null); }}>
      {editor && canEdit && <>
        <div className="productivity-dialog-title">
          <h2 id="productivity-editor-title">{editor.kind === 'person' ? 'Add person' : editor.entry ? 'Edit work entry' : 'Add work entry'}</h2>
          <button className="icon-button" aria-label="Close" disabled={busy} onClick={() => setEditor(null)}><X size={18}/></button>
        </div>
        {editor.kind === 'entry' && <p className="productivity-editor-context"><BarChart3 size={15}/>{editor.person.name} · {editor.date}</p>}
        <form onSubmit={save}>
          <fieldset disabled={busy}>
            {editor.kind === 'person' ? <>
              <label>Name<input name="name" autoFocus required maxLength={120} placeholder="e.g. Kunal"/></label>
              <label>Joining date<input name="joinedOn" type="date" defaultValue={today} required/></label>
              <label>Team<select name="team" defaultValue={editor.team}>{productivityTeamIds.map(team => <option value={team} key={team}>{productivityTeams[team].name}</option>)}</select></label>
            </> : <>
              <div className="productivity-form-counts">
                <label>Project<select name="projectId" defaultValue={editor.entry?.projectId ?? ''} required>
                  <option value="" disabled>Choose a project</option>
                  {editor.entry && !assignableProjects.some(project => project.id === editor.entry?.projectId) && <option value={editor.entry.projectId}>{editor.entry.projectName}</option>}
                  {assignableProjects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
                </select></label>
                <label>Shift<select name="shift" defaultValue={editor.entry?.shift ?? 'first'}>
                  {productivityShiftIds.map(shift => <option key={shift} value={shift}>{productivityShifts[shift]}</option>)}
                </select></label>
              </div>
              {editor.person.team === 'procurement' && <label>Procurement stage<select name="stage" defaultValue={editor.entry?.stage ?? ''} required>
                <option value="" disabled>Choose a stage</option>
                {STAGES.map(stage => <option key={stage}>{stage}</option>)}
              </select></label>}
              <div className="productivity-form-counts">
              <label>Target<input name="target" autoFocus type="number" min={1} max={maxProductivityCount} step={1} required defaultValue={editor.entry?.target}/></label>
              <label>{editor.person.team === 'engineering' ? 'Submitted' : 'Completed'}<input name="completed" type="number" min={0} max={maxProductivityCount} step={1} required defaultValue={editor.entry?.completed ?? 0}/></label>
              </div>
              <label>Remarks<textarea name="remarks" rows={3} maxLength={maxProductivityRemarks} defaultValue={editor.entry?.remarks}/></label>
            </>}
            {error && <p role="alert" className="form-error">{error}</p>}
            <div className="productivity-dialog-actions">
              <button type="button" className="btn" onClick={() => setEditor(null)}>Cancel</button>
              <button type="submit" className="btn primary">{busy ? 'Saving…' : editor.kind === 'person' ? 'Add person' : 'Save entry'}</button>
            </div>
          </fieldset>
        </form>
      </>}
    </dialog>
  </div>;
}

export default function Page() {
  return <ProjectControl PortfolioPage={ProductivityAnalysis}/>;
}

function ProductivityAnalysis({ workspace }: { workspace: Workspace }) {
  const [showDaily, setShowDaily] = useState(false);
  return <>
    <div className="productivity-source-options" aria-label="Productivity view" role="group">
      <button type="button" className="btn" aria-pressed={!showDaily} onClick={() => setShowDaily(false)}>Weekly Targets</button>
      <button type="button" className="btn" aria-pressed={showDaily} onClick={() => setShowDaily(true)}>Daily work</button>
    </div>
    {showDaily ? <ProductivityPage workspace={workspace} /> : <WeeklyProductivity workspace={workspace} />}
  </>;
}
