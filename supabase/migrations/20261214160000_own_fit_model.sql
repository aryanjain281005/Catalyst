-- Fit can learn from the shop's own results, and leads can say who is buying.
alter table public.leads add column buyer_type text check (buyer_type in ('individual', 'student_club', 'business', 'event_organiser'));

-- What the business's own won and lost leads taught its Fit model. The newest version is in use.
create table public.fit_models (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  version int not null check (version > 0),
  coefficients jsonb not null,
  cv_auc double precision not null check (cv_auc between 0 and 1),
  cv_std double precision not null check (cv_std >= 0),
  n int not null check (n > 0),
  won int not null check (won between 0 and n),
  created_at timestamptz not null default now(),
  unique (business_id, version)
);

alter table public.fit_models enable row level security;
create policy "Manage rows of own business" on public.fit_models for all to authenticated
         using (business_id in (select id from public.businesses where owner_id = (select auth.uid())))
         with check (business_id in (select id from public.businesses where owner_id = (select auth.uid())));
revoke all on public.fit_models from anon, authenticated;
grant select, insert, update, delete on public.fit_models to authenticated, service_role;
