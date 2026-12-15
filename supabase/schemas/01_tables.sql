-- Tables. Every business-owned table carries business_id, and child tables use
-- composite foreign keys (business_id, x_id) so a row can never point at a
-- record that belongs to another business.

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  email text not null default '',
  created_at timestamptz not null default now()
);

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  website text,
  city text not null default '',
  audience text not null default '',
  tone text not null default '',
  voice_examples text not null default '',
  -- What customers are written to in. Hinglish is Hindi in Latin letters.
  language text not null default 'english' check (language in ('english', 'hindi', 'hinglish')),
  brand_colours text[] not null default '{}' check (cardinality(brand_colours) <= 6),
  -- Keep the full text of imported chats, with phone numbers and emails. Off unless the owner asks for it.
  keep_chat_text boolean not null default false,
  -- Where customers pay an advance. A UPI app opens with it; nothing here can confirm a payment.
  upi_id text check (upi_id ~ '^[A-Za-z0-9._-]{2,255}@[A-Za-z][A-Za-z0-9.]{1,63}$'),
  -- Where customers leave a review, such as the shop's Google review link.
  review_url text check (review_url ~ '^https://[^\s]+$' and char_length(review_url) <= 500),
  -- Meta's id for the shop's WhatsApp number. Messages sent to that number arrive through the webhook.
  whatsapp_number_id text unique check (whatsapp_number_id ~ '^[0-9]{5,20}$'),
  is_demo boolean not null default false,
  -- The address of the public enquiry form. The app writes a readable one.
  public_slug text not null unique default 'shop-' || substr(md5(random()::text), 1, 10) check (public_slug ~ '^[a-z0-9][a-z0-9-]{1,59}$'),
  created_at timestamptz not null default now()
);

create table public.segments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null,
  filter jsonb not null default '{}',
  created_at timestamptz not null default now(),
  unique (business_id, id)
);

create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  segment_id uuid,
  name text not null,
  -- Goes in a form link, so its leads are credited to this campaign.
  code text not null default upper(substr(md5(random()::text), 1, 6)) check (code ~ '^[A-Z0-9]{2,12}$'),
  goal text not null default '',
  brief jsonb not null default '{}',
  budget numeric(12, 2) not null default 0 check (budget >= 0),
  starts_on date,
  ends_on date,
  status text not null default 'draft' check (status in ('draft', 'active', 'completed')),
  created_by text not null default 'user' check (created_by in ('user', 'ai', 'demo')),
  created_at timestamptz not null default now(),
  unique (business_id, id),
  unique (business_id, code),
  foreign key (business_id, segment_id) references public.segments (business_id, id) on delete set null (segment_id)
);

create table public.campaign_runs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  segment_id uuid,
  campaign_id uuid,
  status text not null default 'running' check (status in ('running', 'completed', 'failed')),
  current_step text not null default 'supervisor' check (current_step in ('supervisor', 'researcher', 'writer', 'reviewer', 'designer', 'done')),
  revision_count int not null default 0,
  input jsonb not null default '{}',
  created_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, segment_id) references public.segments (business_id, id) on delete set null (segment_id),
  foreign key (business_id, campaign_id) references public.campaigns (business_id, id) on delete set null (campaign_id)
);

create table public.campaign_metrics (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  campaign_id uuid not null,
  day date not null,
  impressions int not null default 0,
  clicks int not null default 0,
  spend numeric(12, 2) not null default 0,
  created_at timestamptz not null default now(),
  unique (campaign_id, day),
  foreign key (business_id, campaign_id) references public.campaigns (business_id, id) on delete cascade
);

