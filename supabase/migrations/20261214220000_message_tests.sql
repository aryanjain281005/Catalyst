-- Two versions of one follow-up message. Leads are split evenly between them.
create table public.message_tests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  goal text not null,
  step int not null check (step between 1 and 4),
  channel text not null check (channel in ('email', 'whatsapp', 'linkedin')),
  subject_a text,
  body_a text not null,
  subject_b text,
  body_b text not null,
  status text not null default 'running' check (status in ('running', 'ended')),
  winner text check (winner in ('a', 'b')),
  created_by text not null default 'user' check (created_by in ('user', 'ai', 'demo')),
  recorded boolean not null default false,
  created_at timestamptz not null default now(),
  unique (business_id, id)
);

create unique index on public.message_tests (business_id, goal, step) where status = 'running';
alter table public.followup_messages
  add column test_id uuid,
  add column version text check (version in ('a', 'b')),
  add foreign key (business_id, test_id) references public.message_tests (business_id, id) on delete set null (test_id);
create index on public.followup_messages (business_id, test_id);

alter table public.message_tests enable row level security;
create policy "Manage rows of own business" on public.message_tests for all to authenticated
  using (business_id in (select id from public.businesses where owner_id = (select auth.uid())))
  with check (business_id in (select id from public.businesses where owner_id = (select auth.uid())));
revoke all on public.message_tests from anon, authenticated;
grant select, insert, update, delete on public.message_tests to authenticated, service_role;
