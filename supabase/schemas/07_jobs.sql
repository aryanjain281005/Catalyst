-- Jobs the database runs by itself. A plain Postgres without pg_cron, such as the
-- one in our tests, skips them.
do $$
begin
  if not exists (select from pg_available_extensions where name = 'pg_cron') then
    return;
  end if;
  create extension if not exists pg_cron with schema pg_catalog;
  perform cron.schedule('delete-old-guests', '17 * * * *', 'select private.delete_old_guests()');
  create extension if not exists pg_net with schema extensions;
  perform cron.schedule('run-due', '* * * * *', 'select private.call_app_when_due()');
end;
$$;
