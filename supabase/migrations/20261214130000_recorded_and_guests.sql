-- Marks AI text that is a saved answer from an earlier run, so it is always labelled.
alter table public.lead_scores add column recorded boolean not null default false;
alter table public.followup_messages add column recorded boolean not null default false;
alter table public.content_items add column recorded boolean not null default false;
alter table public.social_posts add column recorded boolean not null default false;
alter table public.insights add column recorded boolean not null default false;
alter table public.copilot_messages add column recorded boolean not null default false;

drop view public.latest_lead_scores;
create view public.latest_lead_scores with (security_invoker = on) as
select distinct on (lead_id) *
from public.lead_scores
order by lead_id, created_at desc;
grant select on public.latest_lead_scores to authenticated;

-- Guests get their own copy of the sample business. It is deleted after two days,
-- together with everything in it.
create or replace function private.delete_old_guests()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  deleted int;
begin
  delete from auth.users where is_anonymous and created_at < now() - interval '48 hours';
  get diagnostics deleted = row_count;
  return deleted;
end;
$$;

revoke all on function private.delete_old_guests() from public, anon, authenticated;

-- Jobs the database runs by itself. A plain Postgres without pg_cron, such as the
-- one in our tests, skips them.
do $$
begin
  if not exists (select from pg_available_extensions where name = 'pg_cron') then
    return;
  end if;
  create extension if not exists pg_cron with schema pg_catalog;
  perform cron.schedule('delete-old-guests', '17 * * * *', 'select private.delete_old_guests()');
end;
$$;
