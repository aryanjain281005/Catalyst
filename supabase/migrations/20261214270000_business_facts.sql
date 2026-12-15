-- Answer once: what the owner tells customers, and the questions still without an answer.
-- What the owner tells every customer. AI may repeat these answers, and nothing else of the kind.
create table public.business_facts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  topic text not null check (topic in ('delivery', 'pricing_policy', 'payment', 'customisation', 'location', 'other')),
  question text not null check (char_length(question) between 1 and 200),
  answer text not null check (char_length(answer) between 1 and 300),
  -- The question's meaning in a few sorted words, so the same question is found again.
  normalized text not null,
  source text not null default 'owner' check (source in ('owner', 'chat')),
  evidence_message_id uuid,
  status text not null default 'active' check (status in ('active', 'retired')),
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (business_id, id),
  unique (business_id, normalized),
  foreign key (business_id, evidence_message_id) references public.messages (business_id, id) on delete set null (evidence_message_id)
);

-- Questions leads asked that no saved answer covered at the time.
create table public.open_question_log (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  lead_id uuid not null,
  question text not null check (char_length(question) between 1 and 200),
  normalized text not null,
  answered_fact_id uuid,
  asked_at timestamptz not null,
  created_at timestamptz not null default now(),
  foreign key (business_id, lead_id) references public.leads (business_id, id) on delete cascade,
  foreign key (business_id, answered_fact_id) references public.business_facts (business_id, id) on delete set null (answered_fact_id)
);

create index on public.business_facts (business_id, evidence_message_id);
create index on public.open_question_log (business_id, normalized);
create index on public.open_question_log (business_id, lead_id);
create index on public.open_question_log (business_id, answered_fact_id);

alter table public.business_facts enable row level security;
create policy "Manage rows of own business" on public.business_facts for all to authenticated
  using (business_id in (select id from public.businesses where owner_id = (select auth.uid())))
  with check (business_id in (select id from public.businesses where owner_id = (select auth.uid())));
revoke all on public.business_facts from anon, authenticated;
grant select, insert, update, delete on public.business_facts to authenticated, service_role;

alter table public.open_question_log enable row level security;
create policy "Manage rows of own business" on public.open_question_log for all to authenticated
  using (business_id in (select id from public.businesses where owner_id = (select auth.uid())))
  with check (business_id in (select id from public.businesses where owner_id = (select auth.uid())));
revoke all on public.open_question_log from anon, authenticated;
grant select, insert, update, delete on public.open_question_log to authenticated, service_role;
