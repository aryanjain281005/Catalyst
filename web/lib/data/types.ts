import type { Coefficients } from "@/lib/scoring/own-model";

/** Row shapes shared by the Supabase and demo providers. Mirrors supabase/schemas/01_tables.sql. */

export const LEAD_STATUSES = ["new", "contacted", "qualified", "proposal", "won", "lost"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const LEAD_SOURCES = ["instagram", "website", "whatsapp", "referral", "google", "import"] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];

/** Who is buying. The owner picks it. Null means not noted. */
export const BUYER_TYPES = ["individual", "student_club", "business", "event_organiser"] as const;
export type BuyerType = (typeof BUYER_TYPES)[number];

/** What customers are written to in. Hinglish is Hindi in Latin letters. */
export const LANGUAGES = ["english", "hindi", "hinglish"] as const;
export type Language = (typeof LANGUAGES)[number];

export type LeadOrigin = "landing_page" | "form" | "chat" | "import" | "whatsapp";
export type CreatedBy = "user" | "ai" | "demo";
export const PLATFORMS = ["instagram", "facebook", "linkedin", "x"] as const;
export type Platform = (typeof PLATFORMS)[number];
export type ActivityType =
  | "created" | "note" | "message_sent" | "message_opened" | "link_clicked" | "reply_received"
  | "site_visit" | "quote_requested" | "opted_out" | "status_changed" | "scored";
export type ActivityChannel = "email" | "whatsapp" | "linkedin" | "instagram" | "website" | "phone";

/** A product as the rest of the app sees it. Kept in the products table, and `id` is missing only before it is saved. */
export type Product = { id?: string; name: string; price: number; unit: string };

/** Text written by AI can be a recording: a real answer from an earlier run on the sample business. */
type Writing = { recorded: boolean };
type Base = { id: string; business_id: string; created_at: string };

export type Business = {
  id: string;
  name: string;
  website: string | null;
  city: string;
  products: Product[];
  audience: string;
  tone: string;
  voice_examples: string;
  language: Language;
  /** Six-digit colour codes, like #e0146c. */
  brand_colours: string[];
  /** Keep the full text of imported chats, with phone numbers and emails. */
  keep_chat_text: boolean;
  /** Where customers pay an advance, like shop@okbank. */
  upi_id: string | null;
  /** Where customers leave a review, such as the Google review link. */
  review_url: string | null;
  /** Meta's id for the shop's WhatsApp number, for the webhook. */
  whatsapp_number_id: string | null;
  is_demo: boolean;
  /** The address of its public enquiry form: /f/<public_slug>. */
  public_slug: string;
  created_at: string;
};

export const CUSTOMER_GROUPS = ["champions", "loyal", "promising", "at_risk", "one_time", "lost"] as const;
export type CustomerGroup = (typeof CUSTOMER_GROUPS)[number];
export type Segment = Base & {
  name: string;
  filter: {
    status?: LeadStatus[]; source?: LeadSource[]; interest?: string; group?: CustomerGroup[];
    /** Ordered between these days, in India. Set by the festival radar. */
    bought?: { from: string; to: string };
    /** Only customers who agreed to offers and haven't opted out. */
    reachable?: true;
  };
};

export type Campaign = Base & {
  segment_id: string | null;
  name: string;
  /** Short and unique in the business. A form link with ?c=CODE credits its leads to this campaign. */
  code: string;
  goal: string;
  brief: Record<string, unknown>;
  budget: number;
  starts_on: string | null;
  ends_on: string | null;
  status: "draft" | "active" | "completed";
  created_by: CreatedBy;
};

export const AGENTS = ["supervisor", "researcher", "writer", "reviewer", "designer"] as const;
export type Agent = (typeof AGENTS)[number];
/** One pass of the campaign agents. What each agent said is in ai_generations, under this run's id. */
export type CampaignRun = Base & {
  segment_id: string | null;
  campaign_id: string | null;
  status: "running" | "completed" | "failed";
  current_step: Agent | "done";
  revision_count: number;
  input: { goal: string; budget: number; days: number; platforms: Platform[] };
};

