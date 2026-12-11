import { useState } from "react";
import { ApiError, revealIdentity } from "./api.js";

const MIN_REASON = 20; // the server enforces the same minimum

export default function Reveal({ session, onSignOut }) {
  const [id, setId] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  const complaintId = Number(id);
  const idOk = Number.isInteger(complaintId) && complaintId >= 1;
  const reasonOk = reason.trim().length >= MIN_REASON;

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setResult(null);
    try {
      setResult(await revealIdentity(session.token, complaintId, reason.trim()));
      setReason("");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSignOut();
        return;
      }
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const reporter = result && result.reporter;

  return (
    <>
      <div className="titlebar">
        <h1>Identity reveal</h1>
      </div>
      <p className="muted tight">
        Opening a reporter's identity is a serious step. Your reason is saved in the audit log before
        the name is shown, and it cannot be removed.
      </p>

      <section className="panel wide">
        <form onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="cid">Complaint number</label>
            <input
              id="cid"
              type="number"
              min="1"
              required
              value={id}
              onChange={(e) => setId(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="reason">Reason (at least {MIN_REASON} characters)</label>
            <textarea
              id="reason"
              rows="3"
              maxLength={500}
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <span className="hint">{reason.trim().length} / {MIN_REASON} characters</span>
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn primary" type="submit" disabled={busy || !idOk || !reasonOk}>
            {busy ? "Opening" : "Reveal and log"}
          </button>
        </form>
      </section>

      {result && (
        <section className="panel wide result" role="status">
          <h2>Complaint #{result.complaint_id}</h2>
          {reporter ? (
            <dl className="facts">
              <dt>Name</dt><dd>{reporter.name}</dd>
              <dt>Email</dt><dd>{reporter.email}</dd>
              <dt>Type</dt><dd>{reporter.user_type}</dd>
              <dt>Department</dt><dd>{reporter.department || "Not recorded"}</dd>
            </dl>
          ) : (
            <p>No reporter is saved for this complaint.</p>
          )}
          <p className="hint">This reveal was written to the audit log with your reason.</p>
        </section>
      )}
    </>
  );
}
