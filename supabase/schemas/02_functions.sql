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
    -- A minute's wait lets several imports of one chat be read together.
    and not exists (select from public.conversations where unread_since <= now() - interval '1 minute')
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

-- Saves one chat with everything that belongs to it, or nothing at all. It runs as the
-- signed-in user, so row level security still applies. Messages already there are skipped.
create or replace function public.import_chat(plan jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  shop uuid := (plan ->> 'business_id')::uuid;
  via text := plan ->> 'channel';
  file uuid := (plan -> 'import' ->> 'id')::uuid;
  person uuid := (plan ->> 'lead_id')::uuid;
  talk uuid;
  added int;
  is_new boolean := false;
  wrote_at timestamptz := (plan ->> 'last_out_at')::timestamptz;
begin
  -- Two imports of the same chat wait for each other.
  perform pg_advisory_xact_lock(hashtextextended(shop::text || via || (plan ->> 'title'), 0));
  if person is null then
    select c.lead_id into person from public.conversations c
      where c.business_id = shop and c.channel = via and c.title = plan ->> 'title' order by c.created_at limit 1;
  end if;
  if file is not null then
    insert into public.chat_imports (id, business_id, file_name, messages, date_from, date_to, errors)
    values (file, shop, plan -> 'import' ->> 'file_name', 0, (plan ->> 'first_at')::timestamptz, (plan ->> 'last_at')::timestamptz, coalesce(plan -> 'import' -> 'errors', '[]'));
  end if;
  if person is null then
    insert into public.leads (business_id, name, phone, source, origin, status, chat_import_id, last_contacted_at, created_at)
    values (shop, plan -> 'lead' ->> 'name', plan -> 'lead' ->> 'phone', 'whatsapp', coalesce(plan ->> 'origin', 'import'),
      case when wrote_at is null then 'new' else 'contacted' end, file, wrote_at, (plan ->> 'first_at')::timestamptz)
    returning id into person;
    insert into public.lead_activities (business_id, lead_id, type, channel, body, detail, occurred_at)
    values (shop, person, 'created', via, case when plan ->> 'origin' = 'whatsapp' then 'Wrote to your WhatsApp number' else 'Added from a WhatsApp chat' end,
      jsonb_build_object('import_id', file), (plan ->> 'first_at')::timestamptz);
    is_new := true;
  end if;
  insert into public.conversations (business_id, lead_id, channel, title) values (shop, person, via, plan ->> 'title')
    on conflict (business_id, lead_id, channel) do update set title = excluded.title
    returning id into talk;

  -- A pasted copy without times makes way for the same words from the real export.
  delete from public.messages m using jsonb_to_recordset(plan -> 'messages') as x(direction text, body text, time_known boolean)
    where m.conversation_id = talk and not m.time_known and x.time_known and x.direction = m.direction and x.body = m.body;

  insert into public.messages (business_id, conversation_id, import_id, direction, sender_label, body, original, kind, sent_at, time_known, dedupe_key)
    select shop, talk, file, x.direction, x.sender_label, x.body, x.original, x.kind, x.sent_at, x.time_known, x.dedupe_key
    from jsonb_to_recordset(plan -> 'messages') as x(direction text, sender_label text, body text, original text, kind text, sent_at timestamptz, time_known boolean, dedupe_key text)
    -- Pasted words that a real export already brought are not new.
    where x.time_known or not exists (
      select from public.messages m where m.conversation_id = talk and m.time_known and m.direction = x.direction and m.body = x.body)
    on conflict (conversation_id, dedupe_key) do nothing;
  get diagnostics added = row_count;

  if file is not null then
    if added = 0 then delete from public.chat_imports where id = file and business_id = shop;
    else update public.chat_imports set messages = added where id = file and business_id = shop;
    end if;
  end if;
  if added > 0 then
    update public.conversations set
      first_at = (select min(sent_at) from public.messages where conversation_id = talk),
      last_at = (select max(sent_at) from public.messages where conversation_id = talk),
      last_in_at = (select max(sent_at) from public.messages where conversation_id = talk and direction = 'in' and kind <> 'system' and time_known),
      -- Old chats are kept, but nobody needs suggestions from them.
      unread_since = case when (plan ->> 'last_at')::timestamptz > now() - interval '60 days' then now() else unread_since end
      where id = talk;
    -- One reply a day counts towards engagement, and never one that is already on the timeline.
    insert into public.lead_activities (business_id, lead_id, type, channel, body, detail, occurred_at)
      select shop, person, 'reply_received', via, 'Replied in the chat', jsonb_build_object('import_id', file), r.at
      from (select value::timestamptz as at from jsonb_array_elements_text(plan -> 'replies')) r
      where not exists (
        select from public.lead_activities a where a.business_id = shop and a.lead_id = person and a.type = 'reply_received'
          and (a.occurred_at at time zone 'Asia/Kolkata')::date = (r.at at time zone 'Asia/Kolkata')::date);
    if wrote_at is not null and not is_new then
      insert into public.lead_activities (business_id, lead_id, type, body, detail, occurred_at)
        select shop, person, 'status_changed', 'Moved from new to contacted', '{"from": "new", "to": "contacted"}', wrote_at
        from public.leads where id = person and business_id = shop and status = 'new';
      update public.leads set last_contacted_at = greatest(last_contacted_at, wrote_at), status = case when status = 'new' then 'contacted' else status end
        where id = person and business_id = shop;
    end if;
  end if;
  return jsonb_build_object('lead_id', person, 'conversation_id', talk, 'import_id', case when added > 0 then file end, 'added', added, 'new_lead', is_new);
end;
$$;

-- Takes one imported file back out: its messages, and leads it added that nobody has worked on since.
create or replace function public.remove_chat_import(file uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  talks uuid[];
  gone_messages int;
  gone_leads int;
begin
  if not exists (select from public.chat_imports where id = file) then return null; end if;
  select coalesce(array_agg(distinct conversation_id), '{}') into talks from public.messages where import_id = file;
  -- A suggestion can't outlive the words it quotes.
  delete from public.extractions where message_id in (select id from public.messages where import_id = file);
  delete from public.messages where import_id = file;
  get diagnostics gone_messages = row_count;
  delete from public.lead_activities a where a.detail ->> 'import_id' = file::text
    and a.lead_id in (select lead_id from public.conversations where id = any (talks));
  delete from public.conversations c where c.id = any (talks) and not exists (select from public.messages m where m.conversation_id = c.id);
  update public.conversations c set
    first_at = (select min(sent_at) from public.messages where conversation_id = c.id),
    last_at = (select max(sent_at) from public.messages where conversation_id = c.id),
    last_in_at = (select max(sent_at) from public.messages where conversation_id = c.id and direction = 'in' and kind <> 'system' and time_known)
    where c.id = any (talks);
  delete from public.leads l where l.chat_import_id = file
    and l.email is null and l.instagram is null and l.campaign_id is null and l.interest = '' and l.est_value = 0
    and not exists (select from public.conversations c where c.lead_id = l.id)
    and not exists (select from public.lead_activities a where a.lead_id = l.id)
    and not exists (select from public.sequences s where s.lead_id = l.id);
  get diagnostics gone_leads = row_count;
  delete from public.chat_imports where id = file;
  return jsonb_build_object('messages', gone_messages, 'leads', gone_leads);
end;
$$;

-- The public quote page. Anyone with the token sees this quote's public fields and nothing else.
-- Opening it the first time marks it viewed, and an old offer turns expired.
create or replace function public.quote_by_token(token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  q public.quotes;
  today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  select * into q from public.quotes where quotes.token = quote_by_token.token and status <> 'draft';
  if not found then
    return null;
  end if;
  if q.status in ('sent', 'viewed') and q.valid_until < today then
    update public.quotes set status = 'expired' where id = q.id returning * into q;
  elsif q.status = 'sent' then
    update public.quotes set status = 'viewed', viewed_at = now() where id = q.id returning * into q;
  end if;
  return (
    select jsonb_build_object(
      'status', q.status, 'shop', b.name, 'upi_id', b.upi_id,
      'customer', split_part(l.name, ' ', 1), 'language', coalesce(l.language, b.language),
      'items', coalesce((select jsonb_agg(jsonb_build_object('description', i.description, 'qty', i.qty, 'unit_price', i.unit_price, 'line_total', i.line_total) order by i.position)
        from public.quote_items i where i.business_id = q.business_id and i.quote_id = q.id), '[]'),
      'subtotal', q.subtotal, 'discount', q.discount, 'total', q.total, 'advance_pct', q.advance_pct,
      'advance', round(q.total * q.advance_pct / 100.0)::integer,
      'valid_until', q.valid_until, 'needed_by', q.needed_by, 'notes', q.notes, 'short_id', upper(left(q.id::text, 8)),
      'paid', coalesce((select o.paid from public.orders o where o.quote_id = q.id), 0), 'payment_link_url', q.payment_link_url
    )
    from public.businesses b, public.leads l
    where b.id = q.business_id and l.business_id = q.business_id and l.id = q.lead_id
  );
end;
$$;

-- The customer says yes or no on the quote page. Yes makes the order and marks the lead won,
-- all at once. Returns the quote's status afterwards.
create or replace function public.decide_quote(token text, accept boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  q public.quotes;
  person public.leads;
  made uuid;
  today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  select * into q from public.quotes where quotes.token = decide_quote.token and status <> 'draft' for update;
  if not found then
    return null;
  end if;
  if q.status not in ('sent', 'viewed') then
    return q.status;
  end if;
  if q.valid_until < today then
    update public.quotes set status = 'expired' where id = q.id;
    return 'expired';
  end if;
  update public.quotes set status = case when accept then 'accepted' else 'declined' end, decided_at = now() where id = q.id;
  select * into person from public.leads where business_id = q.business_id and id = q.lead_id for update;
  insert into public.lead_activities (business_id, lead_id, type, channel, body)
  values (q.business_id, q.lead_id, 'note', 'website', case when accept then 'Accepted the quote' else 'Declined the quote' end);
  if accept then
    -- A customer who already bought keeps the value of that first sale. This order counts on its own.
    if person.status <> 'won' then
      update public.leads set est_value = q.total where business_id = q.business_id and id = q.lead_id;
    end if;
    insert into public.orders (business_id, lead_id, quote_id, total, due_on)
    values (q.business_id, q.lead_id, q.id, q.total, q.needed_by) returning id into made;
    insert into public.order_events (business_id, order_id, kind, note) values (q.business_id, made, 'created', 'Accepted on the quote page');
    if person.status <> 'won' then
      update public.leads set status = 'won', converted_at = now(), lost_reason = null where business_id = q.business_id and id = q.lead_id;
      insert into public.lead_activities (business_id, lead_id, type, body, detail)
      values (q.business_id, q.lead_id, 'status_changed', 'Moved from ' || person.status || ' to won', jsonb_build_object('from', person.status, 'to', 'won'));
    end if;
    return 'accepted';
  end if;
  return 'declined';
end;
$$;
