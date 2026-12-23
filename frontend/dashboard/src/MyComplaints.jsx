import { useCallback, useEffect, useState } from "react";
import { ApiError, cancelComplaint, confirmFix, myComplaints } from "./api.js";
import AddDetail from "./AddDetail.jsx";
import { categoryName } from "./categories.js";

const STATUS_LABEL = {
  open: "Submitted",
  in_progress: "In progress",
  reopened: "Reopened",
  resolved: "Fixed, please confirm",
  closed: "Closed",
  escalation_pending_approval: "Escalated, waiting for approval",
  cancelled: "Cancelled",
};
const STEPS = ["Submitted", "Assigned", "In progress", "Resolved", "Closed"];

// How far along is the complaint? Returns the index of the current step.
function stepIndex(c) {
  if (c.status === "closed") return 4;
  if (c.status === "resolved") return 3;
  if (c.status === "in_progress" || c.status === "escalation_pending_approval") return 2;
  return c.handler_role ? 1 : 0; // open or reopened
}

function Steps({ current }) {
  return (
    <ol className="steps" aria-label="Progress">
      {STEPS.map((label, i) => (
        <li key={label} className={i < current ? "done" : i === current ? "done current" : ""}>
          {label}
        </li>
      ))}
    </ol>
  );
}

function Confirm({ id, onDone }) {
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function send(fixed) {
    setBusy(true);
    setError("");
    try {
      await onDone(id, fixed, note.trim());
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  if (!asking) {
    return (
      <div className="actions">
        <button className="btn primary" onClick={() => send(true)} disabled={busy}>Yes, it is fixed</button>
        <button className="btn" onClick={() => setAsking(true)}>No, still a problem</button>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    );
  }
  return (
    <div className="note-box">
      <label htmlFor={`n-${id}`}>What is still wrong? (optional)</label>
      <input id={`n-${id}`} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="actions">
        <button className="btn primary" onClick={() => send(false)} disabled={busy}>Reopen complaint</button>
        <button className="btn" onClick={() => setAsking(false)} disabled={busy}>Cancel</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}

function Cancel({ id, onCancel }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function send() {
    setBusy(true);
    setError("");
    try {
      await onCancel(id);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="actions">
      {asking ? (
        <>
          <span>Cancel this complaint? This cannot be undone.</span>
          <button className="btn primary" onClick={send} disabled={busy}>Yes, cancel it</button>
          <button className="btn" onClick={() => setAsking(false)} disabled={busy}>Keep it</button>
        </>
      ) : (
        <button className="btn" onClick={() => setAsking(true)}>Cancel complaint</button>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}

function dueText(c) {
  if (!c.due_at || ["resolved", "closed", "cancelled"].includes(c.status)) return null;
  const late = new Date(c.due_at).getTime() < Date.now();
  const when = new Date(c.due_at).toLocaleString();
  return { text: late ? `Deadline passed: ${when}` : `Deadline: ${when}`, late };
}

export default function MyComplaints({ session, onSignOut }) {
  const { token } = session;
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setItems((await myComplaints(token)).complaints);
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

  async function handleConfirm(id, fixed, note) {
    try {
      await confirmFix(token, id, fixed, note);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) onSignOut();
      throw err;
    }
    await load();
  }

  async function handleCancel(id) {
    try {
      await cancelComplaint(token, id);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) onSignOut();
      throw err;
    }
    await load();
  }

  return (
    <>
      <div className="titlebar">
        <h1>My complaints</h1>
        <button className="btn" onClick={load} disabled={loading}>Refresh</button>
      </div>

      {error && <p className="error" role="alert">{error}</p>}
      {loading && items.length === 0 && !error && <p className="muted">Loading your complaints.</p>}
      {!loading && !error && items.length === 0 && (
        <p className="muted">
          You have not reported anything yet. <a href="#report">Report a problem</a>
        </p>
      )}

      {items.length > 0 && (
        <ul className="list">
          {items.map((c) => {
            const due = dueText(c);
            // sorted into a category, but the AI found no handler: the reporter can add a detail
            const needsDetail = c.category_code && !c.handler_role && c.status === "open";
            return (
              <li key={c.id} className={`row ${c.priority || "low"} st-${c.status}`}>
                <div className="row-head">
                  <h2 className="row-title">
                    <span className="row-id">#{c.id}</span>
                    {c.category_code ? categoryName(c.category_code) : "Being sorted"}
                  </h2>
                  <span className={`badge s-${c.status}`}>{STATUS_LABEL[c.status] || c.status}</span>
                </div>
                <p className="row-meta">
                  <span>Assigned to: {c.handler_role || (needsDetail ? "waiting for your answer" : "being assigned")}</span>
                  <span>Reported {new Date(c.created_at).toLocaleDateString()}</span>
                  {c.is_anonymous && <span>Anonymous</span>}
                  {due && <span className={due.late ? "late-text" : ""}>{due.text}</span>}
                </p>
                {c.status !== "cancelled" && <Steps current={stepIndex(c)} />}
                {c.status === "open" && <Cancel id={c.id} onCancel={handleCancel} />}
                {c.status === "reopened" && (
                  <p className="waiting">You said it was not fixed. The handler has been asked to look again.</p>
                )}
                {needsDetail && (
                  <>
                    <p className="waiting">We could not find the right person yet. Tell us a little more and we will try again.</p>
                    <AddDetail id={c.id} token={token} onDone={load} onSignOut={onSignOut} />
                  </>
                )}
                {c.status === "resolved" && <Confirm id={c.id} onDone={handleConfirm} />}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
