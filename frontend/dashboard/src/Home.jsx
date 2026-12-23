import { useEffect, useState } from "react";
import { publicLeadership, publicRouting, publicStats } from "./api.js";
import { categoryName, CATEGORY_INFO, deadlineText } from "./categories.js";

const TRAIL = ["Submitted", "Assigned", "In progress", "Resolved", "Closed"];

const FAQ = [
  {
    q: "Can the person handling my complaint see my name?",
    a: "No. The handler sees the text, the place and the priority, never who reported it. Only the Principal or the Director can open a reporter's identity, never for a complaint about themselves or about someone they report to. The reason is saved in a log that cannot be edited.",
  },
  {
    q: "What if my complaint is about the person who would normally handle it?",
    a: "A complaint about a person always goes to that person's manager, never to the person. The people who report to that person cannot read it, approve it or assign it either. If the manager is also the reporter, it goes one level higher.",
  },
  {
    q: "What if many students report the same problem?",
    a: "The reports are joined into one. The handler sees how many people are affected, so a problem reported by many is not treated as a small one.",
  },
  {
    q: "Who closes a complaint?",
    a: "You do. The handler can only mark it as fixed. If you say it is not fixed, the complaint is reopened.",
  },
  {
    q: "Which languages can I write in?",
    a: "English, Hindi or Marathi.",
  },
  {
    q: "Is this a real college system?",
    a: "No. This is a demo with sample data. The names, complaints and numbers are not real.",
  },
];

// Loads one thing from the server. Returns { data, error, loading }.
function useLoad(fn) {
  const [state, setState] = useState({ data: null, error: "", loading: true });
  useEffect(() => {
    let alive = true;
    fn()
      .then((data) => alive && setState({ data, error: "", loading: false }))
      .catch((err) => alive && setState({ data: null, error: err.message, loading: false }));
    return () => {
      alive = false;
    };
  }, [fn]);
  return state;
}

const initial = (name) => (name || "?").replace(/^Demo\s+/i, "").trim().charAt(0).toUpperCase();
// A move to the Principal or the Director needs an admin's approval.
const needsApproval = (role) => role === "Principal" || role === "Director";
const withStar = (role) => (needsApproval(role) ? `${role} *` : role);

function LiveNumbers() {
  const { data, error, loading } = useLoad(publicStats);
  const shown = data ? data.categories.slice(0, 4) : [];
  return (
    <section className="section">
      <h2>Live numbers</h2>
      <p className="sub">
        A category is shown only when it has at least {data ? data.minimum_shown : 5} complaints, so a
        small number can never point to one person.
      </p>
      {loading && <p className="muted tight">Loading numbers.</p>}
      {error && <p className="error" role="alert">Could not load the numbers: {error}</p>}
      {data && shown.length === 0 && (
        <p className="empty-box">
          No category has enough complaints to be shown yet. Numbers appear here as more problems are reported.
        </p>
      )}
      {shown.length > 0 && (
        <div className="stats stats-home">
          {shown.map((c) => (
            <div className="stat" key={c.category_code}>
              <b>{c.total}</b>
              <span>{categoryName(c.category_code)} · resolved {c.resolved}</span>
            </div>
          ))}
        </div>
      )}
      {data && shown.length > 0 && <p className="hint"><a href="#stats">See all public numbers</a></p>}
    </section>
  );
}

