# GrowthLoop (working title)

AI-powered business growth and marketing automation, built for SVC Buildathon 2026, Problem Statement 02.

One connected loop: a lead comes in, gets scored, gets a follow-up, joins a campaign, and the results show up on the dashboard.

**Status:** Phase 5 of 6 is done. See [docs/PROGRESS.md](docs/PROGRESS.md) for what works today and [docs/PLAN.md](docs/PLAN.md) for what comes next.

## Try it

You need Node.js 22 or newer. Demo mode needs no accounts or keys.

```bash
cd web
npm install
npm run demo
```

Open the local address it prints, usually http://localhost:3000. You are running IMPOSTER, a sample poster shop. Its leads, orders and results are invented, and no message is ever really sent.

Sample leads already carry real scores, recorded from our trained model. Two extras are optional:

- **AI features (Copilot, follow-ups, campaigns, content, weekly summary and score explanations):** copy `web/.env.example` to `web/.env.local` and add a free Gemini or Groq key.
- **Scoring leads you add yourself:** start the [scoring service](ml/README.md).

## How lead scoring works

| Score | Where it comes from |
|---|---|
| **Fit** | An XGBoost model trained on 7,392 leads from a public dataset. It reached a ROC-AUC of 0.825 on the 1,848 leads held back for testing ([metrics](ml/reports/metrics.json)). SHAP values show what moved each score. |
| **Engagement** | Points for opens, clicks, replies, visits and quote requests. Each loses half its value every 14 days. |
| **Priority** | 60% Fit and 40% Engagement. This is what the lead list sorts by. |

An AI model then puts the reasons into plain English and suggests one next step. It never sets the score.

The training data comes from an online education company, not a print shop. Treat Fit as a starting point until a business has enough results of its own to retrain on.

## Run it with your own database

1. Create a free [Supabase](https://supabase.com) project and run [the migration](supabase/migrations/20261214000000_init.sql) in its SQL editor.
2. Copy `web/.env.example` to `web/.env.local` and fill in the project URL and publishable key.
3. Run `npm run dev` in `web`, then create an account.

## Tests

Run `npm test` in `web`, and `.venv/bin/pytest` in `ml` after installing `requirements-dev.txt`. The database tests run the real migration in an in-process Postgres, including the rules that keep each business's data private. Docker is not needed.

## Credits & Inspiration

These open-source projects shaped our design. We studied their ideas and wrote our own code. No source code from them is included in this repository.

| Project | Licence | What inspired us |
|---|---|---|
| [Atomic CRM](https://github.com/marmelab/atomic-crm) by Marmelab | MIT | Declarative Supabase schemas, auth-user sync trigger, fake data provider for demo mode, contact timeline and notes |
| [Atomic CRM, CopilotKit fork](https://github.com/CopilotKit/atomic-crm) | MIT | Wiring an AI copilot into a CRM: page context, approval cards, tool-call log |
| [Twenty](https://github.com/twentyhq/twenty) | Mostly AGPL-3.0 | The same records as a table and a Kanban pipeline, record page with an activity timeline |
| [Postiz](https://github.com/gitroomhq/postiz-app) | AGPL-3.0 | Social calendar with drag to reschedule, per-platform post preview, AI help while writing |
| [Mautic](https://github.com/mautic/mautic) | GPL-3.0 | Points-based engagement scoring |
