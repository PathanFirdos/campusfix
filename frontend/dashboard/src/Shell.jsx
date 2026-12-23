// Page frame for everyone: a banner on top, a side menu on the left, the screen on the right.
// Links are plain "#name" links, so the browser back button works.
const STAFF = ["handler", "admin", "super_admin"];
export const STAFF_ITEMS = [
  { id: "complaints", label: "Complaints", icon: "list", roles: STAFF },
  { id: "approvals", label: "Approvals", icon: "check", roles: ["admin", "super_admin"] },
  { id: "unassigned", label: "Unassigned", icon: "inbox", roles: ["admin", "super_admin"] },
  { id: "reveal", label: "Identity reveal", icon: "eye", roles: ["super_admin"] },
  { id: "stats", label: "Public numbers", icon: "chart", roles: STAFF },
];
// Staff can also report problems and follow their own complaints.
export const OWN_ITEMS = [
  { id: "report", label: "Report a problem", icon: "pencil" },
  { id: "mine", label: "My complaints", icon: "user" },
];
export const REPORTER_ITEMS = [
  { id: "report", label: "Report a problem", icon: "pencil" },
  { id: "mine", label: "My complaints", icon: "list" },
  { id: "stats", label: "Public numbers", icon: "chart" },
];
export const PUBLIC_ITEMS = [
  { id: "", label: "Home", icon: "home" },
  { id: "stats", label: "Public numbers", icon: "chart" },
];

const ROLE_LABEL = { handler: "Handler", admin: "Admin", super_admin: "Super admin", user: "Reporter" };

// Hiding a link is only for convenience. The server checks the role on every call.
export const allowedViews = (role) =>
  STAFF.includes(role)
    ? [...STAFF_ITEMS.filter((i) => i.roles.includes(role)), ...OWN_ITEMS].map((i) => i.id)
    : REPORTER_ITEMS.map((i) => i.id);

// Small inline icons (no icon package). Each icon is a list of SVG path strings.
const ICONS = {
  home: ["M3 11l9-8 9 8", "M5 10v10h5v-6h4v6h5V10"],
  pencil: ["M4 20h4L19 9l-4-4L4 16v4z", "M13 7l4 4"],
  list: ["M8 6h12", "M8 12h12", "M8 18h12", "M4 6h.01", "M4 12h.01", "M4 18h.01"],
  check: ["M12 21a9 9 0 100-18 9 9 0 000 18z", "M8 12l3 3 5-6"],
  inbox: ["M3 13l3-8h12l3 8v6H3v-6z", "M3 13h5l1 3h6l1-3h5"],
  eye: ["M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z", "M12 15a3 3 0 100-6 3 3 0 000 6z"],
  chart: ["M5 20v-9", "M12 20V4", "M19 20v-6"],
  user: ["M12 12a4 4 0 100-8 4 4 0 000 8z", "M4 21a8 8 0 0116 0"],
};

function Icon({ name }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {(ICONS[name] || []).map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

function Link({ item, view }) {
  const active = item.id === view;
  return (
    <a
      href={`#${item.id}`}
      className={active ? "side-link active" : "side-link"}
      aria-current={active ? "page" : undefined}
    >
      <Icon name={item.icon} />
      <span>{item.label}</span>
    </a>
  );
}

// The banner is the same on every screen. session is null for visitors who are not signed in.
export function Banner({ session, onSignOut, showSignIn = true }) {
  const user = session ? session.user : null;
  const initial = user ? (user.name || "?").trim().charAt(0).toUpperCase() : "";
  return (
    <header className="banner">
      <a className="banner-brand" href="#" aria-label="CampusFix home">
        <span className="logo" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </span>
        <span className="banner-text">
          <span className="banner-name">CampusFix</span>
          <span className="banner-tag">Campus problems, tracked until they are fixed</span>
        </span>
      </a>
      <div className="banner-user">
        {user ? (
          <>
            <span className="who-text">
              <span className="name">{user.name}</span>
              <span className="role">{ROLE_LABEL[user.access_role]}</span>
            </span>
            <span className="avatar" aria-hidden="true">{initial}</span>
            <button className="btn ghost" onClick={onSignOut}>Sign out</button>
          </>
        ) : (
          showSignIn && <a className="btn light" href="#login">Sign in</a>
        )}
      </div>
    </header>
  );
}

// groups = [{ label, items }]. Each group is a small heading with its links.
function Frame({ session, onSignOut, view, groups, children }) {
  return (
    <div className="shell">
      <Banner session={session} onSignOut={onSignOut} />
      <div className="frame">
        <aside className="side">
          <div className="side-sticky">
            {groups.map((g) => (
              <div className="side-group" key={g.label}>
                <p className="side-label">{g.label}</p>
                <nav className="side-nav" aria-label={g.label}>
                  {g.items.map((i) => (
                    <Link key={i.id || "home"} item={i} view={view} />
                  ))}
                </nav>
              </div>
            ))}
          </div>
        </aside>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}

export function StaffLayout({ session, onSignOut, view, children }) {
  const role = session.user.access_role;
  const items = STAFF_ITEMS.filter((i) => i.roles.includes(role));
  return (
    <Frame
      session={session}
      onSignOut={onSignOut}
      view={view}
      groups={[{ label: "Staff", items }, { label: "My own", items: OWN_ITEMS }]}
    >
      {children}
    </Frame>
  );
}

// Students and visitors. session is null for visitors who are not signed in.
export function TopLayout({ session, onSignOut, view, items, children }) {
  return (
    <Frame
      session={session}
      onSignOut={onSignOut}
      view={view}
      groups={[{ label: !session ? "Menu" : session.user.user_type === "student" ? "Student" : session.user.user_type === "faculty" ? "Faculty" : "Staff", items }]}
    >
      {children}
    </Frame>
  );
}
