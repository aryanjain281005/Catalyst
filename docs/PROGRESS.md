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

## In progress
- Nothing

## Next
- Phase 3: follow-up sequences for email, WhatsApp and LinkedIn, with scheduling and statuses

## Not verified yet
- Signing up on the live database, and loading the sample business into a real account. This needs a person to create an account and open the confirmation email. The lead screens have only been tested in demo mode for the same reason.

## Needed from the team
- Days left, hours per day, team size
- Real IMPOSTER details. The placeholders are in `web/lib/data/generator/imposter.ts`

## Decisions that differ from the plan
- `Lead Origin` is not a model feature. Its values describe the education company's own forms and don't carry over. Leaving it out cost 0.0004 ROC-AUC.
- Quick AI tasks use `gemini-3.5-flash-lite` (about 1.5 s). `gemini-3.8-flash` took 72 s on a trivial prompt, so it is kept for longer writing only.
- Hot starts at 60 and warm at 35, not 70 and 40, because engagement rarely passes 65.

## Limits to state in the documentation
- The model learned from an education company's leads, not a print shop's.
- Only 58 training rows came from social media, so the Instagram effect is weakly supported.
- The dataset's licence is not stated on Kaggle. We link to it and don't redistribute it.

## Known bugs
- None known
