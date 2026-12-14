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

## In progress
- Nothing

## Next
- Phase 2: leads table and Kanban, timeline, CSV import, trained model with reports, dual scoring

## Not verified yet
- Signing up on the live database, and loading the sample business into a real account. This needs a person to create an account and open the confirmation email.

## Needed from the team
- Kaggle "Lead Scoring" CSV saved to `ml/data/raw/`, and its licence checked. **Blocks model training.**
- Gemini and Groq keys in `web/.env.local`, never in git or chat. Needed for the AI features from Phase 2.
- Days left, hours per day, team size
- Real IMPOSTER details. The placeholders are in `web/lib/data/generator/imposter.ts`

## Known bugs
- None known
