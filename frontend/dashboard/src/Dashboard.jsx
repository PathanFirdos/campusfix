import { useCallback, useEffect, useState } from "react";
import { ApiError, changeStatus, listComplaints } from "./api.js";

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
    <li className={`row ${item.priority || "low"}`}>
      <div className="row-head">
        <h2 className="row-title">
          <span className="row-id">#{item.id}</span>
          {item.category_code}
        </h2>
        {due && <span className={due.late ? "due late" : "due"}>{due.text}</span>}
      </div>

      <p className="row-text">{item.text}</p>

      <p className="row-meta">
        <span>{STATUS_LABEL[item.status] || item.status}</span>
        <span>{PRIORITY_LABEL[item.priority] || "No priority"}</span>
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

export default function Dashboard({ session, onSignOut, nav }) {
  const { token, user } = session;
  const [filter, setFilter] = useState("open");
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await listComplaints(token, filter);
      setItems(data.complaints);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSignOut(); // the 8-hour token expired
        return;
      }
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [token, filter, onSignOut]);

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

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-inner">
          <span className="brand">CampusFix</span>
          {nav}
          <div className="who">
            <span>{user.name}</span>
            <span className="role">{ROLE_LABEL[user.access_role]}</span>
            <button className="btn" onClick={onSignOut}>Sign out</button>
          </div>
        </div>
      </header>

      <main className="content">
        <div className="titlebar">
          <h1>Assigned complaints</h1>
          <button className="btn" onClick={load} disabled={loading}>Refresh</button>
        </div>

        <nav className="filters" aria-label="Filter by status">
          {FILTERS.map((f) => (
            <button
              key={f.value || "all"}
              className={f.value === filter ? "filter active" : "filter"}
              aria-pressed={f.value === filter}
              onClick={() => { setFilter(f.value); setItems([]); }}
            >
              {f.label}
            </button>
          ))}
        </nav>

        {error && <p className="error" role="alert">{error}</p>}
        {loading && items.length === 0 && !error && <p className="muted">Loading complaints.</p>}
        {!loading && !error && items.length === 0 && (
          <p className="muted">No complaints in this list.</p>
        )}
        {items.length > 0 && (
          <ul className="list">
            {items.map((item) => (
              <ComplaintRow key={item.id} item={item} onChange={handleChange} />
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
