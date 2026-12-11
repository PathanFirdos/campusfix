import { useCallback, useEffect, useState } from "react";
import { clearSession, loadSession, saveSession } from "./api.js";
import Login from "./Login.jsx";
import Dashboard from "./Dashboard.jsx";
import Shell, { Nav, allowedViews } from "./Shell.jsx";
import Approvals from "./Approvals.jsx";
import Reveal from "./Reveal.jsx";
import PublicStats from "./PublicStats.jsx";

// Only these roles handle complaints. Students and other reporters use the student screens.
const STAFF_ROLES = ["handler", "admin", "super_admin"];

// The screen comes from the part after "#" in the address: #approvals, #reveal, #stats.
function useView() {
  const read = () => window.location.hash.replace("#", "") || "complaints";
  const [view, setView] = useState(read);
  useEffect(() => {
    const onChange = () => setView(read());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return view;
}

export default function App() {
  const [session, setSession] = useState(() => loadSession());
  const view = useView();

  const handleLogin = useCallback((token, user) => {
    saveSession(token, user);
    setSession({ token, user });
  }, []);

  const handleSignOut = useCallback(() => {
    clearSession();
    setSession(null);
  }, []);

  // The public numbers need no login.
  if (!session && view === "stats") {
    return (
      <Shell session={null} view="stats">
        <PublicStats />
      </Shell>
    );
  }

  if (!session) {
    return <Login onLogin={handleLogin} />;
  }

  if (!STAFF_ROLES.includes(session.user.access_role)) {
    return (
      <main className="centered">
        <section className="panel narrow">
          <h1>This dashboard is for staff</h1>
          <p className="lead">
            {session.user.name} is signed in as a reporter. Reporters use the student screens to submit
            complaints and confirm fixes.
          </p>
          <button className="btn" onClick={handleSignOut}>Sign out</button>
        </section>
      </main>
    );
  }

  const role = session.user.access_role;
  // A screen this role may not open falls back to the complaint list.
  const current = allowedViews(role).includes(view) ? view : "complaints";

  if (current === "complaints") {
    return (
      <Dashboard
        session={session}
        onSignOut={handleSignOut}
        nav={<Nav role={role} view={current} />}
      />
    );
  }

  return (
    <Shell session={session} onSignOut={handleSignOut} view={current}>
      {current === "approvals" && <Approvals session={session} onSignOut={handleSignOut} />}
      {current === "reveal" && <Reveal session={session} onSignOut={handleSignOut} />}
      {current === "stats" && <PublicStats />}
    </Shell>
  );
}
