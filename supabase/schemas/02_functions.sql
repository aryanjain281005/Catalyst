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