-- One row for each chat file the owner imported.
create table public.chat_imports (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  file_name text not null check (char_length(file_name) between 1 and 300),
  chats int not null default 1 check (chats >= 0),
  messages int not null default 0 check (messages >= 0),
  date_from timestamptz,
  date_to timestamptz,
  -- What was left out, such as photos.
  errors jsonb not null default '[]',
  created_at timestamptz not null default now(),
  unique (business_id, id)
);

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  campaign_id uuid,
  name text not null check (char_length(name) between 1 and 160),
  email text,
  phone text,
  -- Their Instagram username, without the @.
  instagram text check (instagram ~ '^[a-z0-9._]{1,30}$'),
  source text not null default 'website' check (source in ('website', 'instagram', 'whatsapp', 'referral', 'google', 'import')),
  origin text not null default 'form' check (origin in ('landing_page', 'form', 'chat', 'import', 'whatsapp')),
  status text not null default 'new' check (status in ('new', 'contacted', 'qualified', 'proposal', 'won', 'lost')),
  interest text not null default '',
  est_value numeric(12, 2) not null default 0 check (est_value >= 0),
  -- Null when nobody noted who is buying.
  buyer_type text check (buyer_type in ('individual', 'student_club', 'business', 'event_organiser')),
  -- Null means the same language as the business.
  language text check (language in ('english', 'hindi', 'hinglish')),
  -- Website numbers are null when nobody measured them, which is not the same as zero.
  visits int check (visits >= 0),
  time_on_site int check (time_on_site >= 0),
  pages_per_visit numeric(6, 2) check (pages_per_visit >= 0),
  do_not_email boolean not null default false,
  last_contacted_at timestamptz,
  converted_at timestamptz,
  lost_reason text check (lost_reason in ('price', 'timing', 'went_elsewhere', 'no_reply', 'spec_mismatch', 'other')),
  is_demo boolean not null default false,
  -- The chat file that added this lead, if one did.
  chat_import_id uuid,
  -- The customer whose referral link brought this lead.
  referred_by uuid,
  -- Agreed to offers and reminders. Reorder and occasion reminders need it.
  marketing_ok boolean not null default false,
  created_at timestamptz not null default now(),
  -- The last ten digits, so the same person is found however the number was typed.
  phone_key text generated always as (nullif(right(regexp_replace(phone, '[^0-9]', '', 'g'), 10), '')) stored,
  unique (business_id, id),
  foreign key (business_id, campaign_id) references public.campaigns (business_id, id) on delete set null (campaign_id),
  foreign key (business_id, chat_import_id) references public.chat_imports (business_id, id) on delete set null (chat_import_id),
  foreign key (business_id, referred_by) references public.leads (business_id, id) on delete set null (referred_by),
  check (referred_by is null or referred_by <> id)
);

-- One chat with one lead on one channel.
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  lead_id uuid not null,
  channel text not null default 'whatsapp' check (channel in ('whatsapp', 'instagram')),
  -- The name the owner saved the contact under. A later export of the same chat carries it again.
  title text not null check (char_length(title) between 1 and 200),
  first_at timestamptz,
  last_at timestamptz,
  -- When the customer last wrote, so a follow-up is never sent on top of their reply.
  last_in_at timestamptz,
  -- When messages came that the chat reader hasn't read. A time ahead means it waits until then.
  unread_since timestamptz,
  -- The reader has seen every message saved up to here.
  read_until timestamptz,
  created_at timestamptz not null default now(),
  unique (business_id, id),
  unique (business_id, lead_id, channel),
  foreign key (business_id, lead_id) references public.leads (business_id, id) on delete cascade
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  conversation_id uuid not null,
  -- Null when the chat was pasted.
  import_id uuid,
  direction text not null check (direction in ('in', 'out', 'system')),
  sender_label text not null default '',
  -- Phone numbers, emails and UPI IDs are taken out. This is the only copy AI may read.
  body text not null,
  -- The full text, kept only when the owner turns that on.
  original text,
  kind text not null default 'text' check (kind in ('text', 'media', 'system')),
  sent_at timestamptz not null,
  -- False for pasted text without times. Their order is right, but the time is when it was pasted.
  time_known boolean not null default true,
  dedupe_key text not null,
  created_at timestamptz not null default now(),
  unique (business_id, id),
  unique (conversation_id, dedupe_key),
  foreign key (business_id, conversation_id) references public.conversations (business_id, id) on delete cascade,
  foreign key (business_id, import_id) references public.chat_imports (business_id, id) on delete cascade
);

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
  unique (business_id, id),
  foreign key (business_id, conversation_id) references public.conversations (business_id, id) on delete cascade,
  foreign key (business_id, lead_id) references public.leads (business_id, id) on delete cascade,
  foreign key (business_id, message_id) references public.messages (business_id, id) on delete set null (message_id)
);

