# Phase 0 plan: Catalyst

SVC Buildathon 2026, Problem Statement 02. Status: **approved 2026-12-14**. Progress is tracked in [PROGRESS.md](PROGRESS.md). Tables, folders, routes and agents below were brought up to date with the code on 14 December 2026.

Revision 2: adds patterns borrowed from Atomic CRM, Twenty, Postiz and Mautic (section 7).

## 1. Architecture

```mermaid
flowchart LR
  U["Business owner"] --> W["Next.js app on Vercel"]

  subgraph Loop["One connected loop"]
    L["1 Leads: table and Kanban"] --> S["2 Priority = Fit + Engagement"]
    S --> F["3 Follow-ups"]
    S --> G["Segments"]
    G --> C["6 Campaign agents"]
    C --> K["4 Content"]
    K --> P["5 Social calendar"]
    P --> D["7 Dashboard"]
    F --> D
    F -. "opens and replies" .-> S
    D -. "insights" .-> C
  end

  W --> Loop
  W --> A["Growth Copilot: tool-calling agent"]
  A -- "same services as the UI" --> Loop
  Loop <--> DP["Data provider interface"]
  DP <--> DB[("Supabase: Postgres, Auth, RLS")]
  DP <--> DM["In-memory demo data, no accounts needed"]
  Loop --> LLM["LLM layer: schema validation, retry, cache, fallback"]
  LLM --> GM["Gemini, primary"]
  LLM --> GQ["Groq, fallback"]
  S --> ML["FastAPI scoring service on Render"]
  ML --> M["Trained model + per-lead SHAP"]
  F --> MS["Sending: Resend for email, the owner's tap for WhatsApp and Instagram, demo only for sample leads"]
```

Campaign generator in detail:

```mermaid
flowchart LR
  B["Segment + goal + budget"] --> SV["Supervisor: plan and brief"]
  SV --> R["Researcher: audience findings"]
  R --> CW["Content writer: campaign and posts"]
  CW --> RV["Reviewer: approve or list fixes"]
  RV -- "fixes, one round at most" --> CW
  RV -- "approved" --> DS["Designer: poster briefs"]
  DS --> DR["Saved as drafts for the user"]
```

Rules that keep it one product:

- The UI and the Copilot call the same functions in `lib/services`, so there is no second code path.
- Fit scores are stored in the database. If the ML service is asleep, every screen still works.
- Every AI output is a draft until the user approves it.

## 2. Database schema

Every table has `id uuid`, `created_at`, and `business_id` (except `profiles` and `businesses`). RLS on every table: the row's business must belong to `auth.uid()`. Any view uses `security_invoker = on` so it respects RLS.

| Table | Main columns |
|---|---|
| `profiles` | user_id, full_name, email. Filled by a trigger on `auth.users` insert and update |
| `businesses` | owner_id, name, website, city, products jsonb, audience, tone, voice_examples, language, brand_colours, public_slug, is_demo |
| `leads` | name, email, phone, instagram, language, source, origin, status, board_position, est_value, campaign_id, visits, time_on_site, pages_per_visit, do_not_email, last_contacted_at, converted_at, is_demo |
| `lead_scores` | lead_id, fit_score 0-100, model_version, contributions jsonb, reason, next_best_action |
| `fit_models` | version, coefficients jsonb, n, cv_auc, cv_std. The shop's own model |
| `scoring_rules` | event_type, points, daily_cap, half_life_days, active |
| `lead_activities` | lead_id, type (including `note`), channel, body, detail jsonb, occurred_at |
| `segments` | name, filter jsonb |
| `sequences` | lead_id, campaign_id, goal, status |
| `message_tests` | goal, step, channel, two subjects and bodies, status, winner |
| `followup_messages` | sequence_id, test_id, version, lead_id, step, channel, subject, body, scheduled_at, status |
| `campaign_runs` | segment_id, campaign_id, status, current_step, revision_count |
| `campaigns` | segment_id, name, goal, brief jsonb, budget, starts_on, ends_on, status |
| `campaign_metrics` | campaign_id, day, impressions, clicks, spend |
| `content_items` | campaign_id, type, title, body, status |
| `social_posts` | content_item_id, campaign_id, platform, caption, hashtags, scheduled_at, time_reason, poster_brief jsonb, status, metrics jsonb |
| `insights` | week_start, metrics jsonb, narrative |
| `copilot_messages` | thread_id, role, content, tool_calls jsonb |
| `ai_generations` | kind, agent, run_id, provider, model, input_hash, output jsonb, attempts, latency_ms, ok |