export type CampaignMetric = Base & {
  campaign_id: string;
  day: string;
  impressions: number;
  clicks: number;
  spend: number;
};

export type Lead = Base & {
  campaign_id: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  /** Its last ten digits, to find the same person again. Filled in by the database, never by us. */
  phone_key?: string | null;
  /** Their username, without the @. */
  instagram: string | null;
  source: LeadSource;
  origin: LeadOrigin;
  status: LeadStatus;
  interest: string;
  est_value: number;
  buyer_type: BuyerType | null;
  /** Null means the same as the business. */
  language: Language | null;
  /** Website numbers are null when nobody measured them. Null is not zero. */
  visits: number | null;
  time_on_site: number | null;
  pages_per_visit: number | null;
  do_not_email: boolean;
  last_contacted_at: string | null;
  converted_at: string | null;
  is_demo: boolean;
  /** The chat file that added this lead, if one did. */
  chat_import_id?: string | null;
  lost_reason?: LostReason | null;
  /** The customer whose referral link brought this lead. */
  referred_by?: string | null;
  /** Agreed to offers and reminders. Reorder and occasion reminders need it. */
  marketing_ok?: boolean;
};

export const LOST_REASONS = ["price", "timing", "went_elsewhere", "no_reply", "spec_mismatch", "other"] as const;
export type LostReason = (typeof LOST_REASONS)[number];

export type ChatChannel = "whatsapp" | "instagram";
/** One chat file the owner imported. */
export type ChatImport = Base & { file_name: string; chats: number; messages: number; date_from: string | null; date_to: string | null; errors: string[] };
/** One chat with one lead on one channel. The title is the name the owner saved the contact under. */
export type Conversation = Base & { lead_id: string; channel: ChatChannel; title: string; first_at: string | null; last_at: string | null; last_in_at: string | null;
  /** When messages came that the chat reader hasn't read. A time ahead means it waits until then. */
  unread_since: string | null;
  /** The reader has seen every message saved up to here. */
  read_until: string | null;
};
export type ChatMessage = Base & {
  conversation_id: string;
  import_id: string | null;
  direction: "in" | "out" | "system";
  sender_label: string;
  /** Without phone numbers, emails and UPI IDs. The only copy AI may read. */
  body: string;
  /** The full text, if the owner chose to keep it. */
  original: string | null;
  kind: "text" | "media" | "system";
  sent_at: string;
  /** False for pasted text without times. */
  time_known: boolean;
  dedupe_key: string;
};

export const ANSWER_TOPICS = ["delivery", "pricing_policy", "payment", "customisation", "location", "other"] as const;
export type AnswerTopic = (typeof ANSWER_TOPICS)[number];
/** An answer the owner gives every customer. AI may repeat it, but not change it. */
export type BusinessFact = Base & {
  topic: AnswerTopic; question: string; answer: string;
  /** The question's meaning in a few words, to find the same question again. */
  normalized: string;
  source: "owner" | "chat"; evidence_message_id: string | null;
  status: "active" | "retired"; updated_at: string;
};
/** A question a lead asked that no saved answer covered. */
export const ACTION_KINDS = ["new_enquiry", "quote_unanswered", "quote_expiring", "advance_due", "order_due", "review_ask", "reorder", "occasion", "gone_quiet", "open_question"] as const;
export type ActionKind = (typeof ACTION_KINDS)[number];
/** What a card on Today points to. Worked out by code from rows. */
export type Evidence = {
  note: string; at: string | null; href: string; words?: string;
  /** Said after the time, as in "sent 3 days ago, opened, no reply". */
  after?: string;
  /** What the chance rests on: past cases counted, whether it is still the starting estimate, and the rupees it applies to. */
  basis?: { n: number; starting: boolean; of: number };
};
export type Action = Base & {
  kind: ActionKind; lead_id: string; quote_id: string | null; order_id: string | null;
  /** Rupees this may bring in, chance times amount. Null when there is no direct money. */
  expected_inr: number | null;
  probability: number | null; prob_low: number | null; prob_high: number | null;
  evidence: Evidence; due_at: string;
  status: "open" | "done" | "snoozed" | "expired";
  snoozed_until: string | null; done_at: string | null; dedupe_key: string;
};
export type ReviewRequest = Base & { lead_id: string; order_id: string; asked_at: string; said_done_at: string | null };
export type ReferralCode = Base & { lead_id: string; code: string };
export type Occasion = Omit<Base, "business_id"> & {
  /** Null for the shared calendar. */
  business_id: string | null;
  lead_id: string | null; name: string; date: string; recurring: boolean; source: "owner" | "chat" | "calendar"; created_from_extraction: string | null;
};
export type PushSubscriptionRow = Base & { endpoint: string; p256dh: string; auth: string; last_sent_on: string | null };