function WhoHandlesWhat() {
  const { data, error, loading } = useLoad(publicRouting);
  return (
    <section className="section">
      <h2>Who handles what</h2>
      <p className="sub">
        Each kind of problem has a first person, a deadline, and a path upwards. A complaint about a
        person goes to that person's manager instead.
      </p>
      {loading && <p className="muted tight">Loading.</p>}
      {error && <p className="error" role="alert">Could not load this table: {error}</p>}
      {data && (
        <div className="table-wrap">
          <table className="table route-table">
            <thead>
              <tr>
                <th scope="col">Problem</th>
                <th scope="col">First handled by</th>
                <th scope="col">Deadline</th>
                <th scope="col">If not solved, next</th>
              </tr>
            </thead>
            <tbody>
              {data.categories.map((c) => {
                const info = CATEGORY_INFO[c.category_code];
                const chain = [...new Set([c.escalation_1, c.escalation_2].filter(Boolean))].map(withStar);
                return (
                  <tr key={c.category_code}>
                    <th scope="row">
                      {categoryName(c.category_code)}
                      {info && <span className="cell-note">{info.about}</span>}
                    </th>
                    <td>{c.first_handler_role}</td>
                    <td>{deadlineText(c.deadline_hours)}</td>
                    <td>{chain.length ? chain.join(", then ") : "Not set"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="hint">* A move to the Principal or the Director needs an admin's approval.</p>
    </section>
  );
}

function Leadership() {
  const { data, error, loading } = useLoad(publicLeadership);
  return (
    <section className="section">
      <h2>Leadership</h2>
      <p className="sub">The people at the top of the chain, and the heads of department. Demo names.</p>
      {loading && <p className="muted tight">Loading.</p>}
      {error && <p className="error" role="alert">Could not load the list: {error}</p>}
      {data && (
        <ul className="people">
          {data.people.map((p) => (
            <li className="person" key={`${p.role}-${p.department}`}>
              <span className="avatar-lg" aria-hidden="true">{initial(p.name)}</span>
              <span className="person-text">
                <span className="person-name">{p.name}</span>
                <span className="person-role">
                  {p.role === "HOD" ? `Head of department, ${p.department}` : p.role}
                </span>
                {p.role !== "HOD" && <span className="person-dept">{p.department}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function Home() {
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <h1>Report a campus problem. Watch it get fixed.</h1>
          <p className="lead">
            CampusFix sends each complaint to the right person, joins the same problem reported by many
            people, sets a deadline, and closes it only when you confirm the fix.
          </p>
          <div className="actions">
            <a className="btn primary" href="#signup">Create profile</a>
            <a className="btn" href="#login">Sign in</a>
            <a className="btn" href="#stats">See public numbers</a>
          </div>
        </div>

        <div className="hero-trail">
          <p className="trail-title">Example: how one complaint moves</p>
          <ol className="steps" aria-label="Example progress">
            {TRAIL.map((label, i) => (
              <li key={label} className={i < 2 ? "done" : i === 2 ? "done current" : ""}>
                {label}
              </li>
            ))}
          </ol>
          <p className="trail-note">You can see every step. Only you can close your complaint.</p>
        </div>
      </section>

      <section className="section">
        <h2>Why CampusFix</h2>
        <p className="sub">
          Complaints on campus often get lost, go to the wrong person, or never come back to the one who
          reported them. CampusFix fixes three things: the complaint reaches the right person, nobody
          handles a complaint about themselves, and you can always see where it is.
        </p>
      </section>

      <ol className="how">
        <li>
          <h2>1. You report</h2>
          <p>Write the problem in English, Hindi or Marathi. Your name is never shown to the handler.</p>
        </li>
        <li>
          <h2>2. It reaches the right person</h2>
          <p>The complaint goes to the manager of the person it is about, never to that person.</p>
        </li>
        <li>
          <h2>3. It has a deadline</h2>
          <p>Each category has a deadline. Many reports of one problem are counted together.</p>
        </li>
        <li>
          <h2>4. You confirm the fix</h2>
          <p>A complaint is closed only when you say it is fixed. If not, it is reopened.</p>
        </li>
      </ol>

      <LiveNumbers />
      <WhoHandlesWhat />
      <Leadership />

      <section className="section split">
        <div className="card promise">
          <h2>Our privacy promise</h2>
          <ul>
            <li>The handler never sees who reported a complaint.</li>
            <li>Only the Principal or the Director can open an identity, and must write a reason first.</li>
            <li>Every opening is saved in a log that cannot be changed.</li>
            <li>A complaint is hidden from the person it is about and from everyone who reports to that person.</li>
          </ul>
        </div>
        <div className="card limits">
          <h2>What we cannot promise</h2>
          <ul>
            <li>Software cannot fully hide a reporter. In a small department, the words of a complaint can point to one person.</li>
            <li>Serious cases, such as harassment, must also go to the official grievance cell of the college.</li>
            <li>At the very top, software cannot stop bias. Nobody inside CampusFix is above the Director, so a complaint about the Director has no reviewer here. If you doubt the system, go to the college grievance cell or the university.</li>
            <li>Automatic deadline checks and email alerts are planned, not built yet.</li>
          </ul>
        </div>
      </section>

      <section className="section">
        <h2>Questions</h2>
        <div className="faq">
          {FAQ.map((f) => (
            <details key={f.q}>
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <p className="hint demo-note">This is a demo with sample data. It is not in use at any college.</p>
    </>
  );
}
