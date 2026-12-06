-- ============================================================
-- Shared reports: public, read-only links to an address report (/r/<id>)
-- ============================================================
-- One row per link someone created with the Share button. Only what's needed
-- to rebuild the report is stored (the address as shown, its coordinates and
-- country); the report itself is fetched live each time the link is opened.
--
-- id is a random 10-character URL-safe slug made by app/api/share/route.ts.
-- created_by is the signed-in sharer, or null for a guest; it is set null if
-- that account is deleted, so a link someone already sent keeps working.
--
-- RLS on, no policies: anon and authenticated clients can't read or write the
-- table. Every access goes through server code using the service role
-- (app/api/share/route.ts to create, lib/sharedReports.ts to read).

create table if not exists public.shared_reports (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{10}$'),
  address text not null check (char_length(address) between 1 and 300),
  lat double precision not null,
  lng double precision not null,
  country text not null check (country in ('CH', 'US')),
  created_by uuid null references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists shared_reports_created_by_idx on public.shared_reports (created_by);

alter table public.shared_reports enable row level security;
