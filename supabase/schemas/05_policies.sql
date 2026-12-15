-- Row level security: a signed-in user reaches only their own business.

alter table public.profiles enable row level security;
create policy "Read own profile" on public.profiles
  for select to authenticated using (user_id = (select auth.uid()));

alter table public.businesses enable row level security;
create policy "Manage own business" on public.businesses
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

do $$
declare
  t text;
begin
  foreach t in array array[
    'segments', 'campaigns', 'campaign_runs', 'campaign_metrics', 'chat_imports', 'leads', 'conversations', 'messages', 'extractions', 'business_facts', 'open_question_log', 'products', 'quotes', 'quote_items', 'orders', 'order_events', 'actions', 'push_subscriptions', 'review_requests', 'referral_codes', 'lead_scores', 'fit_models',
    'scoring_rules', 'lead_activities', 'sequences', 'message_tests', 'followup_messages', 'content_items',
    'social_posts', 'insights', 'copilot_messages', 'ai_generations'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "Manage rows of own business" on public.%I for all to authenticated
         using (business_id in (select id from public.businesses where owner_id = (select auth.uid())))
         with check (business_id in (select id from public.businesses where owner_id = (select auth.uid())))', t);
  end loop;
end;
$$;

-- The shared calendar (no business) is readable by every signed-in owner. Owners change only their own rows.
alter table public.occasions enable row level security;
create policy "Read shared and own occasions" on public.occasions for select to authenticated
  using (business_id is null or business_id in (select id from public.businesses where owner_id = (select auth.uid())));
create policy "Add own occasions" on public.occasions for insert to authenticated
  with check (business_id in (select id from public.businesses where owner_id = (select auth.uid())));
create policy "Change own occasions" on public.occasions for update to authenticated
  using (business_id in (select id from public.businesses where owner_id = (select auth.uid())))
  with check (business_id in (select id from public.businesses where owner_id = (select auth.uid())));
create policy "Remove own occasions" on public.occasions for delete to authenticated
  using (business_id in (select id from public.businesses where owner_id = (select auth.uid())));
