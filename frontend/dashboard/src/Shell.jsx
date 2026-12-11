// Top bar and section links, shared by every screen.
// The links are plain "#name" links, so the browser back button works.
const STAFF = ["handler", "admin", "super_admin"];
const ITEMS = [
  { id: "complaints", label: "Complaints", roles: STAFF },
  { id: "approvals", label: "Approvals", roles: ["admin", "super_admin"] },
  { id: "reveal", label: "Identity reveal", roles: ["super_admin"] },
  { id: "stats", label: "Public stats", roles: STAFF },
];
const ROLE_LABEL = { handler: "Handler", admin: "Admin", super_admin: "Super admin" };

// The screens a role may open. This only hides links; the server still decides.
export const allowedViews = (role) => ITEMS.filter((i) => i.roles.includes(role)).map((i) => i.id);

export function Nav({ role, view }) {
  return (
    <nav className="nav" aria-label="Sections">
      {ITEMS.filter((i) => i.roles.includes(role)).map((i) => (
        <a
          key={i.id}
          href={`#${i.id}`}
          className={i.id === view ? "navlink active" : "navlink"}
          aria-current={i.id === view ? "page" : undefined}
        >
          {i.label}
        </a>
      ))}
    </nav>
  );
}

// session is null on the public stats page (nobody signed in).
export default function Shell({ session, onSignOut, view, children }) {
  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-inner">
          <span className="brand">CampusFix</span>
          {session && <Nav role={session.user.access_role} view={view} />}
          <div className="who">
            {session ? (
              <>
                <span>{session.user.name}</span>
                <span className="role">{ROLE_LABEL[session.user.access_role]}</span>
                <button className="btn" onClick={onSignOut}>Sign out</button>
              </>
            ) : (
              <a className="btn" href="#">Staff sign in</a>
            )}
          </div>
        </div>
      </header>
      <main className="content">{children}</main>
    </div>
  );
}
