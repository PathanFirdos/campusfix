import { useState } from "react";
import { ApiError, addDetail } from "./api.js";

// The student answers the question. The server adds the answer and routes the complaint again.
export default function AddDetail({ id, token, onDone, onSignOut }) {
  const [detail, setDetail] = useState("");
  const [role, setRole] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const data = await addDetail(token, id, detail.trim(), role.trim());
      setDetail("");
      setRole("");
      onDone(data);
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

  return (
    <form className="note-box" onSubmit={submit}>
      <label htmlFor={`d-${id}`}>What else can you tell us?</label>
      <textarea id={`d-${id}`} rows="3" maxLength={500} required
        value={detail} onChange={(e) => setDetail(e.target.value)} />
      <label htmlFor={`r-${id}`}>Role of the person it is about (optional)</label>
      <input id={`r-${id}`} maxLength={100} placeholder="For example: Scholarship clerk"
        value={role} onChange={(e) => setRole(e.target.value)} />
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button className="btn primary" type="submit" disabled={busy || detail.trim().length < 5}>
          {busy ? "Checking" : "Send and find the right person"}
        </button>
      </div>
    </form>
  );
}
