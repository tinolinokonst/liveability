-- ============================================================
-- Shared reports: 12-month expiry, deleted with the sharer's account
-- ============================================================
-- Run after 2026-12-06_shared_reports.sql. Safe to run more than once.
--
-- 1. expires_at: every link now lasts 12 months from creation. Existing rows
--    are backfilled from created_at (not from now), then the column gets its
--    default and NOT NULL. /r/[id] answers 404 once expires_at has passed
--    (lib/sharedReports.ts), even before the cron job below has removed it.
-- 2. created_by was `on delete set null`, so a link outlived its creator's
--    account and could no longer be traced to them. It is now `on delete
--    cascade`: deleting an account deletes the links it made. (The account
--    deletion route also deletes them explicitly.) Guest links have no
--    created_by and are removed only by expiry.
-- 3. A daily pg_cron job deletes expired rows.

-- 1. Expiry
alter table public.shared_reports add column if not exists expires_at timestamptz;

update public.shared_reports
  set expires_at = created_at + interval '12 months'
  where expires_at is null;

alter table public.shared_reports
  alter column expires_at set default (now() + interval '12 months'),
  alter column expires_at set not null;

create index if not exists shared_reports_expires_at_idx on public.shared_reports (expires_at);

-- 2. Cascade on account deletion (the constraint's default name from the
--    inline `references` in 2026-12-06_shared_reports.sql)
alter table public.shared_reports drop constraint if exists shared_reports_created_by_fkey;
alter table public.shared_reports
  add constraint shared_reports_created_by_fkey
  foreign key (created_by) references auth.users (id) on delete cascade;

-- 3. Daily clean-up at 03:17 UTC. On Supabase, pg_cron can be enabled from
--    SQL like this, or under Database → Extensions. cron.schedule with an
--    existing job name updates that job instead of adding a second one.
create extension if not exists pg_cron;

select cron.schedule(
  'delete-expired-shared-reports',
  '17 3 * * *',
  $$delete from public.shared_reports where expires_at < now()$$
);
