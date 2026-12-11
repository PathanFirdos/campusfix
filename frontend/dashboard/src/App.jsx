import { useCallback, useState } from "react";
import { clearSession, loadSession, saveSession } from "./api.js";
import Login from "./Login.jsx";
import Dashboard from "./Dashboard.jsx";

// Only these roles handle complaints. Students and other reporters use the student screens.
const STAFF_ROLES = ["handler", "admin", "super_admin"];

export default function App() {
  const [session, setSession] = useState(() => loadSession());

  const handleLogin = useCallback((token, user) => {
    saveSession(token, user);
    setSession({ token, user });
  }, []);

  const handleSignOut = useCallback(() => {
    clearSession();
    setSession(null);
  }, []);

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

  return <Dashboard session={session} onSignOut={handleSignOut} />;
}
