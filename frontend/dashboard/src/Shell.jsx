// Page frames. Staff get a side menu. Students and visitors get a top bar.
// Links are plain "#name" links, so the browser back button works.
const STAFF = ["handler", "admin", "super_admin"];
export const STAFF_ITEMS = [
  { id: "complaints", label: "Complaints", roles: STAFF },
  { id: "approvals", label: "Approvals", roles: ["admin", "super_admin"] },
  { id: "unassigned", label: "Unassigned", roles: ["admin", "super_admin"] },
  { id: "reveal", label: "Identity reveal", roles: ["super_admin"] },
  { id: "stats", label: "Public numbers", roles: STAFF },
];
export const REPORTER_ITEMS = [
  { id: "report", label: "Report a problem" },
  { id: "mine", label: "My complaints" },
  { id: "stats", label: "Public numbers" },
];
export const PUBLIC_ITEMS = [{ id: "stats", label: "Public numbers" }];

const ROLE_LABEL = { handler: "Handler", admin: "Admin", super_admin: "Super admin", user: "Reporter" };

// Hiding a link is only for convenience. The server checks the role on every call.
export const allowedViews = (role) =>
  STAFF.includes(role)
    ? STAFF_ITEMS.filter((i) => i.roles.includes(role)).map((i) => i.id)
    : REPORTER_ITEMS.map((i) => i.id);

function Link({ item, view, className }) {
  const active = item.id === view;
  return (
    <a
      href={`#${item.id}`}
      className={active ? `${className} active` : className}
      aria-current={active ? "page" : undefined}
    >
      {item.label}
    </a>
  );
}

export function StaffLayout({ session, onSignOut, view, children }) {
  const { name, access_role: role } = session.user;
  return (
    <div className="staff">
      <aside className="side">
        <a className="brand" href="#">CampusFix</a>
        <nav className="side-nav" aria-label="Sections">
          {STAFF_ITEMS.filter((i) => i.roles.includes(role)).map((i) => (
            <Link key={i.id} item={i} view={view} className="side-link" />
          ))}
        </nav>
        <div className="side-user">
          <span className="name">{name}</span>
          <span className="role">{ROLE_LABEL[role]}</span>
          <button className="btn" onClick={onSignOut}>Sign out</button>
        </div>
      </aside>
      <main className="content">{children}</main>
    </div>
  );
}

// session is null for visitors who are not signed in.
export function TopLayout({ session, onSignOut, view, items, children }) {
  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-inner">
          <a className="brand" href="#">CampusFix</a>
          <nav className="nav" aria-label="Sections">
            {items.map((i) => (
              <Link key={i.id} item={i} view={view} className="navlink" />
            ))}
          </nav>
          <div className="who">
            {session ? (
              <>
                <span>{session.user.name}</span>
                <span className="role">{ROLE_LABEL[session.user.access_role]}</span>
                <button className="btn" onClick={onSignOut}>Sign out</button>
              </>
            ) : (
              <a className="btn primary" href="#login">Sign in</a>
            )}
          </div>
        </div>
      </header>
      <main className="content">{children}</main>
    </div>
  );
}
