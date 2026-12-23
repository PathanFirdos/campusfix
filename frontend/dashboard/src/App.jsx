import { useCallback, useEffect, useState } from "react";
import { clearSession, loadSession, saveSession } from "./api.js";
import Login from "./Login.jsx";
import Home from "./Home.jsx";
import Dashboard from "./Dashboard.jsx";
import Approvals from "./Approvals.jsx";
import Reveal from "./Reveal.jsx";
import Unassigned from "./Unassigned.jsx";
import PublicStats from "./PublicStats.jsx";
import Report from "./Report.jsx";
import MyComplaints from "./MyComplaints.jsx";
import { PUBLIC_ITEMS, REPORTER_ITEMS, StaffLayout, TopLayout, allowedViews } from "./Shell.jsx";

const STAFF_ROLES = ["handler", "admin", "super_admin"];

// The screen comes from the part after "#" in the address (#mine, #approvals, #stats ...).
function useView() {
  const read = () => window.location.hash.replace("#", "");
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
    window.location.hash = ""; // open the home screen of this role
  }, []);

  const handleSignOut = useCallback(() => {
    clearSession();
    setSession(null);
    window.location.hash = "";
  }, []);

  // Visitors: home page, sign in, public numbers.
  if (!session) {
    if (view === "login" || view === "signup") {
      return <Login key={view} mode={view} onLogin={handleLogin} />;
    }
    if (view === "stats") {
      return (
        <TopLayout session={null} view="stats" items={PUBLIC_ITEMS}>
          <PublicStats />
        </TopLayout>
      );
    }
    return (
      <TopLayout session={null} view="" items={PUBLIC_ITEMS}>
        <Home />
      </TopLayout>
    );
  }

  const role = session.user.access_role;
  const isStaff = STAFF_ROLES.includes(role);
  const allowed = allowedViews(role);
  const current = allowed.includes(view) ? view : allowed[0]; // staff: complaints, reporters: report

  if (isStaff) {
    return (
      <StaffLayout session={session} onSignOut={handleSignOut} view={current}>
        {current === "complaints" && <Dashboard session={session} onSignOut={handleSignOut} />}
        {current === "approvals" && <Approvals session={session} onSignOut={handleSignOut} />}
        {current === "unassigned" && <Unassigned session={session} onSignOut={handleSignOut} />}
        {current === "reveal" && <Reveal session={session} onSignOut={handleSignOut} />}
        {current === "report" && <Report session={session} onSignOut={handleSignOut} />}
        {current === "mine" && <MyComplaints session={session} onSignOut={handleSignOut} />}
        {current === "stats" && <PublicStats />}
      </StaffLayout>
    );
  }

  return (
    <TopLayout session={session} onSignOut={handleSignOut} view={current} items={REPORTER_ITEMS}>
      {current === "report" && <Report session={session} onSignOut={handleSignOut} />}
      {current === "mine" && <MyComplaints session={session} onSignOut={handleSignOut} />}
      {current === "stats" && <PublicStats />}
    </TopLayout>
  );
}
