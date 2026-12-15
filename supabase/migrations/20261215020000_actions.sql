-- Today: the daily list of money moves, and browsers that asked for the morning reminder.

-- One thing worth doing today to bring in money. Rules in code make these (web/lib/services/actions.ts).
-- dedupe_key stops a rule from making the same one twice.
create table public.actions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  kind text not null check (kind in ('new_enquiry', 'quote_unanswered', 'quote_expiring', 'advance_due', 'order_due', 'review_ask', 'reorder', 'occasion', 'gone_quiet', 'open_question')),
  lead_id uuid not null,
  quote_id uuid,
  order_id uuid,
  -- Rupees this may bring in: the chance times the amount. Null when there is no direct money, as for a review.
  expected_inr integer check (expected_inr >= 0),
  probability numeric(4, 3) check (probability between 0 and 1),
  prob_low numeric(4, 3) check (prob_low between 0 and 1),
  prob_high numeric(4, 3) check (prob_high between 0 and 1),
  -- What the card points to: a note, a time and a link. Worked out by code.
  evidence jsonb not null default '{}' check (jsonb_typeof(evidence) = 'object'),
  due_at timestamptz not null,
  status text not null default 'open' check (status in ('open', 'done', 'snoozed', 'expired')),
  snoozed_until timestamptz,
  done_at timestamptz,
  dedupe_key text not null check (char_length(dedupe_key) between 1 and 300),
  created_at timestamptz not null default now(),
  unique (business_id, dedupe_key),
  check (status <> 'snoozed' or snoozed_until is not null),
  check (status <> 'done' or done_at is not null),
  check (prob_low is null or prob_high is null or prob_low <= prob_high),
  foreign key (business_id, lead_id) references public.leads (business_id, id) on delete cascade,
  foreign key (business_id, quote_id) references public.quotes (business_id, id) on delete cascade,
  foreign key (business_id, order_id) references public.orders (business_id, id) on delete cascade
);

-- A browser that asked for the morning reminder. Only the owner's own devices.
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) between 20 and 200),
  auth text not null check (char_length(auth) between 10 and 100),
  last_sent_on date,
  created_at timestamptz not null default now()
);

create index on public.actions (business_id, status, due_at);
create index on public.actions (business_id, lead_id);
create index on public.actions (business_id, quote_id);
create index on public.actions (business_id, order_id);
create index on public.push_subscriptions (business_id);

alter table public.actions enable row level security;
create policy "Manage rows of own business" on public.actions for all to authenticated
  using (business_id in (select id from public.businesses where owner_id = (select auth.uid())))
  with check (business_id in (select id from public.businesses where owner_id = (select auth.uid())));
revoke all on public.actions from anon, authenticated;
grant select, insert, update, delete on public.actions to authenticated, service_role;

alter table public.push_subscriptions enable row level security;
create policy "Manage rows of own business" on public.push_subscriptions for all to authenticated
  using (business_id in (select id from public.businesses where owner_id = (select auth.uid())))
  with check (business_id in (select id from public.businesses where owner_id = (select auth.uid())));
revoke all on public.push_subscriptions from anon, authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated, service_role;
