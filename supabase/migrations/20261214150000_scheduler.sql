-- Sending now has two steps, so a message is claimed before it goes out. "due" waits
-- for the owner's click, because WhatsApp and social posts can't be sent for them.
alter table public.followup_messages drop constraint followup_messages_status_check;
alter table public.followup_messages add constraint followup_messages_status_check check (status in ('draft', 'approved', 'scheduled', 'due', 'sending', 'sent', 'sent_mock', 'failed', 'replied', 'cancelled'));
alter table public.followup_messages add column claimed_at timestamptz;
alter table public.social_posts drop constraint social_posts_status_check;
alter table public.social_posts add constraint social_posts_status_check check (status in ('draft', 'approved', 'scheduled', 'due', 'posted', 'posted_mock'));

-- The job that runs every minute looks across all businesses.
create index on public.followup_messages (scheduled_at) where status = 'scheduled';
create index on public.followup_messages (claimed_at) where status = 'sending';
create index on public.social_posts (scheduled_at) where status = 'scheduled';

-- The scheduled job acts for every business, on the server only.
grant select, insert, update, delete on
  public.businesses, public.segments, public.campaigns, public.campaign_runs,
  public.campaign_metrics, public.leads, public.lead_scores, public.scoring_rules,
  public.lead_activities, public.sequences, public.followup_messages, public.content_items,
  public.social_posts, public.insights, public.copilot_messages, public.ai_generations
to service_role;

-- Tells the web app that something is due, but only when something is. The app's
-- address and the shared secret live in Vault as app_url and cron_secret.
create or replace function private.call_app_when_due()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  app_url text;
  secret text;
begin
  if not exists (select from public.followup_messages where status = 'scheduled' and scheduled_at <= now())
    and not exists (select from public.followup_messages where status = 'sending' and claimed_at < now() - interval '10 minutes')
    and not exists (select from public.social_posts where status = 'scheduled' and scheduled_at <= now())
  then
    return false;
  end if;
  select decrypted_secret into app_url from vault.decrypted_secrets where name = 'app_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'cron_secret';
  if app_url is null or secret is null then
    return false;
  end if;
  perform net.http_post(
    url := rtrim(app_url, '/') || '/api/cron/run-due',
    body := '{}'::jsonb,
    headers := jsonb_build_object('content-type', 'application/json', 'authorization', 'Bearer ' || secret),
    timeout_milliseconds := 55000
  );
  return true;
end;
$$;

revoke all on function private.call_app_when_due() from public, anon, authenticated;

-- A plain Postgres without pg_cron, such as the one in our tests, skips this.
do $$
begin
  if not exists (select from pg_available_extensions where name = 'pg_cron') then
    return;
  end if;
  create extension if not exists pg_net with schema extensions;
  perform cron.schedule('run-due', '* * * * *', 'select private.call_app_when_due()');
end;
$$;
