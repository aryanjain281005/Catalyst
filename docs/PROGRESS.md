# Progress

Last updated: 2026-12-14

## Done

### Phase 0
- Plan approved: [PLAN.md](PLAN.md)

### Phase 1
- Next.js app with the design system, login, sign-up, onboarding, business profile and a first dashboard
- Supabase project `growthloop` (free plan, Mumbai) with the schema applied: 17 tables, profile sync trigger, row level security
- One data interface with two versions: Supabase, and in-memory demo mode
- Demo generator: 168 leads, 30 days of activity, 3 campaigns, 23 social posts, all labelled as demo data
- 15 automated tests, covering the schema, access rules, demo data and demo provider

### Phase 2
- Trained Fit model with reports in `ml/reports/`, and a FastAPI service that returns scores with SHAP values
- Dual scoring: Fit (model), Engagement (points that fade), Priority (60/40)
- AI layer: Gemini, then Groq as fallback. Every reply is checked against a schema, sent back once if wrong, saved and reused
- Leads as a table with filters and as a drag-and-drop board
- Lead page with both scores, the reasons, an AI explanation with one next step, timeline and notes
- Add a lead, or import a CSV with preview, duplicate detection and errors by row
- Dashboard lists the five open leads to contact first
- Demo mode ships scores recorded from the real model, so it works without Python
- 52 web tests and 16 scoring service tests

### Phase 3
- AI writes 1 to 4 follow-ups for a lead across WhatsApp, email and LinkedIn, from a goal, the brand voice and the lead's history
- Code checks every draft and sends it back if it has an invented price, a discount, a link, an unfilled blank, a copied sample line or talk of tracking
- Nothing is scheduled until a person approves it. Messages can be edited, rescheduled, cancelled or sent early
- Sending is simulated. Due messages go out when the follow-ups page is open, then show on the lead's timeline
- Logging a reply cancels the rest and raises Engagement. An opt-out stops everything for that lead
- "Gone quiet" lists open leads with no contact for 3 days, highest priority first
- 76 web tests

## In progress
- Nothing

## Next
- Phase 4: campaign generator, content assistant and social calendar
- Replace the placeholder IMPOSTER details with the real ones from the report

## Not verified yet
- Signing up on the live database, and loading the sample business into a real account. This needs a person to create an account and open the confirmation email. The lead and follow-up screens have only been tested in demo mode for the same reason.

## Needed from the team
- Days left, hours per day, team size
- A copy of the IMPOSTER report in `docs/private/`, which git ignores. The placeholders are in `web/lib/data/generator/imposter.ts`

## Decisions that differ from the plan
- `Lead Origin` is not a model feature. Its values describe the education company's own forms and don't carry over. Leaving it out cost 0.0004 ROC-AUC.
- Quick AI tasks use `gemini-3.5-flash-lite` (about 1.5 s). `gemini-3.8-flash` took 72 s on a trivial prompt, so it is kept for longer writing only.
- Hot starts at 60 and warm at 35, not 70 and 40, because engagement rarely passes 65.

## Limits to state in the documentation
- Scheduled messages go out only while someone has the follow-ups page open. A real version needs a background job and real email and WhatsApp connections.
- Replies are logged by hand, because nothing is really sent.
- The model learned from an education company's leads, not a print shop's.
- Only 58 training rows came from social media, so the Instagram effect is weakly supported.
- The dataset's licence is not stated on Kaggle. We link to it and don't redistribute it.

## Known bugs
- None known
