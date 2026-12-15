import { useCallback, useEffect, useState } from "react";
import { ApiError, decideEscalation, pendingEscalations } from "./api.js";
import { categoryName } from "./categories.js";

const PRIORITY_LABEL = { high: "High priority", medium: "Medium priority", low: "Low priority" };

function PendingRow({ item, onDecide }) {
  const [mode, setMode] = useState(null); // null, "approve" or "reject"
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const rejecting = mode === "reject";
  // The server needs a note of at least 10 characters to reject. Approving needs none.
  const canSend = !busy && (!rejecting || note.trim().length >= 10);

  async function send() {
    setBusy(true);
    setError("");
    try {
      await onDecide(item.complaint_id, mode === "approve", note.trim());
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  function close() {
    setMode(null);
    setNote("");
    setError("");
  }

  return (
    <li className={`row ${item.priority || "low"}`}>
      <div className="row-head">
        <h2 className="row-title">
          <span className="row-id">#{item.complaint_id}</span>
          {categoryName(item.category_code)}
        </h2>
        <span className="due">{new Date(item.created_at).toLocaleString()}</span>
      </div>

      <p className="row-text">{item.text}</p>

      <p className="row-meta">
        <span className="affected">{item.from_role} to {item.to_role}</span>
        <span>Level {item.level}</span>
        <span>{PRIORITY_LABEL[item.priority] || "No priority"}</span>
      </p>
      <p className="row-meta">Why it was escalated: {item.reason}</p>

      {!mode && (
        <div className="actions">
          <button className="btn primary" onClick={() => setMode("approve")}>Approve</button>
          <button className="btn" onClick={() => setMode("reject")}>Reject</button>
        </div>
      )}

      {mode && (
        <div className="note-box">
          <label htmlFor={`note-${item.complaint_id}`}>
            {rejecting ? "Reason for rejecting (at least 10 characters)" : "Note (optional)"}
          </label>
          <input
            id={`note-${item.complaint_id}`}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="actions">
            <button className="btn primary" onClick={send} disabled={!canSend}>
              {rejecting ? "Reject escalation" : "Approve escalation"}
            </button>
            <button className="btn" onClick={close} disabled={busy}>Cancel</button>
          </div>
        </div>
      )}

      {error && <p className="error" role="alert">{error}</p>}
    </li>
  );
}

export default function Approvals({ session, onSignOut }) {
  const { token } = session;
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await pendingEscalations(token);
      setItems(data.pending);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSignOut();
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

  async function handleDecide(id, approve, note) {
    try {
      await decideEscalation(token, id, approve, note);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) onSignOut();
      throw err;
    }
    setDone(`Complaint #${id} ${approve ? "approved" : "rejected"}.`);
    await load();
  }

  return (
    <>
      <div className="titlebar">
        <h1>Escalations waiting for approval</h1>
        <button className="btn" onClick={load} disabled={loading}>Refresh</button>
      </div>
      <p className="muted tight">
        A complaint reaches the Principal or the Director only after an admin approves it.
        Every decision is saved in the audit log.
      </p>

      {done && <p className="success" role="status">{done}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {loading && items.length === 0 && !error && <p className="muted">Loading escalations.</p>}
      {!loading && !error && items.length === 0 && (
        <p className="muted">Nothing is waiting for approval.</p>
      )}
      {items.length > 0 && (
        <ul className="list">
          {items.map((item) => (
            <PendingRow key={item.complaint_id} item={item} onDecide={handleDecide} />
          ))}
        </ul>
      )}
    </>
  );
}
