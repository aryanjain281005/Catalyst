-- A lead with no website data used to be stored as zero visits and zero seconds,
-- which the model read as "not interested". Unknown is now null.
alter table public.leads
  alter column visits drop not null, alter column visits drop default,
  alter column time_on_site drop not null, alter column time_on_site drop default,
  alter column pages_per_visit drop not null, alter column pages_per_visit drop default;

-- Which facts a score could use.
alter table public.lead_scores
  add column basis text not null default 'website_and_source' check (basis in ('website_and_source', 'source_only'));

-- All zeros meant nobody measured it. Those leads lose their wrong score and are scored again.
delete from public.lead_scores s using public.leads l
  where l.id = s.lead_id and l.visits = 0 and l.time_on_site = 0 and l.pages_per_visit = 0;
update public.leads set visits = null, time_on_site = null, pages_per_visit = null
  where visits = 0 and time_on_site = 0 and pages_per_visit = 0;

-- A view keeps the columns it had when it was created, so make it again.
drop view public.latest_lead_scores;
create view public.latest_lead_scores with (security_invoker = on) as
select distinct on (lead_id) *
from public.lead_scores
order by lead_id, created_at desc;
grant select on public.latest_lead_scores to authenticated;
