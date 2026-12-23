import { useState } from "react";
import { ApiError, createComplaint } from "./api.js";
import AddDetail from "./AddDetail.jsx";
import { categoryName } from "./categories.js";

const PRIORITY_LABEL = { high: "High", medium: "Medium", low: "Low" };
const MIN_TEXT = 10; // the server enforces the same minimum

export default function Report({ session, onSignOut }) {
  const [text, setText] = useState("");
  const [location, setLocation] = useState("");
  const [language, setLanguage] = useState("English");
  const [aboutRole, setAboutRole] = useState("");
  const [aboutDepartment, setAboutDepartment] = useState("");
  const [skipLevels, setSkipLevels] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  const textOk = text.trim().length >= MIN_TEXT;

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const body = { text: text.trim(), language, is_anonymous: true, skip_levels: skipLevels };
    if (location.trim()) body.location = location.trim();
    if (aboutRole.trim()) body.about_role = aboutRole.trim();
    if (aboutDepartment) body.about_department = aboutDepartment;
    try {
      setResult(await createComplaint(session.token, body));
      setText("");
      setLocation("");
      setAboutRole("");
      setAboutDepartment("");
      setSkipLevels(0);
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

  if (result) {
    const pending = result.routing === "pending";
    return (
      <section className="panel wide result" role="status">
        <h1>Complaint #{result.complaint_id} submitted</h1>
        {pending ? (
          <p className="lead">{result.message}</p>
        ) : (
          <dl className="facts">
            <dt>Assigned to</dt><dd>{result.handler_role || "Not assigned yet"}</dd>
            <dt>Category</dt><dd>{result.category_code ? categoryName(result.category_code) : "Not decided yet"}</dd>
            <dt>Priority</dt><dd>{PRIORITY_LABEL[result.priority] || result.priority}</dd>
            <dt>Deadline</dt><dd>{result.due_at ? new Date(result.due_at).toLocaleString() : "Not set"}</dd>
            {result.affected_count > 1 && (
              <>
                <dt>Same problem</dt>
                <dd>{result.affected_count} people have reported it</dd>
              </>
            )}
          </dl>
        )}
        {!pending && !result.handler_role && (
          <>
            <p className="notice">
              We could not find the right person yet. {result.clarification_question || "Please tell us a little more."}
            </p>
            <AddDetail id={result.complaint_id} token={session.token} onDone={setResult} onSignOut={onSignOut} />
          </>
        )}
        {result.handler_role && result.needs_clarification && result.clarification_question && (
          <p className="notice">The handler may ask you: {result.clarification_question}</p>
        )}
        <div className="actions">
          <a className="btn primary" href="#mine">Track my complaints</a>
          <button className="btn" onClick={() => setResult(null)}>Report another problem</button>
        </div>
      </section>
    );
  }

  return (
    <>
      <div className="titlebar"><h1>Report a problem</h1></div>
      <p className="muted tight">
        Say what is wrong and where. You can write in English, Hindi or Marathi.
      </p>
      <section className="panel wide">
        <form onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="text">What is the problem?</label>
            <textarea id="text" rows="4" maxLength={2000} required
              value={text} onChange={(e) => setText(e.target.value)} />
            <span className="hint">{text.trim().length} characters (at least {MIN_TEXT})</span>
          </div>
          <div className="field">
            <label htmlFor="location">Where is it? (optional)</label>
            <input id="location" maxLength={200} placeholder="For example: Block B library"
              value={location} onChange={(e) => setLocation(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="language">Language of your text</label>
            <select id="language" value={language} onChange={(e) => setLanguage(e.target.value)}>
              <option>English</option>
              <option>Hindi</option>
              <option>Marathi</option>
            </select>
          </div>
          <p className="notice">
            The person handling your complaint never sees your name. Only the Principal or the
            Director can open an identity, and every opening is logged with a reason.
          </p>

          <details className="more">
            <summary>More options</summary>
            <div className="field">
              <label htmlFor="about">Is this about a person? Their role (optional)</label>
              <input id="about" maxLength={100} placeholder="For example: HOD"
                value={aboutRole} onChange={(e) => setAboutRole(e.target.value)} />
              <span className="hint">
                The complaint then goes to that person's manager, never to the person.
              </span>
            </div>
            <div className="field">
              <label htmlFor="about-dept">Their department (optional)</label>
              <select id="about-dept" value={aboutDepartment} onChange={(e) => setAboutDepartment(e.target.value)}>
                <option value="">Same as mine</option>
                <option>CSE</option>
                <option>IT</option>
                <option>ENTC</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="skip">Send it higher up</label>
              <select id="skip" value={skipLevels} onChange={(e) => setSkipLevels(Number(e.target.value))}>
                <option value={0}>No, use the normal route</option>
                <option value={1}>Skip 1 level</option>
                <option value={2}>Skip 2 levels</option>
                <option value={3}>Skip 3 levels</option>
              </select>
            </div>
          </details>

          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn primary" type="submit" disabled={busy || !textOk}>
            {busy ? "Submitting. This can take a few seconds." : "Submit complaint"}
          </button>
        </form>
      </section>
    </>
  );
}