Statuses:

- Lead (also the Kanban columns): new, contacted, qualified, proposal, won, lost
- Follow-up: draft, approved, scheduled, due, sending, sent, sent_mock, failed, replied, cancelled
- Post: draft, approved, scheduled, due, posted, posted_mock

Calculated, never stored separately:

- Leads, revenue and ROI per campaign come from `leads`.
- Engagement and Priority come from `lead_activities` at read time, because decay changes them daily.

## 3. Folder structure

```
hack--thon/
  README.md  .env.example  .gitignore
  web/
    app/login  app/onboarding  app/f/[slug] (public enquiry form)
    app/(app)/dashboard  leads  leads/[id]  followups  followups/tests
              campaigns  campaigns/runs/[id]  content  calendar  copilot
              trust (AI checks)  profile  settings
    app/api/...
    components/
    lib/services/    business logic shared by UI and Copilot
    lib/data/        provider interface, supabase.ts, demo.ts, generator/
    lib/scoring/     engagement points, decay, priority, the shop's own model
    lib/copilot/     chat loop and tools
    lib/llm/         providers, reply parser, number and language checks, recordings
    tests/  e2e/
  ml/
    train.py  features.py  app/main.py
    artifacts/       trained model
    reports/         metrics.json, roc.png, pr.png, calibration.png,
                     confusion.png, shap_summary.png
    tests/
    data/raw/        git-ignored dataset
  supabase/
    schemas/         01_tables 02_functions 03_views 04_triggers 05_policies 06_grants 07_jobs
    migrations/
  docs/PLAN.md  DOCUMENTATION.md  SHOTLIST.md  SUBMISSION.md  images/
```

`supabase/schemas` is the source of truth. The CLI's schema diff needs Docker, which is not installed here, so the first migration is the schema files joined in order. Later changes get a small hand-written migration.

## 4. API routes

Next.js (login, onboarding and the business profile use server actions instead of routes):

| Route | Purpose |
|---|---|
| `GET, POST /api/leads` | List, create. The page itself loads filtered leads on the server |
| `GET, PATCH, DELETE /api/leads/[id]` | Detail, update, Kanban move, delete |
| `POST /api/leads/from-chat` | Read a pasted chat into the lead form |
| `POST /api/public/leads` | The public enquiry form |
| `GET, POST /api/leads/[id]/activities` | Timeline, add a note |
| `POST /api/leads/import` | CSV import, then score |
| `POST /api/leads/score` | Fit score for one or many, store contributions |
| `POST /api/leads/[id]/explain` | Plain-English reason and next best action |
| `PUT /api/scoring-rules` | Engagement points and decay |
| `POST /api/fit-model` | Train the shop's own model |
| `POST /api/segments`, `PATCH, DELETE /api/segments/[id]` | Saved lead filters |
| `POST /api/followups/generate` | Draft a multi-step sequence |
| `PATCH /api/sequences/[id]` | Approve or stop a plan |
| `PATCH /api/followups/[id]` | Edit, send, log a reply |
| `POST /api/message-tests`, `/write`, `PATCH, DELETE /[id]` | Two versions of a message |
| `POST /api/followups/run-due` | Handle messages that are due |
| `POST /api/cron/run-due` | The same for every business, called by the database every minute with a secret |
| `GET /api/campaigns`, `PATCH /api/campaigns/[id]` | List, launch |
| `POST /api/campaigns/[id]/metrics` | Log spend, impressions and clicks |
| `POST /api/campaign-runs` | Start a run from a segment |
| `POST /api/campaign-runs/[id]/next` | Run the next agent step |
| `POST /api/content/generate`, `PATCH /api/content/[id]` | Write content, edit it |
| `PATCH /api/posts/[id]`, `POST /api/posts/run-due` | Edit, reschedule, handle posts that are due |
| `POST /api/posts/briefs` | Poster briefs |
| `GET /api/export/leads`, `/followups`, `/campaigns` | CSV files |
| `GET, POST /api/webhooks/instagram` | Stub, off by default |
| `POST /api/posts/[id]/suggest` | Inline caption suggestions |
| `GET /api/analytics` | Funnel, sources, scores, campaign ROI |
| `POST /api/insights/generate` | Weekly written insights |
| `POST /api/copilot` | Streaming agent chat |

