import { useCallback, useEffect, useState } from "react";
import { ApiError, assignComplaint, orgRoles, unassignedComplaints } from "./api.js";
import { categoryName } from "./categories.js";

function UnassignedRow({ item, people, onAssign }) {
  const [orgId, setOrgId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function assign() {
    setBusy(true);
    setError("");
    try {
      await onAssign(item.id, Number(orgId));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <li className={`row ${item.priority || "low"}`}>
      <div className="row-head">
        <h2 className="row-title">
          <span className="row-id">#{item.id}</span>
          {item.category_code ? categoryName(item.category_code) : "Not sorted yet"}
        </h2>
        <span className="due">{new Date(item.created_at).toLocaleString()}</span>
      </div>
      <p className="row-text">{item.text}</p>
      <div className="note-box">
        <label htmlFor={`a-${item.id}`}>Assign to</label>
        <select id={`a-${item.id}`} value={orgId} onChange={(e) => setOrgId(e.target.value)}>
          <option value="">Choose a person</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>{p.role}{p.name ? `, ${p.name}` : ""}</option>
          ))}
        </select>
        <div className="actions">
          <button className="btn primary" onClick={assign} disabled={busy || !orgId}>Assign</button>
        </div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </li>
  );
}

export default function Unassigned({ session, onSignOut }) {
  const { token } = session;
  const [items, setItems] = useState([]);
  const [people, setPeople] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [list, org] = await Promise.all([unassignedComplaints(token), orgRoles(token)]);
      setItems(list.complaints);
      setPeople(org.people);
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

  async function handleAssign(id, orgId) {
    try {
      const out = await assignComplaint(token, id, orgId);
      setDone(`Complaint #${id} assigned to ${out.handler_role}.`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) onSignOut();
      throw err;
    }
    await load();
  }

  return (
    <>
      <div className="titlebar">
        <h1>Unassigned complaints</h1>
        <button className="btn" onClick={load} disabled={loading}>Refresh</button>
      </div>
      <p className="muted tight">
        These complaints have no handler yet, for example when the AI could not tell who the complaint
        is about. The reporter may still add a detail. Every assignment is saved in the audit log.
      </p>
      {done && <p className="success" role="status">{done}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {loading && items.length === 0 && !error && <p className="muted">Loading complaints.</p>}
      {!loading && !error && items.length === 0 && <p className="muted">Every complaint has a handler.</p>}
      {items.length > 0 && (
        <ul className="list">
          {items.map((item) => (
            <UnassignedRow key={item.id} item={item} people={people} onAssign={handleAssign} />
          ))}
        </ul>
      )}
    </>
  );
}
