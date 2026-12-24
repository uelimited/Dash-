"use client";

import { useId, useMemo, useState } from "react";
import { shiftDay, targetCategories, weeklyTargetCategory, type MonthlyTask } from "@/lib/monthly";
import { dateLabel } from "@/lib/project";
import { validRegisterDate } from "@/lib/register-date-targets";

const dateTick = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const dayNumber = (date: string) => Date.parse(date + "T00:00:00Z") / 86400000;
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const employeeKey = (task: MonthlyTask) => task.assigneeEmail?.trim().toLowerCase() || task.manager?.trim() || "Unassigned";

function completionDate(task: MonthlyTask) {
  if (task.status !== "Completed") return undefined;
  const event = task.events?.findLast(entry => entry.kind === "Completion approved" || entry.kind === "Completed by checkbox");
  if (!event) return undefined;
  const instant = new Date(event.date);
  return Number.isNaN(instant.getTime()) ? undefined : instant.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

export default function PlannedProgress({ tasks, week, today }: { tasks: readonly MonthlyTask[]; week: string; today: string }) {
  const titleId = useId();
  const [category, setCategory] = useState("");
  const [employee, setEmployee] = useState("");
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [scope, setScope] = useState<"week" | "project" | "today">("today");
  const lastDay = shiftDay(week, 6);
  const scopeTasks = useMemo(() => tasks.filter(task => validRegisterDate(task.due) &&
    (scope === "week" ? task.due >= week && task.due <= lastDay : scope === "project" || task.due <= today)
  ), [tasks, scope, week, lastDay, today]);
  const employees = useMemo(() => [...new Map(scopeTasks.map(task => {
    const key = employeeKey(task);
    const email = task.assigneeEmail?.trim();
    return [key, email && task.manager ? task.manager + " · " + email : task.manager?.trim() || email || "Unassigned"] as const;
  }))].sort(([, a], [, b]) => a.localeCompare(b)), [scopeTasks]);
  const selectedEmployee = employees.some(([key]) => key === employee) ? employee : "";
  const rows = useMemo(() => scopeTasks.filter(task =>
    (!category || weeklyTargetCategory(task.category) === category) &&
    (!selectedEmployee || employeeKey(task) === selectedEmployee)
  ).map(task => ({ task, finished: completionDate(task) })), [scopeTasks, category, selectedEmployee]);

  const dueRows = rows.filter(({ task }) => task.due <= today);
  const completedDue = dueRows.filter(({ task, finished }) => task.status === "Completed" && (!finished || finished <= today)).length;
  const undated = rows.filter(({ task, finished }) => task.status === "Completed" && !finished).length;
  const sortedDue = rows.map(({ task }) => task.due).sort();
  const sortedDone = rows.flatMap(({ finished }) => finished && finished <= today ? [finished] : []).sort();
  const start = scope === "week" ? week : [sortedDue[0], sortedDone[0], today].filter(Boolean).sort()[0];
  const end = scope === "week" ? lastDay : scope === "today" ? today : [sortedDue.at(-1), today].filter(Boolean).sort().at(-1)!;
  const span = dayNumber(end) - dayNumber(start);
  const steps = Math.min(6, span);
  const dates = Array.from({length:steps+1}, (_, index) => shiftDay(start, steps ? Math.round(index * span / steps) : 0));
  const lastActual = today < end ? today : end;
  const actualDates = lastActual < start ? [] : [...new Set([...dates.filter(day => day <= lastActual), lastActual])];
  const series = dates.map(day => ({
    day,
    planned: rows.filter(({ task }) => task.due <= day).length,
    completed: sortedDone.filter(date => date <= day).length,
  }));
  const plotHeight = 136;
  const maxValue = Math.max(1, rows.length);
  const x = (date: string) => span ? 12 + (dayNumber(date) - dayNumber(start)) * 456 / span : 240;
  const y = (value: number) => 8 + plotHeight * (1 - value / maxValue);
  const plannedPoints = series.map(({day, planned}) => `${x(day)},${y(planned)}`).join(" ");
  const actual = actualDates.map(day => ({day, completed: sortedDone.filter(date => date <= day).length}));
  const actualPoints = actual.map(({day, completed}) => `${x(day)},${y(completed)}`).join(" ");
  const activeDay = dates.includes(selectedDay ?? "") ? selectedDay : null;
  const previousDay = activeDay && dates[dates.indexOf(activeDay) - 1];
  const inPeriod = (date: string) => !!activeDay && date <= activeDay && (previousDay ? date > previousDay : date === activeDay);
  const dailyRows = activeDay ? rows.filter(({ task, finished }) => inPeriod(task.due) || (finished && inPeriod(finished))) : [];

  return <section className="surface weekly-progress" aria-labelledby={titleId}>
    <header className="weekly-progress-header">
      <div><h2 id={titleId}>Planned vs. completed</h2><p>{scope === "week" ? "Tasks due in the selected week" : scope === "project" ? "All dated tasks in this project" : "Project tasks due through today"}</p></div>
      <div className="weekly-progress-filters">
        <label>Period <select value={scope} onChange={event => {
          setScope(event.target.value as typeof scope);
          setSelectedDay(null);
        }}>
          <option value="today">Till today</option>
          <option value="project">Full project plan</option>
          <option value="week">Selected week</option>
        </select></label>
        <label>Category <select value={category} onChange={event => setCategory(event.target.value)}>
          <option value="">All categories</option>
          {targetCategories.map(name => <option key={name}>{name}</option>)}
        </select></label>
        <label>Employee <select value={selectedEmployee} onChange={event => setEmployee(event.target.value)}>
          <option value="">All employees</option>
          {employees.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select></label>
      </div>
    </header>

    <dl className="weekly-progress-totals">
      <div><dt>{scope === "week" ? "Planned this week" : scope === "project" ? "Planned for project" : "Planned through today"}</dt><dd>{rows.length}</dd></div>
      <div><dt>Due by today</dt><dd>{dueRows.length}</dd></div>
      <div><dt>Due tasks completed</dt><dd>{completedDue}</dd></div>
      <div><dt>Due tasks still open</dt><dd>{dueRows.length - completedDue}</dd></div>
    </dl>

    {rows.length ? <>
      <div className="weekly-progress-legend"><span>Planned by due date</span><span>Completed by recorded date</span></div>
      <div className="weekly-progress-chart">
        <svg viewBox="0 0 480 152" preserveAspectRatio="none" aria-hidden="true">
          {[0, .5, 1].map(ratio => <line key={ratio} x1="12" x2="468" y1={y(maxValue * ratio)} y2={y(maxValue * ratio)} className="weekly-progress-gridline" />)}
          <polyline points={plannedPoints} className="weekly-progress-planned" />
          {actual.length > 1 && <polyline points={actualPoints} className="weekly-progress-completed" />}
          {actual.map(point => <circle key={point.day} cx={x(point.day)} cy={y(point.completed)} r={3} className="weekly-progress-point" />)}
        </svg>
        <div className="weekly-progress-days">{series.map((point, index) =>
          <button type="button" key={point.day} aria-pressed={activeDay === point.day}
            aria-label={`${dateLabel(point.day)}: ${point.planned} planned, ${point.day <= today ? point.completed + " completed with recorded dates" : "completion not yet available"}`}
            onClick={() => setSelectedDay(activeDay === point.day ? null : point.day)}>
            {scope === "week" ? <><strong>{weekdays[index]}</strong><span>{Number(point.day.slice(-2))}</span></> : <strong>{dateTick.format(new Date(point.day + "T00:00:00Z"))}</strong>}
          </button>
        )}</div>
      </div>
      {undated > 0 && <p className="weekly-progress-note">{undated} completed {undated === 1 ? "task has" : "tasks have"} no recorded completion date. Those tasks appear in the totals when due and are omitted from the line.</p>}
      {activeDay && <div className="weekly-progress-day-detail">
        <h3>{scope !== "week" && previousDay ? dateLabel(shiftDay(previousDay, 1)) + " – " + dateLabel(activeDay) : dateLabel(activeDay)}</h3>
        {dailyRows.length ? <ul>{dailyRows.map(({ task, finished }) => <li key={task.id}>
          <span>{task.name}</span><small>{inPeriod(task.due) && finished && inPeriod(finished) ? "Due and completed" : finished && inPeriod(finished) ? "Completed" : "Due"}</small>
        </li>)}</ul> : <p>No tasks due or recorded as completed on this day.</p>}
      </div>}
    </> : <p className="weekly-progress-note">No dated tasks match these filters.</p>}
  </section>;
}
