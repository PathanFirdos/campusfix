import { useCallback, useEffect, useState } from "react";
import { ApiError, changeStatus, listComplaints } from "./api.js";
import { categoryName } from "./categories.js";

const FILTERS = [
  { value: "open", label: "Open" },
  { value: "in_progress", label: "In progress" },
  { value: "reopened", label: "Reopened" },
  { value: "resolved", label: "Resolved" },
  { value: "escalation_pending_approval", label: "Waiting for approval" },
  { value: "closed", label: "Closed" },
  { value: "", label: "All" },
];

const STATUS_LABEL = {
  open: "Open",
  in_progress: "In progress",
  reopened: "Reopened",
  resolved: "Resolved",
  closed: "Closed",
  escalation_pending_approval: "Waiting for approval",
};

// The one action a handler can take from each status. A handler cannot close a complaint:
// only the reporter's confirmation closes it.
const NEXT = {
  open: { status: "in_progress", label: "Start work" },
  reopened: { status: "in_progress", label: "Start work" },
  in_progress: { status: "resolved", label: "Mark resolved" },
};

const WAITING = {
  resolved: "Waiting for the reporter to confirm the fix.",
  escalation_pending_approval: "Waiting for an admin to approve the escalation.",
  closed: "Closed by the reporter.",
};

const ROLE_LABEL = { handler: "Handler", admin: "Admin", super_admin: "Super admin" };
const PRIORITY_LABEL = { high: "High priority", medium: "Medium priority", low: "Low priority" };

function dueInfo(dueAt, status) {
  if (!dueAt || status === "resolved" || status === "closed") return null;
  const diffMs = new Date(dueAt).getTime() - Date.now();
  const hours = Math.round(Math.abs(diffMs) / 36e5);
  let span;
  if (hours < 1) span = "under 1 hour";
  else if (hours >= 48) span = `${Math.round(hours / 24)} days`;
  else span = `${hours} h`;
  return diffMs < 0
    ? { text: `Overdue by ${span}`, late: true }
    : { text: `Due in ${span}`, late: false };
}

function ComplaintRow({ item, onChange }) {
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const next = NEXT[item.status];
  const due = dueInfo(item.due_at, item.status);

  async function save() {
    setBusy(true);
    setError("");
    try {
      await onChange(item.id, next.status, note.trim());
      setEditing(false);
      setNote("");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className={`row ${item.priority || "low"} st-${item.status}`}>
      <div className="row-head">
        <h2 className="row-title">
          <span className="row-id">#{item.id}</span>
          {categoryName(item.category_code)}
        </h2>
        {due && <span className={due.late ? "due late" : "due"}>{due.text}</span>}
      </div>

      <p className="row-text">{item.text}</p>

      <p className="row-meta">
        <span className={`badge s-${item.status}`}>{STATUS_LABEL[item.status] || item.status}</span>
        <span className={`prio p-${item.priority || "none"}`}>{PRIORITY_LABEL[item.priority] || "No priority"}</span>
        {item.location && <span>{item.location}</span>}
        {item.department && <span>{item.department} department</span>}
        {item.affected_count > 1 && <span className="affected">{item.affected_count} people affected</span>}
        {item.is_anonymous && <span>Anonymous reporter</span>}
      </p>

      {next && !editing && (
        <div className="actions">
          <button className="btn primary" onClick={() => setEditing(true)}>{next.label}</button>
        </div>
      )}

      {next && editing && (
        <div className="note-box">
          <label htmlFor={`note-${item.id}`}>Note (optional)</label>
          <input
            id={`note-${item.id}`}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="actions">
            <button className="btn primary" onClick={save} disabled={busy}>{next.label}</button>
            <button
              className="btn"
              onClick={() => { setEditing(false); setError(""); }}
              disabled={busy}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {!next && WAITING[item.status] && <p className="waiting">{WAITING[item.status]}</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </li>
  );
}

export default function Dashboard({ session, onSignOut }) {
  const { token } = session;
  const [filter, setFilter] = useState("open");
  const [query, setQuery] = useState("");
  const [all, setAll] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // One request loads the list (the server sends at most 50). The tabs and counts work on it.
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await listComplaints(token, "");
      setAll(data.complaints);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSignOut(); // the 8-hour token expired
        return;
      }
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [token, onSignOut]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleChange(id, status, note) {
    try {
      await changeStatus(token, id, status, note);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) onSignOut();
      throw err;
    }
    await load();
  }

  const count = (...statuses) => all.filter((i) => statuses.includes(i.status)).length;
  const overdue = all.filter(
    (i) => i.due_at && !["resolved", "closed"].includes(i.status) && new Date(i.due_at).getTime() < Date.now()
  ).length;
  const byStatus = filter ? all.filter((i) => i.status === filter) : all;
  // Search works on the 50 complaints already loaded: number, text, category name, place, department.
  const needle = query.trim().toLowerCase();
  const items = needle
    ? byStatus.filter((i) =>
        [`#${i.id}`, i.text, categoryName(i.category_code), i.category_code, i.location, i.department]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(needle))
      )
    : byStatus;

  return (
    <>
      <div className="titlebar">
        <h1>Assigned complaints</h1>
        <button className="btn" onClick={load} disabled={loading}>Refresh</button>
      </div>

      <div className="stats">
        <div className="stat"><b>{count("open", "reopened")}</b><span>Need action</span></div>
        <div className="stat"><b>{count("in_progress")}</b><span>In progress</span></div>
        <div className={overdue > 0 ? "stat alert" : "stat"}><b>{overdue}</b><span>Overdue</span></div>
        <div className="stat"><b>{count("escalation_pending_approval")}</b><span>Waiting for approval</span></div>
      </div>

      <nav className="filters" aria-label="Filter by status">
        {FILTERS.map((f) => (
          <button
            key={f.value || "all"}
            className={f.value === filter ? "filter active" : "filter"}
            aria-pressed={f.value === filter}
            onClick={() => setFilter(f.value)}
          >
            {f.label}
          </button>
        ))}
      </nav>

      <div className="search">
        <label htmlFor="search" className="sr-only">Search complaints</label>
        <input
          id="search"
          type="search"
          placeholder="Search by number, words, place or category"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {error && <p className="error" role="alert">{error}</p>}
      {loading && all.length === 0 && !error && <p className="muted">Loading complaints.</p>}
      {!loading && !error && items.length === 0 && (
        <p className="muted">{needle ? "No complaint in this list matches your search." : "No complaints in this list."}</p>
      )}
      {items.length > 0 && (
        <ul className="list">
          {items.map((item) => (
            <ComplaintRow key={item.id} item={item} onChange={handleChange} />
          ))}
        </ul>
      )}
    </>
  );
}
