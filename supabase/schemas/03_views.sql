-- Views. Always security_invoker, so row level security still applies.

-- The newest fit score for each lead. Older scores stay in lead_scores as history.
create view public.latest_lead_scores with (security_invoker = on) as
select distinct on (lead_id) *
from public.lead_scores
order by lead_id, created_at desc;
