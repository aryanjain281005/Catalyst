-- Messages and posts can now really go out, not only in the demo.
alter table public.followup_messages drop constraint followup_messages_status_check;
alter table public.followup_messages add constraint followup_messages_status_check check (status in ('draft', 'approved', 'scheduled', 'sent', 'sent_mock', 'failed', 'replied', 'cancelled'));
alter table public.followup_messages
  add column channel_action text check (channel_action in ('whatsapp_link', 'mailto', 'copied', 'resend')),
  add column error text;

alter table public.social_posts drop constraint social_posts_status_check;
alter table public.social_posts add constraint social_posts_status_check check (status in ('draft', 'approved', 'scheduled', 'posted', 'posted_mock'));
