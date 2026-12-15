-- After the sale: reviews, referrals, occasions, and consent for reminders.
alter table public.businesses add column review_url text check (review_url ~ '^https://[^\s]+$' and char_length(review_url) <= 500);
alter table public.leads add column referred_by uuid;
alter table public.leads add column marketing_ok boolean not null default false;
alter table public.leads add foreign key (business_id, referred_by) references public.leads (business_id, id) on delete set null (referred_by);
alter table public.leads add check (referred_by is null or referred_by <> id);

-- A review the owner asked for after delivery. "They reviewed" is the owner's word; there is no Google API.
create table public.review_requests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  lead_id uuid not null,
  order_id uuid not null,
  asked_at timestamptz not null default now(),
  said_done_at timestamptz,
  created_at timestamptz not null default now(),
  unique (business_id, order_id),
  foreign key (business_id, lead_id) references public.leads (business_id, id) on delete cascade,
  foreign key (business_id, order_id) references public.orders (business_id, id) on delete cascade
);

-- One code per customer, for the link they can pass on. Enquiries through it are credited to them.
create table public.referral_codes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  lead_id uuid not null,
  code text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  created_at timestamptz not null default now(),
  unique (business_id, lead_id),
  foreign key (business_id, lead_id) references public.leads (business_id, id) on delete cascade
);

-- A day worth remembering: a customer's birthday or anniversary, or (with no business) a date on the shared calendar.
create table public.occasions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references public.businesses (id) on delete cascade,
  lead_id uuid,
  name text not null check (char_length(name) between 1 and 160),
  date date not null,
  recurring boolean not null default false,
  source text not null default 'owner' check (source in ('owner', 'chat', 'calendar')),
  created_from_extraction uuid,
  created_at timestamptz not null default now(),
  check (lead_id is null or business_id is not null),
  foreign key (business_id, lead_id) references public.leads (business_id, id) on delete cascade,
  foreign key (business_id, created_from_extraction) references public.extractions (business_id, id) on delete set null (created_from_extraction)
);

create index on public.review_requests (business_id, lead_id);
create index on public.referral_codes (business_id, lead_id);
create index on public.occasions (business_id, lead_id);
create index on public.occasions (business_id, created_from_extraction);
create index on public.occasions (date) where business_id is null;
create index on public.leads (business_id, referred_by);

alter table public.review_requests enable row level security;
create policy "Manage rows of own business" on public.review_requests for all to authenticated
  using (business_id in (select id from public.businesses where owner_id = (select auth.uid())))
  with check (business_id in (select id from public.businesses where owner_id = (select auth.uid())));
revoke all on public.review_requests from anon, authenticated;
grant select, insert, update, delete on public.review_requests to authenticated, service_role;

alter table public.referral_codes enable row level security;
create policy "Manage rows of own business" on public.referral_codes for all to authenticated
  using (business_id in (select id from public.businesses where owner_id = (select auth.uid())))
  with check (business_id in (select id from public.businesses where owner_id = (select auth.uid())));
revoke all on public.referral_codes from anon, authenticated;
grant select, insert, update, delete on public.referral_codes to authenticated, service_role;

-- The shared calendar (no business) is readable by every signed-in owner. Owners change only their own rows.
alter table public.occasions enable row level security;
create policy "Read shared and own occasions" on public.occasions for select to authenticated
  using (business_id is null or business_id in (select id from public.businesses where owner_id = (select auth.uid())));
create policy "Add own occasions" on public.occasions for insert to authenticated
  with check (business_id in (select id from public.businesses where owner_id = (select auth.uid())));
create policy "Change own occasions" on public.occasions for update to authenticated
  using (business_id in (select id from public.businesses where owner_id = (select auth.uid())))
  with check (business_id in (select id from public.businesses where owner_id = (select auth.uid())));
create policy "Remove own occasions" on public.occasions for delete to authenticated
  using (business_id in (select id from public.businesses where owner_id = (select auth.uid())));
revoke all on public.occasions from anon, authenticated;
grant select, insert, update, delete on public.occasions to authenticated, service_role;

-- A repeat order no longer overwrites the value of the customer's first sale.
create or replace function public.decide_quote(token text, accept boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  q public.quotes;
  person public.leads;
  made uuid;
  today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  select * into q from public.quotes where quotes.token = decide_quote.token and status <> 'draft' for update;
  if not found then
    return null;
  end if;
  if q.status not in ('sent', 'viewed') then
    return q.status;
  end if;
  if q.valid_until < today then
    update public.quotes set status = 'expired' where id = q.id;
    return 'expired';
  end if;
  update public.quotes set status = case when accept then 'accepted' else 'declined' end, decided_at = now() where id = q.id;
  select * into person from public.leads where business_id = q.business_id and id = q.lead_id for update;
  insert into public.lead_activities (business_id, lead_id, type, channel, body)
  values (q.business_id, q.lead_id, 'note', 'website', case when accept then 'Accepted the quote' else 'Declined the quote' end);
  if accept then
    -- A customer who already bought keeps the value of that first sale. This order counts on its own.
    if person.status <> 'won' then
      update public.leads set est_value = q.total where business_id = q.business_id and id = q.lead_id;
    end if;
    insert into public.orders (business_id, lead_id, quote_id, total, due_on)
    values (q.business_id, q.lead_id, q.id, q.total, q.needed_by) returning id into made;
    insert into public.order_events (business_id, order_id, kind, note) values (q.business_id, made, 'created', 'Accepted on the quote page');
    if person.status <> 'won' then
      update public.leads set status = 'won', converted_at = now(), lost_reason = null where business_id = q.business_id and id = q.lead_id;
      insert into public.lead_activities (business_id, lead_id, type, body, detail)
      values (q.business_id, q.lead_id, 'status_changed', 'Moved from ' || person.status || ' to won', jsonb_build_object('from', person.status, 'to', 'won'));
    end if;
    return 'accepted';
  end if;
  return 'declined';
end;
$$;
