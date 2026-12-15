-- Quotes and orders. Products move from a list on the business into their own table.
alter table public.businesses add column upi_id text check (upi_id ~ '^[A-Za-z0-9._-]{2,255}@[A-Za-z][A-Za-z0-9.]{1,63}$');

-- What the business sells. Rows are switched off rather than deleted, so old quotes keep their link.
create table public.products (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  unit text not null default '' check (char_length(unit) <= 40),
  -- Whole rupees, like every amount in the app.
  unit_price integer not null check (unit_price between 0 and 10000000),
  options jsonb not null default '{}',
  active boolean not null default true,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  unique (business_id, id)
);

-- A quote can point at the suggestion it was made from.
alter table public.extractions add unique (business_id, id);

-- A price offer a customer can open with a link. The token is the only key to the public page.
create table public.quotes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  lead_id uuid not null,
  token text not null unique check (token ~ '^[A-Za-z0-9_-]{22}$'),
  status text not null default 'draft' check (status in ('draft', 'sent', 'viewed', 'accepted', 'declined', 'expired')),
  subtotal integer not null check (subtotal between 0 and 100000000),
  discount integer not null default 0 check (discount between 0 and subtotal),
  total integer not null check (total = subtotal - discount),
  advance_pct integer not null default 50 check (advance_pct between 0 and 100),
  valid_until date not null,
  needed_by date,
  notes text not null default '' check (char_length(notes) <= 1000),
  created_from_extraction uuid,
  -- Set only when the optional Razorpay keys are.
  payment_link_id text unique,
  payment_link_url text,
  sent_at timestamptz,
  viewed_at timestamptz,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, lead_id) references public.leads (business_id, id) on delete cascade,
  foreign key (business_id, created_from_extraction) references public.extractions (business_id, id) on delete set null (created_from_extraction)
);

create table public.quote_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  quote_id uuid not null,
  -- Empty for a line the owner typed, or once the product is gone. The description stays.
  product_id uuid,
  description text not null check (char_length(description) between 1 and 200),
  qty integer not null check (qty between 1 and 100000),
  unit_price integer not null check (unit_price between 0 and 10000000),
  line_total integer not null,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  check (line_total = qty * unit_price),
  foreign key (business_id, quote_id) references public.quotes (business_id, id) on delete cascade,
  foreign key (business_id, product_id) references public.products (business_id, id) on delete set null (product_id)
);

-- One per accepted quote, or added by the owner.
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  lead_id uuid not null,
  quote_id uuid unique,
  status text not null default 'confirmed' check (status in ('confirmed', 'advance_paid', 'in_production', 'ready', 'delivered', 'cancelled')),
  total integer not null check (total between 0 and 100000000),
  paid integer not null default 0 check (paid between 0 and total),
  due_on date,
  delivered_on date,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, lead_id) references public.leads (business_id, id) on delete cascade,
  foreign key (business_id, quote_id) references public.quotes (business_id, id) on delete set null (quote_id)
);

create table public.order_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  order_id uuid not null,
  kind text not null check (kind in ('created', 'payment', 'status', 'note')),
  amount integer check (amount between 1 and 100000000),
  note text not null default '' check (char_length(note) <= 500),
  -- A payment's id at Razorpay, so a repeated webhook can't count it twice.
  external_id text,
  at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (business_id, external_id),
  foreign key (business_id, order_id) references public.orders (business_id, id) on delete cascade
);

create unique index on public.products (business_id, lower(name)) where active;
create index on public.quotes (business_id, lead_id);
create index on public.quotes (business_id, created_from_extraction);
create index on public.quote_items (business_id, quote_id);
create index on public.quote_items (business_id, product_id);
create index on public.orders (business_id, lead_id);
create index on public.order_events (business_id, order_id);

-- Every product in the old list becomes a row, in the same order. Names that repeat keep only the first.
insert into public.products (business_id, name, unit, unit_price, position)
select distinct on (b.id, lower(trim(p.value ->> 'name')))
  b.id, left(trim(p.value ->> 'name'), 120), left(coalesce(p.value ->> 'unit', ''), 40),
  greatest(0, least(10000000, round((p.value ->> 'price')::numeric)))::integer, (p.ordinality - 1)::integer
from public.businesses b, jsonb_array_elements(b.products) with ordinality p
where jsonb_typeof(p.value) = 'object' and coalesce(trim(p.value ->> 'name'), '') <> '' and (p.value ->> 'price') ~ '^[0-9]+(\.[0-9]+)?$'
order by b.id, lower(trim(p.value ->> 'name')), p.ordinality;

