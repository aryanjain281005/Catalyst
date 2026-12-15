-- Grants: signed-in users only. Anonymous visitors get nothing.

revoke all on all tables in schema public from anon, authenticated;
grant select on public.profiles, public.latest_lead_scores, public.lead_engagement to authenticated;
grant select, insert, update, delete on
  public.businesses, public.segments, public.campaigns, public.campaign_runs,
  public.campaign_metrics, public.chat_imports, public.leads, public.conversations, public.messages, public.extractions, public.business_facts, public.open_question_log, public.products, public.quotes, public.quote_items, public.orders, public.order_events, public.actions, public.push_subscriptions, public.review_requests, public.referral_codes, public.occasions, public.lead_scores, public.fit_models, public.scoring_rules,
  public.lead_activities, public.sequences, public.message_tests, public.followup_messages, public.content_items,
  public.social_posts, public.insights, public.copilot_messages, public.ai_generations
to authenticated;

-- The scheduled job acts for every business, on the server only.
grant select on public.latest_lead_scores, public.lead_engagement to service_role;
grant select, insert, update, delete on
  public.businesses, public.segments, public.campaigns, public.campaign_runs,
  public.campaign_metrics, public.chat_imports, public.leads, public.conversations, public.messages, public.extractions, public.business_facts, public.open_question_log, public.products, public.quotes, public.quote_items, public.orders, public.order_events, public.actions, public.push_subscriptions, public.review_requests, public.referral_codes, public.occasions, public.lead_scores, public.fit_models, public.scoring_rules,
  public.lead_activities, public.sequences, public.message_tests, public.followup_messages, public.content_items,
  public.social_posts, public.insights, public.copilot_messages, public.ai_generations
to service_role;

-- Functions are open to everyone by default.
revoke all on function public.import_chat(jsonb), public.remove_chat_import(uuid) from public, anon;
grant execute on function public.import_chat(jsonb), public.remove_chat_import(uuid) to authenticated, service_role;

-- The quote page has no signed-in user. The token is its key, and these two return or change one quote only.
revoke all on function public.quote_by_token(text), public.decide_quote(text, boolean) from public;
grant execute on function public.quote_by_token(text), public.decide_quote(text, boolean) to anon, authenticated, service_role;
