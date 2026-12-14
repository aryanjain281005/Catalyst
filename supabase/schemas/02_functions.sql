-- Functions. Trigger functions live in a private schema so the API cannot call them.

create schema if not exists private;

create or replace function private.sync_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id, full_name, email)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''), coalesce(new.email, ''))
  on conflict (user_id) do update
    set full_name = excluded.full_name,
        email = excluded.email;
  return new;
end;
$$;

revoke all on function private.sync_profile() from public, anon, authenticated;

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
