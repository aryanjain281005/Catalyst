-- Triggers: keep public.profiles in step with auth.users.

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.sync_profile();

create trigger on_auth_user_updated
  after update of email, raw_user_meta_data on auth.users
  for each row execute function private.sync_profile();