alter table public.businesses drop column products;

alter table public.products enable row level security;
create policy "Manage rows of own business" on public.products for all to authenticated
  using (business_id in (select id from public.businesses where owner_id = (select auth.uid())))
  with check (business_id in (select id from public.businesses where owner_id = (select auth.uid())));
revoke all on public.products from anon, authenticated;
grant select, insert, update, delete on public.products to authenticated, service_role;

alter table public.quotes enable row level security;
create policy "Manage rows of own business" on public.quotes for all to authenticated
  using (business_id in (select id from public.businesses where owner_id = (select auth.uid())))
  with check (business_id in (select id from public.businesses where owner_id = (select auth.uid())));
revoke all on public.quotes from anon, authenticated;
grant select, insert, update, delete on public.quotes to authenticated, service_role;

alter table public.quote_items enable row level security;
create policy "Manage rows of own business" on public.quote_items for all to authenticated
  using (business_id in (select id from public.businesses where owner_id = (select auth.uid())))
  with check (business_id in (select id from public.businesses where owner_id = (select auth.uid())));
revoke all on public.quote_items from anon, authenticated;
grant select, insert, update, delete on public.quote_items to authenticated, service_role;

alter table public.orders enable row level security;
create policy "Manage rows of own business" on public.orders for all to authenticated
  using (business_id in (select id from public.businesses where owner_id = (select auth.uid())))
  with check (business_id in (select id from public.businesses where owner_id = (select auth.uid())));
revoke all on public.orders from anon, authenticated;
grant select, insert, update, delete on public.orders to authenticated, service_role;

alter table public.order_events enable row level security;
create policy "Manage rows of own business" on public.order_events for all to authenticated
  using (business_id in (select id from public.businesses where owner_id = (select auth.uid())))
  with check (business_id in (select id from public.businesses where owner_id = (select auth.uid())));
revoke all on public.order_events from anon, authenticated;
grant select, insert, update, delete on public.order_events to authenticated, service_role;

-- The public quote page. Anyone with the token sees this quote's public fields and nothing else.
-- Opening it the first time marks it viewed, and an old offer turns expired.
create or replace function public.quote_by_token(token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  q public.quotes;
  today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  select * into q from public.quotes where quotes.token = quote_by_token.token and status <> 'draft';
  if not found then
    return null;
  end if;
  if q.status in ('sent', 'viewed') and q.valid_until < today then
    update public.quotes set status = 'expired' where id = q.id returning * into q;
  elsif q.status = 'sent' then
    update public.quotes set status = 'viewed', viewed_at = now() where id = q.id returning * into q;
  end if;
  return (
    select jsonb_build_object(
      'status', q.status, 'shop', b.name, 'upi_id', b.upi_id,
      'customer', split_part(l.name, ' ', 1), 'language', coalesce(l.language, b.language),
      'items', coalesce((select jsonb_agg(jsonb_build_object('description', i.description, 'qty', i.qty, 'unit_price', i.unit_price, 'line_total', i.line_total) order by i.position)
        from public.quote_items i where i.business_id = q.business_id and i.quote_id = q.id), '[]'),
      'subtotal', q.subtotal, 'discount', q.discount, 'total', q.total, 'advance_pct', q.advance_pct,
      'advance', round(q.total * q.advance_pct / 100.0)::integer,
      'valid_until', q.valid_until, 'needed_by', q.needed_by, 'notes', q.notes, 'short_id', upper(left(q.id::text, 8)),
      'paid', coalesce((select o.paid from public.orders o where o.quote_id = q.id), 0), 'payment_link_url', q.payment_link_url
    )
    from public.businesses b, public.leads l
    where b.id = q.business_id and l.business_id = q.business_id and l.id = q.lead_id
  );
end;
$$;

-- The customer says yes or no on the quote page. Yes makes the order and marks the lead won,
-- all at once. Returns the quote's status afterwards.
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
    update public.leads set est_value = q.total where business_id = q.business_id and id = q.lead_id;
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

-- The quote page has no signed-in user. The token is its key, and these two return or change one quote only.
revoke all on function public.quote_by_token(text), public.decide_quote(text, boolean) from public;
grant execute on function public.quote_by_token(text), public.decide_quote(text, boolean) to anon, authenticated, service_role;
