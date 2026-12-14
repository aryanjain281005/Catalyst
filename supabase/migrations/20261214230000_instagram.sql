-- People who write on Instagram often share only their username, so that is enough for a lead and a follow-up.
alter table public.leads add column instagram text check (instagram ~ '^[a-z0-9._]{1,30}$');
alter table public.followup_messages drop constraint followup_messages_channel_check;
alter table public.followup_messages add constraint followup_messages_channel_check check (channel in ('email', 'whatsapp', 'instagram', 'linkedin'));
alter table public.message_tests drop constraint message_tests_channel_check;
alter table public.message_tests add constraint message_tests_channel_check check (channel in ('email', 'whatsapp', 'instagram', 'linkedin'));
