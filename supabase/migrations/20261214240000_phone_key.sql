-- The last ten digits of a phone number, so finding someone we already know doesn't read every lead.
update public.leads set email = lower(email) where email <> lower(email);
alter table public.leads add column phone_key text generated always as (nullif(right(regexp_replace(phone, '[^0-9]', '', 'g'), 10), '')) stored;
create index on public.leads (business_id, phone_key);
create index on public.leads (business_id, email);
create index on public.leads (business_id, instagram);