-- What the owner tells every customer. AI may repeat these answers, and nothing else of the kind.
create table public.business_facts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  topic text not null check (topic in ('delivery', 'pricing_policy', 'payment', 'customisation', 'location', 'other')),
  question text not null check (char_length(question) between 1 and 200),
  answer text not null check (char_length(answer) between 1 and 300),
  -- The question's meaning in a few sorted words, so the same question is found again.
  normalized text not null,
  source text not null default 'owner' check (source in ('owner', 'chat')),
  evidence_message_id uuid,
  status text not null default 'active' check (status in ('active', 'retired')),
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (business_id, id),
  unique (business_id, normalized),
  foreign key (business_id, evidence_message_id) references public.messages (business_id, id) on delete set null (evidence_message_id)
);

-- Questions leads asked that no saved answer covered at the time.
create table public.open_question_log (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  lead_id uuid not null,
  question text not null check (char_length(question) between 1 and 200),
  normalized text not null,
  answered_fact_id uuid,
  asked_at timestamptz not null,
  created_at timestamptz not null default now(),
  foreign key (business_id, lead_id) references public.leads (business_id, id) on delete cascade,
  foreign key (business_id, answered_fact_id) references public.business_facts (business_id, id) on delete set null (answered_fact_id)
);

-- What the business sells. Rows are switched off rather than deleted, so old quotes keep their link.
create table public.products (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  unit text not null default '' check (char_length(unit) <= 40),
  -- Whole rupees, like every amount in the app.
  unit_price integer not null check (unit_price between 0 and 10000000),
  options jsonb not null default '{}',
  active boolean not null default true,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  unique (business_id, id)
);

-- A price offer a customer can open with a link. The token is the only key to the public page.
create table public.quotes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  lead_id uuid not null,
  token text not null unique check (token ~ '^[A-Za-z0-9_-]{22}$'),
  status text not null default 'draft' check (status in ('draft', 'sent', 'viewed', 'accepted', 'declined', 'expired')),
  subtotal integer not null check (subtotal between 0 and 100000000),
  discount integer not null default 0 check (discount between 0 and subtotal),
  total integer not null check (total = subtotal - discount),
  advance_pct integer not null default 50 check (advance_pct between 0 and 100),
  valid_until date not null,
  needed_by date,
  notes text not null default '' check (char_length(notes) <= 1000),
  created_from_extraction uuid,
  -- Set only when the optional Razorpay keys are.
  payment_link_id text unique,
  payment_link_url text,
  sent_at timestamptz,
  viewed_at timestamptz,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, lead_id) references public.leads (business_id, id) on delete cascade,
  foreign key (business_id, created_from_extraction) references public.extractions (business_id, id) on delete set null (created_from_extraction)
);

create table public.quote_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  quote_id uuid not null,
  -- Empty for a line the owner typed, or once the product is gone. The description stays.
  product_id uuid,
  description text not null check (char_length(description) between 1 and 200),
  qty integer not null check (qty between 1 and 100000),
  unit_price integer not null check (unit_price between 0 and 10000000),
  line_total integer not null,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  check (line_total = qty * unit_price),
  foreign key (business_id, quote_id) references public.quotes (business_id, id) on delete cascade,
  foreign key (business_id, product_id) references public.products (business_id, id) on delete set null (product_id)
);

-- One per accepted quote, or added by the owner.
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  lead_id uuid not null,
  quote_id uuid unique,
  status text not null default 'confirmed' check (status in ('confirmed', 'advance_paid', 'in_production', 'ready', 'delivered', 'cancelled')),
  total integer not null check (total between 0 and 100000000),
  paid integer not null default 0 check (paid between 0 and total),
  due_on date,
  delivered_on date,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, lead_id) references public.leads (business_id, id) on delete cascade,
  foreign key (business_id, quote_id) references public.quotes (business_id, id) on delete set null (quote_id)
);

create table public.order_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  order_id uuid not null,
  kind text not null check (kind in ('created', 'payment', 'status', 'note')),
  amount integer check (amount between 1 and 100000000),
  note text not null default '' check (char_length(note) <= 500),
  -- A payment's id at Razorpay, so a repeated webhook can't count it twice.
  external_id text,
  at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (business_id, external_id),
  foreign key (business_id, order_id) references public.orders (business_id, id) on delete cascade
);

create table public.lead_scores (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  lead_id uuid not null,
  fit_score int not null check (fit_score between 0 and 100),
  model_version text not null,
  basis text not null default 'website_and_source' check (basis in ('website_and_source', 'source_only')),
  contributions jsonb not null default '[]',
  reason text,
  next_best_action text,
  -- True when AI text is a saved answer from an earlier run, not a live one.
  recorded boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (business_id, lead_id) references public.leads (business_id, id) on delete cascade
);

