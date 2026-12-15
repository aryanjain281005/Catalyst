# Catalyst

AI-powered business growth and marketing automation for small businesses. Built for the SVC Tech AI Buildathon 2026, Problem Statement 02.

One connected loop: a lead comes in, gets scored, gets a follow-up, joins a campaign, and the results show up on the dashboard. A **Growth Copilot** works across all of it from one chat. AI prepares the work, and a person approves it.

**Live: [catalyst-theta-two.vercel.app](https://catalyst-theta-two.vercel.app).** Choose "Open the demo" for your own copy of the sample shop, with no sign-up. Guest copies are deleted after two days. The AI runs on free plans, so a busy hour can slow it down or make a step ask you to try again.

![Front page, with a lead score you can try](docs/images/front-page.png)

## Try it

You need Node.js 22 or newer. No accounts or keys are needed.

```bash
git clone https://github.com/aryanjain281005/Catalyst.git
cd Catalyst/web
npm install
npm run demo
```

Open http://localhost:3000 and choose "Open the dashboard". You are running IMPOSTER, a sample poster shop. Its leads, orders and results are invented, and no message is ever really sent.

Without an AI key, the AI features play back answers recorded from real runs on this sample data, marked "Recorded output". To write new ones, copy `web/.env.example` to `web/.env.local`, add a free [Gemini](https://aistudio.google.com/apikey) or [Groq](https://console.groq.com/keys) key, and start again.

**A short tour**

1. **Dashboard:** choose "Write this week's summary".
2. **Campaigns:** open a running campaign and find its link and QR code. Open the link as a customer would, and send an enquiry.
3. **Leads:** your enquiry is there, scored, and credited to that campaign. Open the first lead in the list and choose "Explain this score".
4. **Copilot:** choose "Write follow-ups for my two hottest quiet leads", then approve one.
5. **Money leaks:** see the five largest places the shop loses money, in rupees counted from its records. Open one to see the leads, quotes or orders behind it.
6. **Copilot:** start a new chat and choose "Where am I losing money?". The answer uses only the numbers its tool found.
7. **Follow-ups:** see the plan, and open "Compare two versions of a message" for a test with reply rates.
8. **Campaigns:** start a new one with the recorded example, and watch five agents build it.
9. **Calendar:** drag a post to another day, or open one to see its poster brief.
10. **Today:** choose "Play a sample WhatsApp message". A recorded webhook brings in a new customer's chat, and their card joins Today.

Without a key, start with the summary. It is recorded for the untouched sample data, so once your own changes move the numbers the app says it has no recording instead of showing wrong ones. Restarting the demo resets the data.

## What it does

| Feature | In the app |
|---|---|
| Lead management | Table and drag-and-drop board, enquiry form with QR code, WhatsApp chat import with the whole conversation on the lead, requests, prices and promises read from chats with the customer's own words as proof, answers saved once and reused by every AI writer, leads from pasted WhatsApp and Instagram chats, CSV import and export, duplicate detection, record page with timeline |
| AI lead scoring | Fit from a trained model that also learns from your own wins and losses, Engagement from recent actions, Priority from both, with reasons |
| Follow-up assistant | AI plans across WhatsApp, email, Instagram and LinkedIn. Approve, edit, send, log replies, and test two versions of a message |
| Content assistant | Posts, emails, blog posts and ads in the brand's voice, in English, Hindi or Hinglish |
| Social planner | Month and week calendar, previews per platform, suggested times with the reason, a poster brief for each post |
| Campaign generator | Supervisor, researcher, writer, reviewer and designer agents, each step shown live |
| Today | The day's money moves from rules in code: who is waiting, which quote is going cold, which advance is due. Each card shows its evidence and expected rupees from the shop's own history, with the range and sample size |
| Quotes and orders | Quotes from the product list, sent on WhatsApp with a private page to accept and pay the advance by UPI, then an Orders board and recorded payments |
| Live WhatsApp | Messages to the shop's WhatsApp number, and the replies sent from the WhatsApp Business app, arrive through Meta's signed webhook and land on the lead's chat and on Today. Nothing is sent. Off until a Meta app and number are connected ([docs/WHATSAPP.md](docs/WHATSAPP.md)); the demo plays a recorded webhook |
| Money leaks | The five largest places the shop loses money, in rupees counted from its own records, each with its definition, the leads, quotes or orders behind it, and one fix. Beside them: orders by first-reply time, why leads were lost and orders by source, with no rate shown below 10 cases |
| Festival radar | Festivals three to six weeks away, from the government holiday list, beside last year's orders around the same days, with one click to plan a campaign for those buyers who agreed to offers |
| After the sale | Customer groups from orders (Champions, At risk and four more), referral links that credit the customer who sent a lead, review requests, and reorder and birthday reminders for customers who agreed to them |
| Analytics dashboard | Week on week results, funnel, sources, campaign profit, money booked and collected, weekly AI summary |
| Growth Copilot | A chat with six tools over your own records, a visible tool log and approval cards |
| AI checks | What code refused in AI answers, and why |

<table>
<tr><td><img src="docs/images/screenshots/2-leads.png" alt="Leads sorted by priority"></td><td><img src="docs/images/screenshots/6-content.png" alt="Content assistant"></td></tr>
<tr><td><img src="docs/images/screenshots/8-copilot.png" alt="Growth Copilot"></td><td><img src="docs/images/screenshots/3-lead-score.png" alt="Lead score with reasons"></td></tr>
<tr><td><img src="docs/images/screenshots/5-campaign-agents.png" alt="Campaign agents"></td><td><img src="docs/images/screenshots/7-calendar.png" alt="Social calendar"></td></tr>
</table>

Every screen also works on a phone, with the main screens on a bar at the bottom.

![Dashboard, leads, calendar and campaigns on a phone](docs/images/phones.png)

## How it works

![System architecture](docs/images/architecture.png)

The full write-up is in [docs/DOCUMENTATION.md](docs/DOCUMENTATION.md), also as a [PDF](docs/Catalyst-Documentation.pdf).

### Lead scoring

| Score | Where it comes from |
|---|---|
| **Fit** | An XGBoost model trained on 7,392 leads from a public dataset. It reached a ROC-AUC of 0.825 on the 1,848 leads held back for testing ([metrics](ml/reports/metrics.json)). SHAP values show what moved each score. Leads with no website data, such as most WhatsApp and Instagram ones, use a weaker model that knows only the source (0.642), and their page says so |
| **Engagement** | Points for opens, clicks, replies, visits and quote requests. Each loses half its value every 14 days |
| **Priority** | 60% Fit and 40% Engagement. This is what the lead list sorts by |

The language model never sets a score. It only explains one.

The training data comes from an online education company, not a print shop, so Fit is a starting point. Once a business has 30 won or lost leads, it can train its own model with one click. With *n* closed leads, that model counts for *n* / (*n* + 50) of Fit. On the 57 invented closed leads in the demo (15 Dec 2026) it reaches an AUC of 0.46 ± 0.13, no better than a coin toss, and the screen says so ([ml/reports/own-model-demo.json](ml/reports/own-model-demo.json)).

### Keeping the AI honest

- Every reply must match a schema. Code then checks prices, numbers, links and claims, and sends bad replies back with the reason.
- The weekly summary and the campaign researcher must cite a fact from your records, and may only use numbers that are in it.
- The same checks work in Hindi and Hinglish, and code confirms that the AI wrote in the language you chose.
- The Copilot has no tool that schedules, sends or launches. It shows a card, and you click.
- Its tools leave out surnames, phone numbers and emails. It does see lead notes and whatever you type.

## Optional extras

**Score leads with website data yourself.** Start the [scoring service](ml/README.md). The sample leads already carry real scores from the model, and so does any lead added without website data.

**Send real email.** Add a [Resend](https://resend.com) key. Approved emails then go out at their time. WhatsApp and Instagram messages always need your tap. Nothing is ever sent to the sample leads.

**Use your own database.** Create a free [Supabase](https://supabase.com) project, run the files in [supabase/migrations](supabase/migrations) in order in its SQL editor, fill in the two Supabase values in `web/.env.local`, and run `npm run dev` in `web`.

**Put it online.** See [docs/DEPLOY.md](docs/DEPLOY.md).

## Project layout

| Folder | What is in it |
|---|---|
| `web/app`, `web/components` | Screens and API routes |
| `web/lib/services` | Business rules, shared by the screens and the Copilot |
| `web/lib/copilot`, `web/lib/llm` | Copilot tools, language model providers, reply checks, recorded answers |
| `web/lib/data` | One data interface with a Supabase and an in-memory version, plus the sample data generator |
| `ml` | Training, reports and the FastAPI scoring service |
| `supabase` | Database schema, access rules, the once-a-minute job and migrations |

## Tests

Run `npm test` in `web`. For the scoring service, install `requirements-dev.txt` and run `.venv/bin/pytest` in `ml`. The database tests run the real migrations in an in-process Postgres, including the rules that keep each business's data private. Docker is not needed.

## Credits & Inspiration

These open-source projects shaped our design. We studied their ideas and wrote our own code. No source code from them is included in this repository.

| Project | Licence | What inspired us |
|---|---|---|
| [Atomic CRM](https://github.com/marmelab/atomic-crm) by Marmelab | MIT | Declarative Supabase schemas, auth-user sync trigger, fake data provider for demo mode, contact timeline and notes |
| [Atomic CRM, CopilotKit fork](https://github.com/CopilotKit/atomic-crm) | MIT | Wiring an AI copilot into a CRM: page context, approval cards, tool-call log |
| [Twenty](https://github.com/twentyhq/twenty) | Mostly AGPL-3.0 | The same records as a table and a Kanban pipeline, record page with an activity timeline |
| [Postiz](https://github.com/gitroomhq/postiz-app) | AGPL-3.0 | Social calendar with drag to reschedule, per-platform post preview, AI help while writing |
| [Mautic](https://github.com/mautic/mautic) | GPL-3.0 | Points-based engagement scoring |

The training data is the [Lead Scoring Dataset](https://www.kaggle.com/datasets/amritachatterjee09/lead-scoring-dataset) on Kaggle. Its licence is not stated, so it is linked, not included.
