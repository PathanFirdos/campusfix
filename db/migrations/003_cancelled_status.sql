-- Run once on a database that already exists. Safe to run twice.
BEGIN;
ALTER TABLE complaints DROP CONSTRAINT IF EXISTS complaints_status_check;
ALTER TABLE complaints ADD CONSTRAINT complaints_status_check
  CHECK (status IN ('open', 'in_progress', 'resolved', 'closed', 'reopened',
                    'escalation_pending_approval', 'cancelled'));
COMMIT;