-- What the business's own won and lost leads taught its Fit model. The newest version is in use.
create table public.fit_models (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  version int not null check (version > 0),
  coefficients jsonb not null,
  cv_auc double precision not null check (cv_auc between 0 and 1),
  cv_std double precision not null check (cv_std >= 0),
  n int not null check (n > 0),
  won int not null check (won between 0 and n),
  created_at timestamptz not null default now(),
  unique (business_id, version)
);

create table public.scoring_rules (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  event_type text not null,
  points int not null,
  daily_cap int check (daily_cap > 0),
  half_life_days int not null default 14 check (half_life_days > 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (business_id, event_type)
);

create table public.lead_activities (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  lead_id uuid not null,
  type text not null check (type in ('created', 'note', 'message_sent', 'message_opened', 'link_clicked', 'reply_received', 'site_visit', 'quote_requested', 'opted_out', 'status_changed', 'scored')),
  channel text check (channel in ('email', 'whatsapp', 'linkedin', 'instagram', 'website', 'phone')),
  body text not null default '',
  detail jsonb not null default '{}',
  is_demo boolean not null default false,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  foreign key (business_id, lead_id) references public.leads (business_id, id) on delete cascade
);

create table public.sequences (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  lead_id uuid not null,
  campaign_id uuid,
  goal text not null default '',
  status text not null default 'draft' check (status in ('draft', 'active', 'completed', 'cancelled')),
  open_questions jsonb not null default '[]',
  created_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, lead_id) references public.leads (business_id, id) on delete cascade,
  foreign key (business_id, campaign_id) references public.campaigns (business_id, id) on delete set null (campaign_id)
);

-- Two versions of one follow-up message. Leads are split evenly between them.
create table public.message_tests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  goal text not null,
  step int not null check (step between 1 and 4),
  channel text not null check (channel in ('email', 'whatsapp', 'instagram', 'linkedin')),
  subject_a text,
  body_a text not null,
  subject_b text,
  body_b text not null,
  status text not null default 'running' check (status in ('running', 'ended')),
  winner text check (winner in ('a', 'b')),
  created_by text not null default 'user' check (created_by in ('user', 'ai', 'demo')),
  recorded boolean not null default false,
  created_at timestamptz not null default now(),
  unique (business_id, id)
);

create table public.followup_messages (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  sequence_id uuid not null,
  lead_id uuid not null,
  step int not null check (step > 0),
  channel text not null check (channel in ('email', 'whatsapp', 'instagram', 'linkedin')),
  subject text,
  body text not null,
  scheduled_at timestamptz,
  status text not null default 'draft' check (status in ('draft', 'approved', 'scheduled', 'due', 'sending', 'sent', 'sent_mock', 'failed', 'replied', 'cancelled')),
  -- How it left the app, and why it didn't when status is failed.
  channel_action text check (channel_action in ('whatsapp_link', 'mailto', 'copied', 'resend')),
  error text,
  claimed_at timestamptz,
  -- The test this message is part of, and which side it is on.
  test_id uuid,
  version text check (version in ('a', 'b')),
  created_by text not null default 'user' check (created_by in ('user', 'ai', 'demo')),
  recorded boolean not null default false,
  created_at timestamptz not null default now(),
  unique (sequence_id, step),
  foreign key (business_id, sequence_id) references public.sequences (business_id, id) on delete cascade,
  foreign key (business_id, test_id) references public.message_tests (business_id, id) on delete set null (test_id),
  foreign key (business_id, lead_id) references public.leads (business_id, id) on delete cascade
);

create table public.content_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  campaign_id uuid,
  type text not null check (type in ('social', 'email', 'blog', 'ad')),
  title text not null,
  body text not null default '',
  status text not null default 'draft' check (status in ('draft', 'approved')),
  created_by text not null default 'user' check (created_by in ('user', 'ai', 'demo')),
  recorded boolean not null default false,
  created_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, campaign_id) references public.campaigns (business_id, id) on delete set null (campaign_id)
);

