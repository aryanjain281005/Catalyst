-- A brief for each post's poster image, written by a fifth campaign agent or from the post itself.
alter table public.businesses add column brand_colours text[] not null default '{}' check (cardinality(brand_colours) <= 6);
alter table public.social_posts add column poster_brief jsonb;
alter table public.campaign_runs drop constraint campaign_runs_current_step_check;
alter table public.campaign_runs add constraint campaign_runs_current_step_check
  check (current_step in ('supervisor', 'researcher', 'writer', 'reviewer', 'designer', 'done'));