Each agent step is its own request, so a full campaign run does not depend on one long serverless call and a failed step can be retried alone.

ML service: `GET /health`, `GET /model-info`, `POST /score` (batch, returns fit score and contributions).

Copilot tools: `search_leads`, `get_lead`, `get_analytics`, `draft_followups`, `schedule_followups`, `create_campaign`. The ones that write create drafts, and scheduling needs a click on an approval card.

## 5. Scoring and ML approach

### Fit score (machine learning)

1. Dataset: X Education "Lead Scoring" from Kaggle. One published analysis gives 9,240 leads and 37 columns. We confirm this ourselves on load.
2. Drop columns that sales staff fill in after contacting a lead (for example `Tags`, `Lead Quality`). They leak the answer. Measure how much they inflate the score and report it.
3. The deployed model uses only what is known when a lead arrives and what a poster shop also has: source, origin, visits, time on site, pages per visit, email opt-out. Education-only columns are left out.
4. `Last Activity` is also left out. It describes behaviour after capture, which is the Engagement score's job. Using it in both would count it twice. We report the AUC with and without it.
5. Compare logistic regression and XGBoost with cross-validation, then evaluate once on a held-out test set.
6. Serve per-lead SHAP contributions. XGBoost computes these natively, so the hosted service stays small.

### Engagement score (rules)

Starting points, editable in settings:

| Event | Points |
|---|---|
| Email or message opened (max 2 a day) | +5 |
| Return website visit (max 2 a day) | +5 |
| Link clicked | +10 |
| Reply received | +25 |
| Quote requested | +30 |
| Opted out | Score set to 0 |

- Decay: each event loses half its value every 14 days.
- Engagement is the decayed sum, capped at 100.

### Priority

`Priority = 0.6 x Fit + 0.4 x Engagement`. Hot is 60 and above, warm is 35 to 59, cold is below 35. (First planned as 70 and 40, then lowered: engagement rarely passes 65, so almost nothing could reach 70.)

The lead card shows Priority, Fit and Engagement together, with the top SHAP reasons under Fit and the recent events under Engagement.

### Evaluation, saved to `ml/reports/`

- ROC curve and AUC
- Precision-recall curve and average precision
- Calibration plot and Brier score. No class weighting, because it distorts calibration. If the curve is poor, calibrate on a validation fold and show before and after.
- Confusion matrix, precision and recall at the chosen threshold
- SHAP summary plot
- `metrics.json`, written by the training run. The documentation quotes only this file.

### Limits we state openly

- The model learns from education leads and is applied to a print shop. Fit ranks leads. It is not a promised conversion probability, and the calibration plot applies to the Kaggle data only.
- Points, decay and the 60/40 weights are product choices, not learned. The Kaggle data has no event history to tune them on.
- The sample business never really sends, so opens and replies in the demo are seeded or simulated events, labelled as demo data.

## 6. Campaign agents

