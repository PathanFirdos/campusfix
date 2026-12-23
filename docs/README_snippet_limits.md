# Paste into the README, section "Limits"

- **Bias at the top.** A complaint is hidden from the person it is about and from everyone who reports to
  that person (the database view `complaints_visible`). Approving an escalation, assigning a complaint and
  opening a reporter's identity all use that view, and the person who is escalating a complaint cannot
  approve their own escalation. This stops gatekeeping by the accused's subordinates. It cannot stop bias
  at the very top: nobody inside CampusFix is above the Director, so a complaint about the Director has no
  reviewer here. A real college needs an outside route (grievance cell, university) for that.
- **Who can open an identity.** Only the Principal and the Director (both `super_admin`), with a written
  reason that is saved in the audit log, and never for a complaint about themselves or someone they report to.
- **Unnamed accused.** If the AI does not recognise who a complaint is about, the complaint has no accused
  on record and the conflict rule cannot hide it. An admin sees it in the Unassigned list. Every assignment
  is saved in the audit log, but the software cannot stop an admin from reading it.
