"use client";

import ProjectControl from "@/components/project-control";
import SiteTabs from "@/sidebar/site/site-tabs";
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { ArrowDown, Check, Maximize, Minus, Network, Plus, Redo2, StickyNote, Undo2 } from 'lucide-react';
import { arrangePeople, canConnect, cardHeight, cardWidth, noteHeight, noteWidth, type Point, type SiteOrgBoard } from '@/lib/site-org';
import type { Row } from '@/lib/project';
import type { PageProps } from '@/sidebar/page-navigation';

const emptyBoard: SiteOrgBoard = { positions: {}, notes: [] };
const emptyPeople: NonNullable<PageProps['p']['sitePeople']> = [];
const clampScale = (scale: number) => Math.min(2, Math.max(0.08, scale));
const personName = (person: Row) => person.name || 'Vacant role';

type Gesture = {
  pointer: number;
  kind: 'pan' | 'person' | 'note' | 'connect';
  id?: string;
  start: Point;
  from: Point;
  moved: boolean;
};

function Line({ from, to }: { from: Point; to: Point }) {
  return <i className="org-line" style={{
    left: from.x, top: from.y,
    width: Math.hypot(to.x - from.x, to.y - from.y),
    transform: `rotate(${Math.atan2(to.y - from.y, to.x - from.x)}rad)`,
  }}/>;
}