export type OpenQuestion = Base & { lead_id: string; question: string; normalized: string; answered_fact_id: string | null; asked_at: string };

export type ProductRow = Base & { name: string; unit: string; unit_price: number; options: Record<string, unknown>; active: boolean; position: number };

export const QUOTE_STATUSES = ["draft", "sent", "viewed", "accepted", "declined", "expired"] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];
/** Amounts are whole rupees. Totals are worked out by code and checked by the database. */
export type Quote = Base & {
  lead_id: string;
  /** The only key to the public page, /q/<token>. 22 random characters. */
  token: string;
  status: QuoteStatus;
  subtotal: number; discount: number; total: number; advance_pct: number;
  valid_until: string; needed_by: string | null; notes: string;
  created_from_extraction: string | null;
  payment_link_id: string | null; payment_link_url: string | null;
  sent_at: string | null; viewed_at: string | null; decided_at: string | null;
};
export type QuoteItem = Base & { quote_id: string; product_id: string | null; description: string; qty: number; unit_price: number; line_total: number; position: number };
export const ORDER_STATUSES = ["confirmed", "advance_paid", "in_production", "ready", "delivered", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export type Order = Base & { lead_id: string; quote_id: string | null; status: OrderStatus; total: number; paid: number; due_on: string | null; delivered_on: string | null; updated_at: string };
export type OrderEvent = Base & { order_id: string; kind: "created" | "payment" | "status" | "note"; amount: number | null; note: string; external_id: string | null; at: string };

/** What a chat can tell us. Dates were worked out by code from the words beside them. */
export type Fact =
  | { type: "requirement"; wants: string; product: string | null; quantity: number | null; size: string | null; needed_words: string | null; needed_by: string | null }
  | { type: "price_quoted"; amount: number; for_what: string }
  | { type: "order_confirmed" }
  | { type: "advance_paid"; amount: number | null }
  | { type: "delivered" }
  | { type: "occasion"; what: string; date_words: string | null; date: string | null }
  | { type: "lost_signal"; reason: LostReason }
  | { type: "complaint"; about: string }
  | { type: "open_question"; question: string }
  | { type: "owner_answer"; topic: AnswerTopic; question: string; answer: string };
export type FactType = Fact["type"];
export type Extraction = Base & {
  conversation_id: string; lead_id: string; message_id: string | null;
  type: FactType; fact: Fact;
  /** The words it comes from, exactly as they were written. */
  quote: string;
  said_at: string;
  /** "auto" needed no decision. */
  status: "proposed" | "accepted" | "edited" | "rejected" | "auto";
  recorded: boolean;
  decided_at: string | null;
};

/** Everything one chat changes. Saved in one step, or not at all. */
export type ChatPlan = {
  channel: ChatChannel;
  title: string;
  /** Null adds a new lead, unless a chat with this title is already there. */
  lead_id: string | null;
  lead: { name: string; phone: string | null };
  /** How a new lead arrived. Imports when left out. */
  origin?: "import" | "whatsapp";
  /** Null for pasted text. */
  import: { id: string; file_name: string; errors: string[] } | null;
  first_at: string;
  last_at: string;
  /** When the owner last wrote, if the times are known. */
  last_out_at: string | null;
  /** The customer's last message on each day they answered. */
  replies: string[];
  messages: Pick<ChatMessage, "direction" | "sender_label" | "body" | "original" | "kind" | "sent_at" | "time_known" | "dedupe_key">[];
};
export type ChatSaved = { lead_id: string; conversation_id: string; import_id: string | null; added: number; new_lead: boolean };

export type FitFeature = "visits" | "time_on_site" | "pages_per_visit" | "do_not_email" | "source";
/** What a Fit score could look at: the website numbers too, or only where the lead came from. */
export const FIT_BASES = ["website_and_source", "source_only"] as const;
export type FitBasis = (typeof FIT_BASES)[number];
/** A SHAP value in log-odds: above zero raised the score, below zero lowered it. */
export type Contribution = { feature: FitFeature; impact: number };

export type LeadScore = Base & Writing & {
  lead_id: string;
  fit_score: number;
  model_version: string;
  basis: FitBasis;
  contributions: Contribution[];
  reason: string | null;
  next_best_action: string | null;
};

/** What the shop's own won and lost leads taught us. The newest version is in use. */
export type FitModel = Base & {
  version: number;
  coefficients: Coefficients;
  /** Average over five rounds, each tested on leads the model had not seen. */
  cv_auc: number;
  cv_std: number;
  /** Closed leads it learned from, and how many of them were won. */
  n: number;
  won: number;
};

export type AiGeneration = Base & {
  run_id: string | null;
  kind: string;
  agent: string | null;
  provider: string;
  model: string;
  input_hash: string;
  output: unknown;
  attempts: number;
  latency_ms: number;
  ok: boolean;
  /** Why our code refused each earlier answer. */
  rejections: Rejection[];
  /** How many of those broke a rule, such as an invented price. The others were only badly formed. */
  caught: number;
};
export type Rejection = { kind: "rule" | "format"; reason: string };

export type ScoringRule = Base & {
  event_type: ActivityType;
  points: number;
  daily_cap: number | null;
  half_life_days: number;
  active: boolean;
};

export type LeadActivity = Base & {
  lead_id: string;
  type: ActivityType;
  channel: ActivityChannel | null;
  body: string;
  detail: Record<string, unknown>;
  is_demo: boolean;
  occurred_at: string;
};

export type Sequence = Base & {
  lead_id: string;
  campaign_id: string | null;
  goal: string;
  status: "draft" | "active" | "completed" | "cancelled";
  /** What the lead asked and the AI could not answer from the facts. For the owner only. */
  open_questions: string[];
};

export type Version = "a" | "b";
/** Two versions of one follow-up message. {name} and {product} are filled in for each lead. */
export type MessageTest = Base & Writing & {
  goal: string;
  step: number;
  channel: "email" | "whatsapp" | "instagram" | "linkedin";
  subject_a: string | null;
  body_a: string;
  subject_b: string | null;
  body_b: string;
  status: "running" | "ended";
  /** Set when the owner picked one. New drafts then use it. */
  winner: Version | null;
  created_by: CreatedBy;
};

export type FollowupMessage = Base & Writing & {
  sequence_id: string;
  lead_id: string;
  step: number;
  channel: "email" | "whatsapp" | "instagram" | "linkedin";
  subject: string | null;
  body: string;
  scheduled_at: string | null;
  status: "draft" | "approved" | "scheduled" | "due" | "sending" | "sent" | "sent_mock" | "failed" | "replied" | "cancelled";
  /** How it left the app. Null in the demo and before sending. */
  channel_action: "whatsapp_link" | "mailto" | "copied" | "resend" | null;
  error: string | null;
  /** When sending began, to notice a send that was cut off. */
  claimed_at: string | null;
  /** The test this message is part of, and which side it is on. */
  test_id: string | null;
  version: Version | null;
  created_by: CreatedBy;
};

export type ContentItem = Base & Writing & {
  campaign_id: string | null;
  type: "social" | "email" | "blog" | "ad";
  title: string;
  body: string;
  status: "draft" | "approved";
  created_by: CreatedBy;
};

/** Notes for making a post's picture. `caption` is the one it was written for. */
export type PosterBrief = {
  subject: string; layout: string; colours: { colour: string; use: string }[];
  headline: string; small_text: string; caption: string; recorded: boolean;
};

export type SocialPost = Base & Writing & {
  content_item_id: string | null;
  campaign_id: string | null;
  platform: Platform;
  caption: string;
  hashtags: string[];
  scheduled_at: string | null;
  time_reason: string | null;
  poster_brief: PosterBrief | null;
  status: "draft" | "approved" | "scheduled" | "due" | "posted" | "posted_mock";
  metrics: { reach?: number; likes?: number; comments?: number; clicks?: number };
  created_by: CreatedBy;
};

/** Where an insight sends the owner to act on it. */
export const INSIGHT_LINKS = ["leads", "followups", "campaigns", "content", "calendar"] as const;
export type Insight = Base & Writing & {
  week_start: string;
  /** The numbered facts the text was written from, so each point can be checked. */
  metrics: { facts: { id: string; fact: string; name?: string }[] };
  narrative: { headline: string; points: { fact: string; insight: string; action: string; go_to: (typeof INSIGHT_LINKS)[number] }[] };
};

/** One line of a Copilot chat. Each tool result has its own row, with what the model was told in content. */
export type CopilotMessage = Base & Writing & {
  thread_id: string;
  role: "user" | "assistant" | "tool";
  content: string;
  tool_calls: { id: string; name: string; args: Record<string, unknown>; signature?: string; ok?: boolean; ms?: number; card?: unknown }[];
};

/** Every table that belongs to a business. Later phases add their tables here. */
export type Tables = {
  segments: Segment;
  campaigns: Campaign;
  campaign_runs: CampaignRun;
  campaign_metrics: CampaignMetric;
  chat_imports: ChatImport;
  leads: Lead;
  conversations: Conversation;
  messages: ChatMessage;
  extractions: Extraction;
  business_facts: BusinessFact;
  products: ProductRow;
  quotes: Quote;
  quote_items: QuoteItem;
  orders: Order;
  order_events: OrderEvent;
  actions: Action;
  push_subscriptions: PushSubscriptionRow;
  review_requests: ReviewRequest;
  referral_codes: ReferralCode;
  occasions: Occasion;
  open_question_log: OpenQuestion;
  lead_scores: LeadScore;
  fit_models: FitModel;
  scoring_rules: ScoringRule;
  lead_activities: LeadActivity;
  sequences: Sequence;
  message_tests: MessageTest;
  followup_messages: FollowupMessage;
  content_items: ContentItem;
  social_posts: SocialPost;
  insights: Insight;
  copilot_messages: CopilotMessage;
  ai_generations: AiGeneration;
};
export type TableName = keyof Tables;

/** Parents before children, so rows can be inserted in this order. */
export const INSERT_ORDER = [
  "segments", "products", "campaigns", "campaign_runs", "campaign_metrics", "chat_imports", "leads", "conversations", "messages", "extractions", "business_facts", "open_question_log", "quotes", "quote_items", "orders", "order_events", "review_requests", "referral_codes", "occasions", "actions", "push_subscriptions", "lead_scores", "fit_models", "scoring_rules", "lead_activities",
  "sequences", "message_tests", "followup_messages", "content_items", "social_posts", "insights", "copilot_messages", "ai_generations",
] as const satisfies readonly TableName[];

export type DemoData = { [T in TableName]: Tables[T][] };