| Agent | Input | Validated output |
|---|---|---|
| Supervisor | Business profile, segment, goal, budget | Brief, key message, channels, instructions for each agent |
| Researcher | Segment statistics and past campaign results, queried in code | Audience findings, each citing a supplied number |
| Content writer | Brief and findings | Campaign plan, emails, per-platform posts |
| Reviewer | Draft, brief, business profile | Approved, or a list of specific fixes |
| Designer | Approved posts, brand colours | A poster brief for each post |

- One zod schema per agent is the single definition. It is converted to JSON Schema for the model and used again to validate the reply.
- Groq's docs say structured outputs cannot be combined with tool use. Data is therefore fetched in code and passed in, and agents do not call tools.
- Code checks run before the reviewer: caption length per platform, and prices and products must exist in the business profile.
- Cost per campaign: 5 model calls, or 7 with a revision, plus any JSON retries.
- The screen shows each step live, with its output open to inspect.

## 7. Borrowed patterns

Ideas only. We write our own code. Twenty (mostly AGPL-3.0, some files under a commercial licence), Postiz (AGPL-3.0) and Mautic (GPL-3.0) were studied through their documentation, and none of their code is used. If we ever adapt a file from Atomic CRM (MIT), its copyright notice stays with it.

| Project | What we take | What we do differently |
|---|---|---|
| Atomic CRM | Numbered declarative schema files; trigger that syncs `auth.users` to a public table; views with `security_invoker`; data provider interface with a fake in-memory version; notes and timeline | Its policies let any signed-in user read every row and after the first user it only accepts invited or SSO sign-ups, because it is built for one team. Ours scopes rows to each business |
| CopilotKit fork | Current page passed to the agent as context; tool errors returned as data so the chat survives; approve and reject cards; tool-call log; results drawn as components instead of markdown | It runs a separate runtime server and an extra MCP service. We keep one `/api/copilot` route |
| Twenty | Table and Kanban as two views of the same records; record page with timeline, notes and tasks | Next step comes from the AI action, not a separate task system |
| Postiz | Month and week calendar; drag to reschedule; one card per platform, moved independently; live preview per platform; AI posts land as drafts | Undo message after a drag; mock-posted items cannot be moved; caption suggestions sit inside the editor |
| Mautic | Signed points per action, once or repeated; score thresholds | Decay by half-life, which we did not find on its points page; ML Fit score alongside |

### Demo mode

`npm run demo` starts the app on in-memory data with no Supabase account. Without it, missing Supabase settings stop the server with a clear message. The same generator fills a real account through "Use the sample business" during onboarding, as the signed-in user, so no service key is ever needed. Without an LLM key, AI buttons show saved outputs from our real runs, labelled "recorded output", or ask for a key. Nothing is presented as live when it is not.

## 8. Time-boxed plan

Hours are estimates. "Short" is the fallback if time is tight.

| Phase | Output | Full | Short |
|---|---|---|---|
| 1 | Scaffold, auth and sync trigger, onboarding, schema, seed, demo provider | 8 h | 5 h |
| 2 | Leads table and Kanban, timeline, CSV import, trained model and reports, dual scoring | 13 h | 8 h |
| 3 | Follow-up sequences and scheduling | 5 h | 3 h |
| 4 | Campaign agents, content, calendar with drag and previews | 14 h | 7 h |
| 5 | Dashboard, insights, Copilot | 9 h | 5 h |
| 6 | Polish, README, deploy, documentation PDF, screenshots | 9 h | 5 h |
| | **Total** | **58 h** | **33 h** |

Cut in this order if late:

1. Website URL import and the LinkedIn channel
2. Scoring rules settings screen (keep the defaults)
3. Calendar week view (keep month)
4. Reviewer's revision round (keep one review pass)
5. Copilot write tools beyond follow-ups
6. Live deployment (demo mode still lets judges run it)

Never cut a feature, the real model metrics, or the documentation.

Draft each documentation section and take its screenshots at the end of the phase that builds it.
