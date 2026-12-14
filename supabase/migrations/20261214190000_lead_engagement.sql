-- Faster lead lists, and no more column for a board order nobody could set: the board sorts by priority.
-- The newest fit score for each lead. Older scores stay in lead_scores as history.
drop view public.latest_lead_scores;
create view public.latest_lead_scores with (security_invoker = on) as
select distinct on (business_id, lead_id) business_id, lead_id, fit_score
from public.lead_scores
order by business_id, lead_id, created_at desc;

-- Engagement per lead, so the app doesn't have to load every activity to show a list.
-- It must give the same result as engagement() in web/lib/scoring/index.ts. A test compares them.
create view public.lead_engagement with (security_invoker = on) as
with events as (
  select a.business_id, a.lead_id, a.type, a.occurred_at, r.points, r.daily_cap, r.half_life_days,
    row_number() over (
      partition by a.business_id, a.lead_id, a.type, (a.occurred_at at time zone 'Asia/Kolkata')::date
      order by a.occurred_at
    ) as nth_that_day
  from public.lead_activities a
  left join public.scoring_rules r on r.business_id = a.business_id and r.event_type = a.type and r.active
),
totals as (
  select business_id, lead_id,
    bool_or(type = 'opted_out') as opted_out,
    min(occurred_at) filter (where type = 'quote_requested') as first_quote_request,
    coalesce(sum(points * power(0.5::double precision, extract(epoch from now() - occurred_at)::double precision / 86400 / half_life_days))
      filter (where points is not null and occurred_at <= now() and (daily_cap is null or nth_that_day <= daily_cap)), 0) as points
  from events
  group by business_id, lead_id
)
select business_id, lead_id, opted_out, first_quote_request,
  case when opted_out then 0 else round(greatest(0, least(100, points))::numeric)::int end as engagement
from totals;

grant select on public.latest_lead_scores, public.lead_engagement to authenticated;
grant select on public.latest_lead_scores, public.lead_engagement to service_role;

alter table public.leads drop column board_position;
create index on public.leads (business_id, status);
