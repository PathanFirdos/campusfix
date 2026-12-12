const TRAIL = ["Submitted", "Assigned", "In progress", "Resolved", "Closed"];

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
            <a className="btn primary" href="#login">Sign in to report a problem</a>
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

      <ol className="how">
        <li>
          <h2>1. You report</h2>
          <p>Write the problem in English, Hindi or Marathi. You can report anonymously.</p>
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

      <p className="hint">This is a demo with sample data. It is not in use at any college.</p>
    </>
  );
}