create table public.social_posts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  content_item_id uuid,
  campaign_id uuid,
  platform text not null check (platform in ('instagram', 'facebook', 'linkedin', 'x')),
  caption text not null,
  hashtags text[] not null default '{}',
  scheduled_at timestamptz,
  time_reason text,
  -- Notes for making the picture: subject, layout, colours and the words on it.
  poster_brief jsonb,
  status text not null default 'draft' check (status in ('draft', 'approved', 'scheduled', 'due', 'posted', 'posted_mock')),
  metrics jsonb not null default '{}',
  created_by text not null default 'user' check (created_by in ('user', 'ai', 'demo')),
  recorded boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (business_id, content_item_id) references public.content_items (business_id, id) on delete set null (content_item_id),
  foreign key (business_id, campaign_id) references public.campaigns (business_id, id) on delete set null (campaign_id)
);

create table public.insights (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  week_start date not null,
  metrics jsonb not null default '{}',
  narrative jsonb not null default '{}',
  recorded boolean not null default false,
  created_at timestamptz not null default now(),
  unique (business_id, week_start)
);

create table public.copilot_messages (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  thread_id uuid not null,
  role text not null check (role in ('user', 'assistant', 'tool')),
  content text not null default '',
  tool_calls jsonb not null default '[]',
  recorded boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.ai_generations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  run_id uuid,
  kind text not null,
  agent text,
  provider text not null,
  model text not null,
  input_hash text not null,
  output jsonb,
  attempts int not null default 1,
  latency_ms int not null default 0,
  ok boolean not null,
  -- Why our code refused each earlier answer, and how many of those broke a rule.
  rejections jsonb not null default '[]',
  caught int not null default 0,
  created_at timestamptz not null default now(),
  foreign key (business_id, run_id) references public.campaign_runs (business_id, id) on delete set null (run_id)
);

-- Indexes: every foreign key, plus the orders the screens read in.

-- One thing worth doing today to bring in money. Rules in code make these (web/lib/services/actions.ts).
-- dedupe_key stops a rule from making the same one twice.
create table public.actions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  kind text not null check (kind in ('new_enquiry', 'quote_unanswered', 'quote_expiring', 'advance_due', 'order_due', 'review_ask', 'reorder', 'occasion', 'gone_quiet', 'open_question')),
  lead_id uuid not null,
  quote_id uuid,
  order_id uuid,
  -- Rupees this may bring in: the chance times the amount. Null when there is no direct money, as for a review.
  expected_inr integer check (expected_inr >= 0),
  probability numeric(4, 3) check (probability between 0 and 1),
  prob_low numeric(4, 3) check (prob_low between 0 and 1),
  prob_high numeric(4, 3) check (prob_high between 0 and 1),
  -- What the card points to: a note, a time and a link. Worked out by code.
  evidence jsonb not null default '{}' check (jsonb_typeof(evidence) = 'object'),
  due_at timestamptz not null,
  status text not null default 'open' check (status in ('open', 'done', 'snoozed', 'expired')),
  snoozed_until timestamptz,
  done_at timestamptz,
  dedupe_key text not null check (char_length(dedupe_key) between 1 and 300),
  created_at timestamptz not null default now(),
  unique (business_id, dedupe_key),
  check (status <> 'snoozed' or snoozed_until is not null),
  check (status <> 'done' or done_at is not null),
  check (prob_low is null or prob_high is null or prob_low <= prob_high),
  foreign key (business_id, lead_id) references public.leads (business_id, id) on delete cascade,
  foreign key (business_id, quote_id) references public.quotes (business_id, id) on delete cascade,
  foreign key (business_id, order_id) references public.orders (business_id, id) on delete cascade
);

-- A browser that asked for the morning reminder. Only the owner's own devices.
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) between 20 and 200),
  auth text not null check (char_length(auth) between 10 and 100),
  last_sent_on date,
  created_at timestamptz not null default now()
);


-- A review the owner asked for after delivery. "They reviewed" is the owner's word; there is no Google API.
create table public.review_requests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  lead_id uuid not null,
  order_id uuid not null,
  asked_at timestamptz not null default now(),
  said_done_at timestamptz,
  created_at timestamptz not null default now(),
  unique (business_id, order_id),
  foreign key (business_id, lead_id) references public.leads (business_id, id) on delete cascade,
  foreign key (business_id, order_id) references public.orders (business_id, id) on delete cascade
);

