-- Check for migration 002. It adds test complaints inside a transaction, checks who can see them,
-- and ROLLS BACK, so nothing is saved. Run it (see the command in the chat) after the migration.
-- Success prints: NOTICE:  all checks passed. Any failure prints an ASSERT error.
BEGIN;

DO $$
DECLARE
    about_registrar INT; about_principal INT; about_faculty INT; no_accused INT;
    orgs INT[];
    who INT;
    seen INT;

    -- how many of the 4 test complaints can this org person see?
BEGIN
    INSERT INTO complaints (text, category_code, about_org_id) VALUES ('test about the Registrar', 'OTHER', 4) RETURNING id INTO about_registrar;
    INSERT INTO complaints (text, category_code, about_org_id) VALUES ('test about the Principal', 'OTHER', 2) RETURNING id INTO about_principal;
    INSERT INTO complaints (text, category_code, about_org_id) VALUES ('test about Faculty CSE 1', 'OTHER', 23) RETURNING id INTO about_faculty;
    INSERT INTO complaints (text, category_code) VALUES ('test with no accused named', 'OTHER') RETURNING id INTO no_accused;

    -- function: self, subordinates (direct and indirect), bosses, others, nobody
    ASSERT is_self_or_subordinate(4, 4),   'the accused is hidden from themselves';
    ASSERT is_self_or_subordinate(5, 4),   'a direct subordinate is hidden';
    ASSERT is_self_or_subordinate(6, 4),   'an indirect subordinate (two levels down) is hidden';
    ASSERT NOT is_self_or_subordinate(2, 4), 'the boss still sees it';
    ASSERT NOT is_self_or_subordinate(1, 4), 'the boss of the boss still sees it';
    ASSERT NOT is_self_or_subordinate(3, 4), 'a colleague (not under the accused) still sees it';
    ASSERT NOT is_self_or_subordinate(NULL, 4), 'a normal user (no org id) is not treated as a subordinate';

    -- complaints about the Registrar (org 4)
    PERFORM set_config('app.org_id', '4', true);
    ASSERT NOT EXISTS (SELECT 1 FROM complaints_visible WHERE id = about_registrar), 'Registrar must not see a complaint about the Registrar';
    PERFORM set_config('app.org_id', '5', true);
    ASSERT NOT EXISTS (SELECT 1 FROM complaints_visible WHERE id = about_registrar), 'Admin Officer (works under the Registrar) must not see it';
    PERFORM set_config('app.org_id', '6', true);
    ASSERT NOT EXISTS (SELECT 1 FROM complaints_visible WHERE id = about_registrar), 'Warden (two levels under the Registrar) must not see it';
    PERFORM set_config('app.org_id', '2', true);
    ASSERT EXISTS (SELECT 1 FROM complaints_visible WHERE id = about_registrar), 'Principal (the Registrar''s boss) must see it';
    PERFORM set_config('app.org_id', '1', true);
    ASSERT EXISTS (SELECT 1 FROM complaints_visible WHERE id = about_registrar), 'Director must see it';
    PERFORM set_config('app.org_id', '3', true);
    ASSERT EXISTS (SELECT 1 FROM complaints_visible WHERE id = about_registrar), 'Dean (a colleague of the Registrar) must see it';

    -- complaints about the Principal (org 2): only the Director may see it
    FOREACH who IN ARRAY ARRAY[2, 3, 4, 5, 17, 23] LOOP
        PERFORM set_config('app.org_id', who::text, true);
        ASSERT NOT EXISTS (SELECT 1 FROM complaints_visible WHERE id = about_principal),
               'org ' || who || ' works under the Principal and must not see a complaint about the Principal';
    END LOOP;
    PERFORM set_config('app.org_id', '1', true);
    ASSERT EXISTS (SELECT 1 FROM complaints_visible WHERE id = about_principal), 'Director must see a complaint about the Principal';

    -- complaints about Faculty CSE 1 (org 23): their HOD and other departments see it, the faculty does not
    PERFORM set_config('app.org_id', '17', true);
    ASSERT EXISTS (SELECT 1 FROM complaints_visible WHERE id = about_faculty), 'HOD CSE (the handler) must see it';
    PERFORM set_config('app.org_id', '18', true);
    ASSERT EXISTS (SELECT 1 FROM complaints_visible WHERE id = about_faculty), 'HOD IT must see it';
    PERFORM set_config('app.org_id', '23', true);
    ASSERT NOT EXISTS (SELECT 1 FROM complaints_visible WHERE id = about_faculty), 'the faculty member must not see it';

    -- a complaint with no accused named is visible to everybody who may list complaints
    PERFORM set_config('app.org_id', '5', true);
    ASSERT EXISTS (SELECT 1 FROM complaints_visible WHERE id = no_accused), 'a complaint with no accused is visible';
    -- and nothing breaks for a normal user (empty org id)
    PERFORM set_config('app.org_id', '', true);
    ASSERT EXISTS (SELECT 1 FROM complaints_visible WHERE id = no_accused), 'empty org id still works';

    -- the Director can decide escalations and open identities (migration 002 step 3)
    ASSERT (SELECT access_role FROM users WHERE org_id = 1) = 'super_admin', 'Director must be super_admin';

    RAISE NOTICE 'all checks passed';
END
$$;

ROLLBACK;
