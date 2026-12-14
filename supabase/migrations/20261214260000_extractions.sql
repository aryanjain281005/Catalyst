-- The chat reader: what AI found in a chat, with its evidence, and the queue of chats to read.
alter table public.leads add column lost_reason text check (lost_reason in ('price', 'timing', 'went_elsewhere', 'no_reply', 'spec_mismatch', 'other'));
alter table public.conversations add column unread_since timestamptz;
alter table public.conversations add column read_until timestamptz;
alter table public.messages add unique (business_id, id);

-- What AI read in a chat, always with the words it comes from. A person decides about most of it.
create table public.extractions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  conversation_id uuid not null,
  lead_id uuid not null,
  -- The message that says it. Empty once that message is gone.
  message_id uuid,
  type text not null check (type in ('requirement', 'price_quoted', 'order_confirmed', 'advance_paid', 'delivered', 'occasion', 'lost_signal', 'complaint', 'open_question', 'owner_answer')),
  fact jsonb not null default '{}',
  quote text not null check (char_length(quote) between 1 and 300),
  said_at timestamptz not null,
  status text not null default 'proposed' check (status in ('proposed', 'accepted', 'edited', 'rejected', 'auto')),
  recorded boolean not null default false,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (business_id, conversation_id) references public.conversations (business_id, id) on delete cascade,
  foreign key (business_id, lead_id) references public.leads (business_id, id) on delete cascade,
  foreign key (business_id, message_id) references public.messages (business_id, id) on delete set null (message_id)
);

create index on public.conversations (unread_since) where unread_since is not null;
create index on public.extractions (business_id, status, created_at desc);
create index on public.extractions (business_id, lead_id);
create index on public.extractions (business_id, conversation_id);
create index on public.extractions (business_id, message_id);

alter table public.extractions enable row level security;
create policy "Manage rows of own business" on public.extractions for all to authenticated
  using (business_id in (select id from public.businesses where owner_id = (select auth.uid())))
  with check (business_id in (select id from public.businesses where owner_id = (select auth.uid())));
revoke all on public.extractions from anon, authenticated;
grant select, insert, update, delete on public.extractions to authenticated, service_role;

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
    values (shop, plan -> 'lead' ->> 'name', plan -> 'lead' ->> 'phone', 'whatsapp', 'import',
      case when wrote_at is null then 'new' else 'contacted' end, file, wrote_at, (plan ->> 'first_at')::timestamptz)
    returning id into person;
    insert into public.lead_activities (business_id, lead_id, type, channel, body, detail, occurred_at)
    values (shop, person, 'created', via, 'Added from a WhatsApp chat', jsonb_build_object('import_id', file), (plan ->> 'first_at')::timestamptz);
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
