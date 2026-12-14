-- Tables. Every business-owned table carries business_id, and child tables use
-- composite foreign keys (business_id, x_id) so a row can never point at a
-- record that belongs to another business.

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  email text not null default '',
  created_at timestamptz not null default now()
);

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  website text,
  city text not null default '',
  products jsonb not null default '[]',
  audience text not null default '',
  tone text not null default '',
  voice_examples text not null default '',
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.segments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null,
  filter jsonb not null default '{}',
  created_at timestamptz not null default now(),
  unique (business_id, id)
);

create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  segment_id uuid,
  name text not null,
  goal text not null default '',
  brief jsonb not null default '{}',
  budget numeric(12, 2) not null default 0 check (budget >= 0),
  starts_on date,
  ends_on date,
  status text not null default 'draft' check (status in ('draft', 'active', 'completed')),
  created_by text not null default 'user' check (created_by in ('user', 'ai', 'demo')),
  created_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, segment_id) references public.segments (business_id, id) on delete set null (segment_id)
);

create table public.campaign_runs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  segment_id uuid,
  campaign_id uuid,
  status text not null default 'running' check (status in ('running', 'completed', 'failed')),
  current_step text not null default 'supervisor' check (current_step in ('supervisor', 'researcher', 'writer', 'reviewer', 'done')),
  revision_count int not null default 0,
  input jsonb not null default '{}',
  created_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, segment_id) references public.segments (business_id, id) on delete set null (segment_id),
  foreign key (business_id, campaign_id) references public.campaigns (business_id, id) on delete set null (campaign_id)
);

create table public.campaign_metrics (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  campaign_id uuid not null,
  day date not null,
  impressions int not null default 0,
  clicks int not null default 0,
  spend numeric(12, 2) not null default 0,
  created_at timestamptz not null default now(),
  unique (campaign_id, day),
  foreign key (business_id, campaign_id) references public.campaigns (business_id, id) on delete cascade
);

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  campaign_id uuid,
  name text not null check (char_length(name) between 1 and 160),
  email text,
  phone text,
  source text not null default 'website' check (source in ('website', 'instagram', 'whatsapp', 'referral', 'google', 'import')),
  origin text not null default 'form' check (origin in ('landing_page', 'form', 'chat', 'import')),
  status text not null default 'new' check (status in ('new', 'contacted', 'qualified', 'proposal', 'won', 'lost')),
  board_position double precision not null default 0,
  interest text not null default '',
  est_value numeric(12, 2) not null default 0 check (est_value >= 0),
  visits int not null default 0 check (visits >= 0),
  time_on_site int not null default 0 check (time_on_site >= 0),
  pages_per_visit numeric(6, 2) not null default 0 check (pages_per_visit >= 0),
  do_not_email boolean not null default false,
  last_contacted_at timestamptz,
  converted_at timestamptz,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, campaign_id) references public.campaigns (business_id, id) on delete set null (campaign_id)
);

create table public.lead_scores (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  lead_id uuid not null,
  fit_score int not null check (fit_score between 0 and 100),
  model_version text not null,
  contributions jsonb not null default '[]',
  reason text,
  next_best_action text,
  created_at timestamptz not null default now(),
  foreign key (business_id, lead_id) references public.leads (business_id, id) on delete cascade
);

create table public.scoring_rules (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  event_type text not null,
  points int not null,
  daily_cap int check (daily_cap > 0),
  half_life_days int not null default 14 check (half_life_days > 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (business_id, event_type)
);

create table public.lead_activities (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  lead_id uuid not null,
  type text not null check (type in ('created', 'note', 'message_sent', 'message_opened', 'link_clicked', 'reply_received', 'site_visit', 'quote_requested', 'opted_out', 'status_changed', 'scored')),
  channel text check (channel in ('email', 'whatsapp', 'linkedin', 'instagram', 'website', 'phone')),
  body text not null default '',
  detail jsonb not null default '{}',
  is_demo boolean not null default false,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  foreign key (business_id, lead_id) references public.leads (business_id, id) on delete cascade
);

create table public.sequences (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  lead_id uuid not null,
  campaign_id uuid,
  goal text not null default '',
  status text not null default 'draft' check (status in ('draft', 'active', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, lead_id) references public.leads (business_id, id) on delete cascade,
  foreign key (business_id, campaign_id) references public.campaigns (business_id, id) on delete set null (campaign_id)
);

create table public.followup_messages (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  sequence_id uuid not null,
  lead_id uuid not null,
  step int not null check (step > 0),
  channel text not null check (channel in ('email', 'whatsapp', 'linkedin')),
  subject text,
  body text not null,
  scheduled_at timestamptz,
  status text not null default 'draft' check (status in ('draft', 'approved', 'scheduled', 'sent_mock', 'replied', 'cancelled')),
  created_by text not null default 'user' check (created_by in ('user', 'ai', 'demo')),
  created_at timestamptz not null default now(),
  unique (sequence_id, step),
  foreign key (business_id, sequence_id) references public.sequences (business_id, id) on delete cascade,
  foreign key (business_id, lead_id) references public.leads (business_id, id) on delete cascade
);

create table public.content_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  campaign_id uuid,
  type text not null check (type in ('social', 'email', 'blog', 'ad')),
  title text not null,
  body text not null default '',
  status text not null default 'draft' check (status in ('draft', 'approved')),
  created_by text not null default 'user' check (created_by in ('user', 'ai', 'demo')),
  created_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, campaign_id) references public.campaigns (business_id, id) on delete set null (campaign_id)
);

