-- A public enquiry form per business, and a short code per campaign for its links.
-- The random defaults also give every existing row its own value.
alter table public.businesses add column public_slug text not null unique default 'shop-' || substr(md5(random()::text), 1, 10) check (public_slug ~ '^[a-z0-9][a-z0-9-]{1,59}$');
alter table public.campaigns add column code text not null default upper(substr(md5(random()::text), 1, 6)) check (code ~ '^[A-Z0-9]{2,12}$');
alter table public.campaigns add unique (business_id, code);