-- One code per customer, for the link they can pass on. Enquiries through it are credited to them.
create table public.referral_codes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  lead_id uuid not null,
  code text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  created_at timestamptz not null default now(),
  unique (business_id, lead_id),
  foreign key (business_id, lead_id) references public.leads (business_id, id) on delete cascade
);

-- A day worth remembering: a customer's birthday or anniversary, or (with no business) a date on the shared calendar.
create table public.occasions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references public.businesses (id) on delete cascade,
  lead_id uuid,
  name text not null check (char_length(name) between 1 and 160),
  date date not null,
  recurring boolean not null default false,
  source text not null default 'owner' check (source in ('owner', 'chat', 'calendar')),
  created_from_extraction uuid,
  created_at timestamptz not null default now(),
  check (lead_id is null or business_id is not null),
  foreign key (business_id, lead_id) references public.leads (business_id, id) on delete cascade,
  foreign key (business_id, created_from_extraction) references public.extractions (business_id, id) on delete set null (created_from_extraction)
);

create index on public.segments (business_id);
create index on public.campaigns (business_id, segment_id);
create index on public.campaign_runs (business_id, segment_id);
create index on public.campaign_runs (business_id, campaign_id);
create index on public.campaign_metrics (business_id, campaign_id);
create index on public.leads (business_id, status);
create index on public.leads (business_id, created_at desc);
create index on public.leads (business_id, campaign_id);
create index on public.leads (business_id, phone_key);
create index on public.leads (business_id, email);
create index on public.leads (business_id, instagram);
create index on public.leads (business_id, chat_import_id);
create index on public.chat_imports (business_id, created_at desc);
create index on public.conversations (business_id, channel, title);
create index on public.messages (conversation_id, sent_at);
create index on public.messages (business_id, conversation_id);
create index on public.messages (business_id, import_id);
create index on public.conversations (unread_since) where unread_since is not null;
create index on public.extractions (business_id, status, created_at desc);
create index on public.extractions (business_id, lead_id);
create index on public.extractions (business_id, conversation_id);
create index on public.extractions (business_id, message_id);
create index on public.business_facts (business_id, evidence_message_id);
create index on public.open_question_log (business_id, normalized);
create index on public.open_question_log (business_id, lead_id);
create index on public.open_question_log (business_id, answered_fact_id);
create unique index on public.products (business_id, lower(name)) where active;
create index on public.quotes (business_id, lead_id);
create index on public.quotes (business_id, created_from_extraction);
create index on public.quote_items (business_id, quote_id);
create index on public.quote_items (business_id, product_id);
create index on public.orders (business_id, lead_id);
create index on public.order_events (business_id, order_id);
create index on public.actions (business_id, status, due_at);
create index on public.actions (business_id, lead_id);
create index on public.actions (business_id, quote_id);
create index on public.actions (business_id, order_id);
create index on public.push_subscriptions (business_id);
create index on public.review_requests (business_id, lead_id);
create index on public.referral_codes (business_id, lead_id);
create index on public.occasions (business_id, lead_id);
create index on public.occasions (business_id, created_from_extraction);
create index on public.occasions (date) where business_id is null;
create index on public.leads (business_id, referred_by);
create index on public.lead_scores (business_id, lead_id, created_at desc);
create index on public.lead_activities (business_id, lead_id, occurred_at desc);
create index on public.lead_activities (business_id, occurred_at desc);
create index on public.sequences (business_id, lead_id);
create index on public.sequences (business_id, campaign_id);
create index on public.followup_messages (business_id, status, scheduled_at);
-- The job that runs every minute looks across all businesses.
create index on public.followup_messages (scheduled_at) where status = 'scheduled';
create index on public.followup_messages (claimed_at) where status = 'sending';
create index on public.social_posts (scheduled_at) where status = 'scheduled';
create index on public.followup_messages (business_id, sequence_id);
create index on public.followup_messages (business_id, lead_id);
create index on public.followup_messages (business_id, test_id);
-- One running test for each message of a goal.
create unique index on public.message_tests (business_id, goal, step) where status = 'running';
create index on public.content_items (business_id, campaign_id);
create index on public.social_posts (business_id, scheduled_at);
create index on public.social_posts (business_id, content_item_id);
create index on public.social_posts (business_id, campaign_id);
create index on public.copilot_messages (business_id, thread_id, created_at);
create index on public.ai_generations (business_id, kind, input_hash);
create index on public.ai_generations (business_id, run_id);
create index on public.ai_generations (business_id, created_at);