create table public.social_posts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  content_item_id uuid,
  campaign_id uuid,
  platform text not null check (platform in ('instagram', 'facebook', 'linkedin', 'x')),
  caption text not null,
  hashtags text[] not null default '{}',
  scheduled_at timestamptz,
  time_reason text,
  status text not null default 'draft' check (status in ('draft', 'approved', 'scheduled', 'posted_mock')),
  metrics jsonb not null default '{}',
  created_by text not null default 'user' check (created_by in ('user', 'ai', 'demo')),
  created_at timestamptz not null default now(),
  foreign key (business_id, content_item_id) references public.content_items (business_id, id) on delete set null (content_item_id),
  foreign key (business_id, campaign_id) references public.campaigns (business_id, id) on delete set null (campaign_id)
);

create table public.insights (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  week_start date not null,
  metrics jsonb not null default '{}',
  narrative jsonb not null default '{}',
  created_at timestamptz not null default now(),
  unique (business_id, week_start)
);

create table public.copilot_messages (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  thread_id uuid not null,
  role text not null check (role in ('user', 'assistant', 'tool')),
  content text not null default '',
  tool_calls jsonb not null default '[]',
  created_at timestamptz not null default now()
);

create table public.ai_generations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  run_id uuid,
  kind text not null,
  agent text,
  provider text not null,
  model text not null,
  input_hash text not null,
  output jsonb,
  attempts int not null default 1,
  latency_ms int not null default 0,
  ok boolean not null,
  created_at timestamptz not null default now(),
  foreign key (business_id, run_id) references public.campaign_runs (business_id, id) on delete set null (run_id)
);

-- Indexes: every foreign key, plus the orders the screens read in.
create index on public.segments (business_id);
create index on public.campaigns (business_id, segment_id);
create index on public.campaign_runs (business_id, segment_id);
create index on public.campaign_runs (business_id, campaign_id);
create index on public.campaign_metrics (business_id, campaign_id);
create index on public.leads (business_id, status, board_position);
create index on public.leads (business_id, created_at desc);
create index on public.leads (business_id, campaign_id);
create index on public.lead_scores (business_id, lead_id, created_at desc);
create index on public.lead_activities (business_id, lead_id, occurred_at desc);
create index on public.lead_activities (business_id, occurred_at desc);
create index on public.sequences (business_id, lead_id);
create index on public.sequences (business_id, campaign_id);
create index on public.followup_messages (business_id, status, scheduled_at);
create index on public.followup_messages (business_id, sequence_id);
create index on public.followup_messages (business_id, lead_id);
create index on public.content_items (business_id, campaign_id);
create index on public.social_posts (business_id, scheduled_at);
create index on public.social_posts (business_id, content_item_id);
create index on public.social_posts (business_id, campaign_id);
create index on public.copilot_messages (business_id, thread_id, created_at);
create index on public.ai_generations (business_id, kind, input_hash);
create index on public.ai_generations (business_id, run_id);
-- Functions. Trigger functions live in a private schema so the API cannot call them.

create schema if not exists private;

create or replace function private.sync_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id, full_name, email)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''), coalesce(new.email, ''))
  on conflict (user_id) do update
    set full_name = excluded.full_name,
        email = excluded.email;
  return new;
end;
$$;

revoke all on function private.sync_profile() from public, anon, authenticated;
-- Views. Always security_invoker, so row level security still applies.

-- The newest fit score for each lead. Older scores stay in lead_scores as history.
create view public.latest_lead_scores with (security_invoker = on) as
select distinct on (lead_id) *
from public.lead_scores
order by lead_id, created_at desc;
-- Triggers: keep public.profiles in step with auth.users.

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.sync_profile();

create trigger on_auth_user_updated
  after update of email, raw_user_meta_data on auth.users
  for each row execute function private.sync_profile();
-- Row level security: a signed-in user reaches only their own business.

alter table public.profiles enable row level security;
create policy "Read own profile" on public.profiles
  for select to authenticated using (user_id = (select auth.uid()));

alter table public.businesses enable row level security;
create policy "Manage own business" on public.businesses
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

do $$
declare
  t text;
begin
  foreach t in array array[
    'segments', 'campaigns', 'campaign_runs', 'campaign_metrics', 'leads', 'lead_scores',
    'scoring_rules', 'lead_activities', 'sequences', 'followup_messages', 'content_items',
    'social_posts', 'insights', 'copilot_messages', 'ai_generations'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "Manage rows of own business" on public.%I for all to authenticated
         using (business_id in (select id from public.businesses where owner_id = (select auth.uid())))
         with check (business_id in (select id from public.businesses where owner_id = (select auth.uid())))', t);
  end loop;
end;
$$;
-- Grants: signed-in users only. Anonymous visitors get nothing.

revoke all on all tables in schema public from anon, authenticated;
grant select on public.profiles, public.latest_lead_scores to authenticated;
grant select, insert, update, delete on
  public.businesses, public.segments, public.campaigns, public.campaign_runs,
  public.campaign_metrics, public.leads, public.lead_scores, public.scoring_rules,
  public.lead_activities, public.sequences, public.followup_messages, public.content_items,
  public.social_posts, public.insights, public.copilot_messages, public.ai_generations
to authenticated;
