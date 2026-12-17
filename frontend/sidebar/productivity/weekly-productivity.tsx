"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { indiaToday, overdue, shiftDay, targetWeek, weekLabel, weekStart, type MonthlyTask } from "@/lib/monthly";
import { type Workspace } from "@/lib/project";

type Assignment = { task: MonthlyTask; projectId: string; projectName: string };
type Employee = { name: string; email: string; assignments: Assignment[]; completed: number; late: number };

export function employeeProgress(workspace: Workspace, week: string, projectId: string, today: string) {
  const employees = new Map<string, Employee>();
  for (const project of workspace.projects) {
    if (project.demo || (projectId && project.id !== projectId)) continue;

    for (const task of project.monthly as MonthlyTask[]) {
      const name = task.manager?.trim() ?? "";
      const email = task.assigneeEmail?.trim().toLowerCase() ?? "";
      const named = name && name.toLowerCase() !== "unassigned";
      if ((!named && !email) || !task.month || !task.start || targetWeek(task) !== week) continue;

      const key = email ? "email:" + email : "name:" + name.toLowerCase();
      let employee = employees.get(key);
      if (!employee) {
        employee = { name: named ? name : email, email, assignments: [], completed: 0, late: 0 };
        employees.set(key, employee);
      }
      employee.assignments.push({ task, projectId: project.id, projectName: project.name });
      if (task.status === "Completed") employee.completed += 1;
      else if (overdue(task, today)) employee.late += 1;
    }
  }
  return [...employees.entries()].sort(([, a], [, b]) => a.name.localeCompare(b.name) || a.email.localeCompare(b.email));
}

export default function WeeklyProductivity({ workspace }: { workspace: Workspace }) {
  const today = indiaToday();
  const [week, setWeek] = useState(() => weekStart(indiaToday()));
  const [projectId, setProjectId] = useState("");
  const [search, setSearch] = useState("");
  const employees = useMemo(() => employeeProgress(workspace, week, projectId, today), [workspace, week, projectId, today]);
  const query = search.trim().toLowerCase();
  const shown = employees.filter(([, person]) => person.name.toLowerCase().includes(query) || person.email.includes(query));

  return <section className="surface productivity-weekly" aria-labelledby="weekly-productivity-title">
    <h2 id="weekly-productivity-title">Employee productivity</h2>
    <p>Completed tasks divided by tasks assigned in the selected week. Progress updates from Weekly Targets.</p>
    <div className="productivity-weekly-filters">
      <button type="button" className="btn" onClick={() => setWeek(value => shiftDay(value, -7))}>Previous week</button>
      <label>Week of <input type="date" value={week} onChange={event => { if (event.target.value) setWeek(weekStart(event.target.value)); }} /></label>
      <button type="button" className="btn" onClick={() => setWeek(value => shiftDay(value, 7))}>Next week</button>
      <label>Project <select value={projectId} onChange={event => setProjectId(event.target.value)}>
        <option value="">All projects</option>
        {workspace.projects.filter(project => !project.demo).map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
      </select></label>
      <label>Employee <input type="search" placeholder="Name or email" value={search} onChange={event => setSearch(event.target.value)} /></label>
    </div>
    <p>{weekLabel(week)}</p>
    {shown.length ? <div className="productivity-weekly-scroll">
      <table className="productivity-members" aria-label="Weekly productivity by employee">
        <thead><tr><th scope="col">Employee</th><th scope="col">Assigned</th><th scope="col">Completed</th>
          <th scope="col">Pending</th><th scope="col">Overdue today</th><th scope="col">Completion rate</th></tr></thead>
        <tbody>{shown.map(([key, person]) => {
          const count = person.assignments.length;
          return <tr key={key}>
            <th scope="row"><details>
              <summary>{person.name}{person.email && person.email !== person.name && <small>{person.email}</small>}</summary>
              <ul>{person.assignments.map(({ task, projectId: id, projectName }) => <li key={id + ":" + task.id}>
                <Link href={"/weekly-targets?" + new URLSearchParams({ project: id, week })}>{task.name}</Link>
                <small>{projectName} · {task.status}</small>
              </li>)}</ul>
            </details></th>
            <td>{count}</td><td>{person.completed}</td><td>{count - person.completed}</td>
            <td>{person.late}</td><td>{Math.round(person.completed / count * 100)}%</td>
          </tr>;
        })}</tbody>
      </table>
    </div> : <p>{query ? "No employees match your search." : "No assigned targets for this week and project."}</p>}
  </section>;
}