function SiteOrg({ p, add, edit, saveProject }: PageProps) {
  const people = p.sitePeople ?? emptyPeople;
  const board = p.siteOrgBoard ?? emptyBoard;
  const auto = useMemo(() => arrangePeople(people), [people]);
  const canvas = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<{ kind: 'person' | 'note'; id: string }>();
  const [draftNote, setDraftNote] = useState('');
  const [view, setView] = useState({ x: 40, y: 58, scale: 1 });
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [preview, setPreview] = useState<{ id: string; point: Point; kind: Gesture['kind'] }>();
  const [undo, setUndo] = useState<SiteOrgBoard[]>([]);
  const [redo, setRedo] = useState<SiteOrgBoard[]>([]);
  const person = selected?.kind === 'person' ? people.find(row => row.id === selected.id) : undefined;
  const note = selected?.kind === 'note' ? board.notes.find(row => row.id === selected.id) : undefined;
  const manager = people.find(row => row.id === person?.manager);
  const reports = person ? people.filter(row => row.manager === person.id) : [];

  function personPoint(id: string) {
    if (preview?.kind === 'person' && preview.id === id) return preview.point;
    return Object.hasOwn(board.positions, id) ? board.positions[id] : auto.get(id) ?? { x: 0, y: 0 };
  }

  function fit(layout = board, width = size.width, height = size.height) {
    if (!width || !height) return;
    const cards = [
      ...people.map(row => ({ ...(Object.hasOwn(layout.positions, row.id) ? layout.positions[row.id] : auto.get(row.id)!), width: cardWidth, height: cardHeight })),
      ...layout.notes.map(row => ({ ...row, width: noteWidth, height: noteHeight })),
    ];
    if (!cards.length) { setView({ x: 40, y: 58, scale: 1 }); return; }
    const left = Math.min(...cards.map(card => card.x));
    const top = Math.min(...cards.map(card => card.y));
    const spanX = Math.max(...cards.map(card => card.x + card.width)) - left;
    const spanY = Math.max(...cards.map(card => card.y + card.height)) - top;
    const scale = clampScale(Math.min(1, (width - 60) / spanX, (height - 94) / spanY));
    setView({ x: (width - spanX * scale) / 2 - left * scale, y: (height - spanY * scale) / 2 - top * scale + 12, scale });
  }

  const initialFit = useRef(false);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!initialFit.current && size.width && (people.length || board.notes.length)) {
      initialFit.current = true;
      fit();
    }
  });

  function zoom(factor: number, x = size.width / 2, y = size.height / 2) {
    setView(previous => {
      const scale = clampScale(previous.scale * factor);
      const ratio = scale / previous.scale;
      return { scale, x: x - (x - previous.x) * ratio, y: y - (y - previous.y) * ratio };
    });
  }

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const bounds = element.getBoundingClientRect();
      zoom(event.deltaY < 0 ? 1.09 : 1 / 1.09, event.clientX - bounds.left, event.clientY - bounds.top);
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, []);

  async function save(next: PageProps['p'], message: string) {
    if (saving.current) return false;
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      const saved = await saveProject(next, message);
      if (!saved) setError('Chart changes could not be saved. Try again.');
      return saved;
    }
    finally { saving.current = false; setBusy(false); }
  }

  async function saveBoard(next: SiteOrgBoard, message: string) {
    if (!await save({ ...p, siteOrgBoard: next }, message)) return false;
    setUndo(previous => [...previous.slice(-29), board]);
    setRedo([]);
    return true;
  }

  async function history(direction: 'undo' | 'redo') {
    const source = direction === 'undo' ? undo : redo;
    const next = source.at(-1);
    if (!next || !await save({ ...p, siteOrgBoard: next }, direction === 'undo' ? 'Undid site chart edit' : 'Redid site chart edit')) return;
    const [remove, append] = direction === 'undo' ? [setUndo, setRedo] : [setRedo, setUndo];
    remove(previous => previous.slice(0, -1));
    append(previous => [...previous, board]);
    if (note) setDraftNote(next.notes.find(row => row.id === note.id)?.text ?? '');
  }

  function begin(event: PointerEvent, kind: Gesture['kind'], from: Point, id?: string) {
    if (event.button !== 0 || saving.current) return;
    event.stopPropagation();
    canvas.current?.setPointerCapture(event.pointerId);
    gesture.current = { pointer: event.pointerId, kind, id, from, start: { x: event.clientX, y: event.clientY }, moved: false };
  }

  function move(event: PointerEvent) {
    const drag = gesture.current;
    if (!drag || drag.pointer !== event.pointerId) return;
    const dx = event.clientX - drag.start.x;
    const dy = event.clientY - drag.start.y;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    drag.moved = true;
    if (drag.kind === 'pan') {
      setView(previous => ({ ...previous, x: drag.from.x + dx, y: drag.from.y + dy }));
    } else if (drag.id) {
      setPreview({ id: drag.id, kind: drag.kind, point: { x: drag.from.x + dx / view.scale, y: drag.from.y + dy / view.scale } });
    }
  }

  function select(kind: 'person' | 'note', id: string) {
    setSelected({ kind, id });
    setError('');
    if (kind === 'note') setDraftNote(board.notes.find(row => row.id === id)?.text ?? '');
  }

  function finish(event: PointerEvent) {
    const drag = gesture.current;
    if (!drag || drag.pointer !== event.pointerId) return;
    gesture.current = null;
    setPreview(undefined);
    if (event.type === 'pointercancel') return;
    if (drag.kind === 'pan') { if (!drag.moved) setSelected(undefined); return; }
    const id = drag.id!;
    if (drag.kind === 'connect') {
      if (!drag.moved) return;
      const report = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-org-person]')?.dataset.orgPerson;
      if (!report) return;
      if (!canConnect(people, id, report)) { setError('Choose a direct report outside this person’s reporting line.'); return; }
      if (people.find(row => row.id === report)?.manager === id) return;
      void save({ ...p, sitePeople: people.map(row => row.id === report ? { ...row, manager: id } : row) }, 'Updated site reporting line');
      return;
    }
    select(drag.kind, id);
    if (!drag.moved) return;
    const point = {
      x: Math.round(drag.from.x + (event.clientX - drag.start.x) / view.scale),
      y: Math.round(drag.from.y + (event.clientY - drag.start.y) / view.scale),
    };
    const next = drag.kind === 'person'
      ? { ...board, positions: { ...board.positions, [id]: point } }
      : { ...board, notes: board.notes.map(row => row.id === id ? { ...row, ...point } : row) };
    void saveBoard(next, 'Moved site chart card');
  }

  async function addNote() {
    const id = crypto.randomUUID();
    const cards = people.map(row => personPoint(row.id));
    const occupied = [...cards.map(point => point.x + cardWidth), ...board.notes.map(row => row.x + noteWidth)];
    const x = occupied.length ? Math.max(...occupied) + 38 : (size.width / 2 - view.x) / view.scale - noteWidth / 2;
    const y = cards.length ? Math.min(...cards.map(point => point.y)) : (size.height / 2 - view.y) / view.scale - noteHeight / 2;
    const next = { ...board, notes: [...board.notes, {
      id, text: '', x: Math.round(x), y: Math.round(y),
    }] };
    if (await saveBoard(next, 'Added site chart note')) {
      setDraftNote('');
      setSelected({ kind: 'note', id });
      fit(next);
    }
  }

  async function arrange() {
    const next = { ...board, positions: {} };
    if (!Object.keys(board.positions).length || await saveBoard(next, 'Arranged site chart')) fit(next);
  }

  return <section className="surface org-board" aria-label="Site organisation chart" onKeyDown={event => {
    if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z' || (event.target as HTMLElement).closest('textarea, input')) return;
    event.preventDefault();
    void history(event.shiftKey ? 'redo' : 'undo');
  }}>
    <header className="org-toolbar">
      <button type="button" className="btn primary" disabled={busy} onClick={() => add('sitePeople')}><Plus size={17}/>Add person</button>
      <button type="button" className="btn" disabled={busy} onClick={() => void addNote()}><StickyNote size={16}/>Note</button>
      <div className="org-history">
        <button type="button" className="btn" aria-label="Undo chart edit" title="Undo chart edit" disabled={busy || !undo.length} onClick={() => void history('undo')}><Undo2 size={17}/></button>
        <button type="button" className="btn" aria-label="Redo chart edit" title="Redo chart edit" disabled={busy || !redo.length} onClick={() => void history('redo')}><Redo2 size={17}/></button>
      </div>
      <button type="button" className="btn" disabled={busy || !people.length} onClick={() => void arrange()}><Network size={17}/>Arrange</button>
      <span className="org-save-state" role="status">{busy ? 'Saving…' : !error && <><Check size={15}/>Saved</>}</span>
      <button type="button" className="btn" aria-label="Fit chart" title="Fit chart" onClick={() => fit()}><Maximize size={17}/></button>
    </header>
    {error && <p className="org-error" role="alert">{error}</p>}
    <div className="org-body">
      <div ref={canvas} className="org-canvas" aria-label="Reporting hierarchy" onPointerDown={event => begin(event, 'pan', view)}
        onPointerMove={move} onPointerUp={finish} onPointerCancel={finish}>
        <span className="org-count">{people.length} {people.length === 1 ? 'person / role' : 'people / roles'}</span>
        {!people.length && !board.notes.length && <p className="org-empty">Add a person or vacant role to start the chart.</p>}
        <div className="org-world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}>
          <div className="org-edges" aria-hidden="true">
            {people.map(row => {
              if (row.manager === row.id || !auto.has(row.manager)) return null;
              const parent = personPoint(row.manager);
              const child = personPoint(row.id);
              const start = { x: parent.x + cardWidth / 2, y: parent.y + cardHeight };
              const end = { x: child.x + cardWidth / 2, y: child.y };
              const middle = (start.y + end.y) / 2;
              return <div key={row.id}><Line from={start} to={{ x: start.x, y: middle }}/>
                <Line from={{ x: start.x, y: middle }} to={{ x: end.x, y: middle }}/>
                <Line from={{ x: end.x, y: middle }} to={end}/>
                <ArrowDown size={13} className="org-arrow" style={{ left: end.x - 6, top: end.y - 13 }}/></div>;
            })}
            {preview?.kind === 'connect' && <Line from={{ x: personPoint(preview.id).x + cardWidth / 2, y: personPoint(preview.id).y + cardHeight }} to={preview.point}/>}
          </div>
          {people.map(row => {
            const point = personPoint(row.id);
            const initials = row.name?.trim().split(/\s+/).slice(0, 2).map((part: string) => part[0]).join('').toUpperCase() || '–';
            return <div key={row.id} data-org-person={row.id} className={`org-card${person?.id === row.id ? ' is-selected' : ''}`} style={{ left: point.x, top: point.y, width: cardWidth, height: cardHeight }}>
              <span className="org-port org-port-in" aria-hidden="true"/>
              <button type="button" className="org-person" onPointerDown={event => begin(event, 'person', point, row.id)}
                onClick={event => { if (event.detail === 0) select('person', row.id); }} aria-pressed={person?.id === row.id}>
                <span className="org-avatar">{initials}</span><span><strong>{personName(row)}</strong><small>{row.role}</small></span>
                <span className="org-department">{row.department || '\u00a0'}</span>
              </button>
              <button type="button" className="org-port org-port-out" title="Drag to set a direct report" aria-label={`Connect a direct report to ${personName(row)}`}
                onPointerDown={event => begin(event, 'connect', { x: point.x + cardWidth / 2, y: point.y + cardHeight }, row.id)}
                onClick={event => { if (event.detail === 0) select('person', row.id); }}/>
            </div>;
          })}
          {board.notes.map(row => {
            const point = preview?.kind === 'note' && preview.id === row.id ? preview.point : row;
            return <button key={row.id} type="button" className="org-note" style={{ left: point.x, top: point.y, width: noteWidth, height: noteHeight }}
              aria-pressed={note?.id === row.id} onPointerDown={event => begin(event, 'note', point, row.id)}
              onClick={event => { if (event.detail === 0) select('note', row.id); }}><StickyNote size={15}/><span>{row.text || 'Empty note'}</span></button>;
          })}
        </div>
        <div className="org-zoom" onPointerDown={event => event.stopPropagation()}>
          <button type="button" aria-label="Zoom in" title="Zoom in" onClick={() => zoom(1.25)}><Plus size={20}/></button>
          <button type="button" aria-label="Zoom out" title="Zoom out" onClick={() => zoom(0.8)}><Minus size={20}/></button>
          <button type="button" aria-label="Fit all cards" title="Fit all cards" onClick={() => fit()}><Maximize size={17}/></button>
        </div>
      </div>
      <aside className="org-details" aria-label="Chart details">
        {person ? <>
          <h2>{personName(person)}</h2><p>{person.role}</p>
          {person.department && <p>{person.department}</p>}
          <dl><dt>Reports to</dt><dd>{manager ? manager.name || manager.role : 'No manager'}</dd>
            <dt>Direct reports</dt><dd>{reports.length}</dd>
            {person.contact && <><dt>Contact</dt><dd>{person.contact}</dd></>}
            {person.notes && <><dt>Notes</dt><dd>{person.notes}</dd></>}</dl>
          <button type="button" className="btn" disabled={busy} onClick={() => edit('sitePeople', person)}>Edit details</button>
          <button type="button" className="btn primary" disabled={busy} onClick={() => add('sitePeople', { manager: person.id })}><Plus size={15}/>Add direct report</button>
        </> : note ? <form onSubmit={event => {
          event.preventDefault();
          void saveBoard({ ...board, notes: board.notes.map(row => row.id === note.id ? { ...row, text: draftNote.trim() } : row) }, 'Updated site chart note');
        }}>
          <label htmlFor="org-note-text">Note</label>
          <textarea id="org-note-text" value={draftNote} maxLength={1000} onChange={event => setDraftNote(event.target.value)} />
          <button className="btn primary" disabled={busy || draftNote.trim() === note.text}>Save note</button>
          <button type="button" className="btn danger" disabled={busy} onClick={async () => {
            if (await saveBoard({ ...board, notes: board.notes.filter(row => row.id !== note.id) }, 'Removed site chart note')) setSelected(undefined);
          }}>Delete note</button>
        </form> : <>
          <Network size={26} className="org-pane-icon"/>
          <h2>Site organisation</h2>
          <p>Select a card to view or edit a role. Leave the name blank to show a vacancy.</p>
          <hr/>
          <p>Drag from a card’s bottom dot to another card to assign a direct report.</p>
          <p>Drag cards to move them. Drag the background to pan and scroll to zoom.</p>
        </>}
      </aside>
    </div>
  </section>;
}

function SiteOrgPage(props: PageProps) {
  return <SiteTabs {...props}><SiteOrg {...props}/></SiteTabs>;
}

export default function Page() {
  return <ProjectControl view="site-org" ProjectPage={SiteOrgPage}/>;
}
