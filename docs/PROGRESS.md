# Progress

The product is called Catalyst. Until 14 December 2026 it was called GrowthLoop, so older commits and the Supabase project still use that name.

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

### Phase 4
- Campaign generator with four AI agents: supervisor, researcher, writer, reviewer. Each step shows live with its output, model and time. The reviewer can send the draft back once
- The researcher may only use numbered facts from our own records, and code rejects any number that isn't in the fact it cites
- A finished campaign has posts, an email and an ad, all saved as drafts. One button approves and schedules everything
- Campaign results: spend, leads, orders, revenue and return
- Content assistant for social posts, emails, blog posts and ads, with one version per platform
- Calendar by month or week: drag to another day with undo, edit with a preview per platform, AI caption rewrites, and a suggested time with its reason
- The AI layer now waits out short overloads, stays inside a time budget, and has a second Groq model as a last fallback
- Writing checks also reject invented evidence ("data shows") and delivery promises
- 108 web tests. Real campaign runs tried with Gemini and Groq, in a production build

### Phase 5
- Dashboard: this week against last, 30 days of leads or revenue, funnel with its weakest step, lead sources, score spread, campaign profit, reach per platform and follow-up results
- Weekly AI summary with three points. Each cites a fact from our records, and code rejects any number that isn't in it
- Growth Copilot: a chat that calls six tools over our own records. It finds leads, reads results, drafts follow-ups and plans campaigns
- Every tool call shows in the chat with its inputs, its result and how long it took
- The Copilot can't schedule, send or launch. It shows a card, and a person clicks the button
- Code checks each answer for invented numbers, false "I sent it" claims, guessed gender and length. A bad answer goes back once, and if it fails again the chat points to the cards instead
- Tools leave out leads' surnames, phone numbers and emails. The AI still sees anything typed into the chat or written in a lead's notes
- Chats are saved and can be reopened. Their cards show the current state, so an old chat never offers a button that no longer applies
- 134 web tests. Real chats tried with Gemini and Groq, in a production build, on desktop and at phone width

### Phase 6
- The demo runs without any keys. It plays back 97 answers recorded from real Gemini and Groq runs on the sample data, marked "Recorded output". Requests with no recording say so instead of inventing one. `npm run record-ai` in `web` records them again
- Saved lead explanations no longer quote ages such as "17 hours ago", which would go out of date
- Weekly summary advice about contacting leads can only link to leads or follow-ups
- A page for wrong addresses, a logo icon, and an optional guest demo button for the live version
- README, [DOCUMENTATION.md](DOCUMENTATION.md) with its PDF (`docs/build-pdf.sh` rebuilds it), architecture diagram, [SUBMISSION.md](SUBMISSION.md), [SHOTLIST.md](SHOTLIST.md) and eight screenshots taken with live AI
- [DEPLOY.md](DEPLOY.md) and `render.yaml`, ready to use
- 151 web tests and 16 scoring service tests

### Phase 7: full check and redesign
- Tested every feature from start to finish in a scripted browser, before and after the redesign. All 17 flows pass with live AI
- New look based on poster printing: four inks, narrow poster type, halftone dots. Campaigns and content show as posters, and calendar posts are filled with their platform's ink
- The score drawing now comes from the numbers. Each disc grows with its score and the overlap shows priority
- New front page at `/` where visitors can drag Fit and Engagement and watch the score change
- The dashboard opens with the next lead to call, and shows the whole loop as one strip of live numbers
- Phones get a bottom bar, lead cards and an upcoming-first calendar. Tablets get an icon rail. No sideways scrolling from 320 px up
- Page changes are animated, and all motion respects the "reduce motion" setting
- Accessibility scan (axe, WCAG 2.1 AA) finds no problems on 14 pages
- Fixed: AI drafts could promise a delivery time in numbers, such as "ships in 3-5 days". Those are now rejected
- Fixed: Copilot answers that arrive in parts could lose the space between sentences
- Fixed: sample messages wrote "a3 poster" instead of "A3 poster"
- 161 web tests and 16 scoring service tests. New screenshots, PDF, README and icon

### Improvement plan, phase 1: critical fixes
- Fit no longer treats unknown website data as zero. Website numbers can be empty in the database, and a lead without them is scored by a second model that uses only the lead source (held-out ROC-AUC 0.642, in `ml/reports/metrics.json`). The lead page says what each score is based on, and code rejects AI text about website behaviour nobody measured. Leads added by hand in the keyless demo get this model's real recorded score. 174 web tests and 23 scoring service tests
- Renamed the product to Catalyst everywhere, matching the repository
- Ready to deploy, not deployed yet. A live site refuses to start without its Supabase settings. If every AI provider fails, the sample business plays a recorded answer and labels it. Recorded examples now cover more leads and six Copilot questions, and the app only offers examples that work. Guest demos and AI calls are limited, guests are deleted after 48 hours, and the scoring service needs a shared key when hosted. `npm run smoke` plays the whole tour in a real browser, against the local demo or a live address
- Follow-ups can really go out. An approved message opens in WhatsApp or the owner's email app with the text filled in, or is copied, and the lead's timeline shows how it was sent. With a Resend key, approved emails go out by themselves and a refusal is shown with its reason. The sample business never sends real email, and its invented phone numbers are never opened. Posts and content can be copied or downloaded, marked as posted and given real results, which the best-time advice learns from
- Approved work now goes out on time, with no page open. The database calls a protected address every minute when something is due. Each message is claimed before it is sent, so two runs or two clicks never send it twice, and a send that was cut off is never repeated by itself. WhatsApp and LinkedIn messages and posts become "due now" with a tile on the dashboard, because only the owner can send those. Two tabs can't save or launch one campaign twice. Not yet tried on the live database
- Leads can be edited and deleted. A change to what the Fit model reads gives a new score, and deleting asks first. Adding someone who is already in the list offers to open that lead or add them anyway. Phone numbers need 10 to 15 digits, entries like "N/A" count as empty, and a bad id in any address gets a clean 404
- Fit learns from the shop's own won and lost leads. One click in Business profile trains a small model in TypeScript, tests it five times on leads it hasn't seen, and mixes it with the public model. The lead page shows both opinions and their reasons. On the sample shop the test score is 0.56 ± 0.17 on 44 leads, a weak signal, and the app says so. Leads can note who is buying. The sample data now makes organised buyers close more often, because before that rule the buyer type had no effect to learn
- Leads come in by themselves. Every business has a public enquiry form at `/f/<address>`, with a hidden field and two limits against spam. Each campaign has a short code, a link and a QR code, so its leads are credited to it and show up on its page within a minute. Campaigns can be chosen in the lead forms and in a CSV column. Owners can log a day of spend, impressions and clicks. "Paste a chat" fills in a lead form from a conversation; phone numbers and emails never reach the AI, and code checks that every detail is really in the chat.
- AI answers are checked harder. Numbers are compared with what they count, so "7 days" no longer proves "7 orders". Prices are read in every Indian format, and cashback, BOGO, free shipping and promised times are blocked. A total is allowed only as list price times a quantity the lead gave. Follow-ups can't stall with "we'll get back to you"; the question goes to the owner instead. Campaign findings compare the group with all leads and can't repeat how the group was chosen. Each point in the weekly summary must name one source, campaign or lead and compare two numbers
- New "AI checks" page: what code refused and why, and the last 50 AI answers with model, tries and time

### Improvement plan, phase 3: polish and scale
- The leads page loads 50 at a time, with filters, search and page in its address. The database adds up engagement (`lead_engagement` view), and a test checks it gives the same numbers as the app. 168 sample leads, checked in a browser with paging, search and a dragged card
- The unused `board_position` column is gone. The board sorts by priority
- A dashboard without leads offers three ways to add some. The calendar has a tray for drafts without a day: drag one onto a day, or drop a post there to take it off. Tested in code, not yet looked at in a browser
- When the Copilot can't answer, the error shows above the message box and is never saved as an answer. Lookups and drafts from that question stay in the chat. Sign-up emails use the site's own address instead of a request header. The unused second model tier is gone
- Deleting a post or a piece of content asks once more, in place. Once a person rewrites AI text, it counts as theirs
- Settings page: change the points for each kind of activity, how fast they fade and the most per day, and see how many leads moved between hot, warm and cold. Make, change and delete the groups campaigns are written for, with a live count

### Improvement plan, phase 4: new features
- Hindi and Hinglish. The profile has a language, and a lead can have their own. Follow-ups, posts, emails, ads and the campaign writer use it, and a piece of content can use another one. The price, discount, delivery time, evidence, tracking and stalling checks now read Devanagari and Hindi in English letters, including ५ and रुपये, and text in the wrong language is sent back (62 tests). Two sample leads are written to in Hindi and Hinglish. Their recordings, and one ad and one post, are waiting for the free AI limit.
- Poster briefs. A fifth campaign agent, the Designer, writes one for every post: the picture, the layout, the shop's colours and the words on it. Content ideas get them too, and any post can ask for one. The brief sits beside the post with a Copy button, shapes the preview, and says when the caption has changed since. The profile has up to six brand colours, and our code refuses any other colour, invented prices and famous characters. If the briefs fail, the campaign is still saved. Also fixed: the live database path lists its columns by name, and a missing one no longer compiles.
- Two versions of a follow-up message. The owner or AI writes them, new drafts are split evenly, a lead keeps their side when a draft is written again, and replies are counted per version. After 20 sends the page shows both reply rates, suggests the better one, and says how likely it is that the gap isn't luck (an exact sum, tested against a value worked out by hand). One click makes new drafts use it. Words the owner changes leave the test. The sample test is built from replies that are already on the leads' timelines.
- CSV export. Leads download exactly what the filters show, across all pages, with headings the import reads, so a file can go back in. Follow-ups come one row per message, and campaigns with the same figures as their pages. Text that a spreadsheet would run as a formula is marked as text, and Excel shows ₹ and Hindi correctly.
- Instagram. Paste a chat reads Instagram conversations, and usernames are hidden from the AI like phone numbers. A username alone is enough to save a lead, spot a duplicate and send a follow-up: one button copies the message and opens their chat. The Meta webhook is a stub that is off by default: it checks signatures and reads messages but saves nothing. docs/INSTAGRAM.md lists what is missing. It has only been tested with made-up messages, never a real Meta app.
- README, documentation, plan, submission text and architecture drawing now describe what the code does. Still to fill in once the AI recordings are done: the number of live answers and their response times, the 8 screenshots and the PDF.

### Growth plan (docs/GROWTH-PLAN.md is kept out of the repository)
- S1, time limit. One AI task could run for about 77 seconds, because a busy provider added a wait and a second full try. Now each try gets only the time that is left, nothing starts with under 3 seconds left, and a provider that ignores the stop signal is dropped. Tested with stuck, slow and busy providers: `generate()` ends within 45 seconds and a chat turn within 30. Everything the Copilot does for one question shares 52 seconds
- S1, duplicates. `leads.phone_key` holds the last ten digits, filled in by the database. Adding, importing and the enquiry form now look people up by index instead of reading every lead. The warning with "add anyway" is unchanged
- M1, WhatsApp chat import. Leads, Import chats takes .txt and .zip exports, shows a preview, and saves each chat whole or not at all (one database function). Importing again adds nothing. Matches by earlier chat, phone, then exact name. Asks when dates or the owner's name are unclear. A reply in a chat stops that lead's waiting follow-ups, and is checked again before anything is sent
- M1, lead page has a Conversation tab with search, next to the timeline. "Paste a chat" now keeps the chat, and messages can be pasted onto any lead
- M1, demo: 81 invented chats that follow each lead's timeline, and three sample exports for the tour. Tests compare the demo store with the real SQL step by step, including rollback and access rules. The smoke test imports one file
- M2, chat reader. One AI call per chat lists typed facts with a quote and a message. Code checks each quote, side, amount, quantity, product and date, and drops what fails after one correction. Dates are worked out by code in English, Hinglish and Hindi (`lib/chat-import/dates.ts`). Waiting chats are read by the once-a-minute job, at most 60 a day per business, so the owner's own requests keep room in the free limit
- M2, lead page has "From the chat": accept, edit or reject, with a link to the message. Accepting fills in the lead, moves its stage or keeps the reason it was lost. Everything else is added as a note until M3 and M5
- M2, accuracy set: 40 labelled chats in `web/tests/fixtures/extraction-gold.json` (3 sample files, 22 demo chats, 15 written with a trap). Labels were written before any AI run. `npm run eval-extraction` writes `ml/reports/extraction.json`
- M2b, answer once. New tables `business_facts` and `open_question_log`. An open question on a draft or from a chat has a box for the answer, and the answer then goes into every writing prompt and the Copilot. The check (`lib/llm/answers.ts`) takes out only what a saved answer fully covers, with its condition, and judges the rest by the old strict rules. New refusals: payment terms, refunds and guarantees nobody saved. All 135 recorded texts still pass. Business profile lists the answers, and the open questions with how many leads asked. The demo has four saved answers
- M3, quotes and orders. New tables `products` (the product list moved out of `businesses.products`, with ids, and the migration copies it over), `quotes`, `quote_items`, `orders`, `order_events`, and `businesses.upi_id`. The database refuses lines or totals that don't add up. Quotes start from what the chat reader found. Sending opens WhatsApp in the lead's language with a private 22-character link. The customer's page `/q/{token}` needs no account, reads through two database functions only, shows a UPI button and QR code, and lets them accept or decline (Hindi labels for Hindi leads). Accepting makes one order and moves the lead to won. Orders board with stages, late and due-soon marks, and payments recorded by the owner (once per Razorpay payment id). Dashboard shows collected money next to revenue, and lead lists show each quote's status. Razorpay payment links and the webhook are written and tested against recorded requests, but no account exists, so they are off. Tests check that the SQL functions and the demo's TypeScript give the same public view, and the smoke test makes, sends, accepts and records a quote. The AI quote draft in the plan was cut: the quote already starts from facts the chat reader found, so a second AI call added little
- M4, Today. `/today` is the first screen after signing in. New table `actions`, made by eight rules in `lib/services/actions.ts` (new enquiry within 48 hours, quote unanswered for 48 hours, quote running out, advance due, order due tomorrow, review 2 to 7 days after delivery, open question, gone quiet), at most one per lead, refreshed when Today opens and every 15 minutes by the scheduled job. Chances come from `lib/scoring/stage-rates.ts`: Beta-binomial smoothing toward starting estimates, a 90% range, own rate by source from 20 cases, and ages binned at 0, 3 and 7 days. Hand-worked tests for the Beta functions. Today takes turns between kinds for its 7 top cards. Cards open WhatsApp with a code-written message in the lead's language and mark themselves done. Done and snooze (tomorrow 9:00, 3 days, a week). Rupees recovered on Today and the dashboard. This week tab: counts, three rates with exact 90% ranges, hidden below 10 cases, quotes at risk, the weekly summary. Web push: manifest, service worker, `push_subscriptions` table and an 8:30 send in the scheduled job, off until VAPID keys are set. The smoke test opens Today and finishes a card. Fixed in passing: a quote for a sample lead put its invented number in the WhatsApp link; now sample leads get no number, as follow-ups already did
- M5, after the sale. New tables `review_requests`, `referral_codes` and `occasions` (a business of null is a shared calendar every owner can read), and the columns `leads.referred_by`, `leads.marketing_ok` and `businesses.review_url`. Customer groups (Champions, Loyal, Promising, At risk, One-time, Lost) come from orders by fixed rules in `lib/services/after-sale.ts`: recency 14 and 45 days, frequency 1, 2 or 3+, and spend against the middle customer. A repeat buyer is At risk past 1.5 times their usual gap. Settings shows the groups with counts, spend and how many can get reminders, and a segment can filter by group. Each customer gets a six-letter referral code; `?r=CODE` on the enquiry form credits them, and the lead page shows what their link brought. Review cards on Today now send the shop's review link and the customer's referral link, and an order asked once is not asked again. Two new Today rules, reorder and occasion (from 21 days before a birthday or anniversary), only for customers who ticked the new consent box on the form or whom the owner marked, and never after an opt-out. Accepted occasion facts from chats with a day become the lead's dates. A second quote for a customer who already bought no longer overwrites the value of the first sale, in the app and in `decide_quote`. The demo has repeat orders (2 Champions, 2 At risk), a referral chain, review requests and three dates. The smoke test gains a step: a friend opens a referral link in a fresh browser and the enquiry is credited (4 of 6 smoke tests pass; the first two still wait for S0 recordings). Checked in the browser on desktop and phone: axe finds nothing on Today, the lead page and Settings, nothing overflows, and an enquiry through a referral link is credited. The repeat-order chance is a starting estimate (25%) until customers have a month of history
- M6, festival radar. `web/lib/data/calendar/occasions-2026-2027.json` holds 23 festivals for 2026 and 2027 from the DoPT holiday lists (O.M. F.No.12/2/2023-JCA of 3 July 2025 and 16 July 2026, as reproduced on staffnews.in), with a source on every row and moon-dependent dates marked approximate. `lib/services/radar.ts` finds festivals 21 to 42 days ahead and counts last year's orders 10 days either side, by the day in India; it shows those with 3 or more, or every festival for a shop younger than 300 days, marked no history. Cards are worked out when Today opens, not stored, because the actions table needs a lead. "Plan a campaign" makes a segment with two new filter rules (ordered between two days, agreed to offers) and opens the campaign builder with it chosen and the goal filled in; editing the segment in Settings keeps those rules. The demo adds people who asked around last year's festivals that are now in range, half of whom bought, so on 15 Dec 2026 it shows Makar Sankranti (6 orders, ₹7,491) and Republic Day (3 orders). Adding only buyers made the shop's own model jump to 0.74 AUC, an artifact of the generator, so the non-buyers bring it back to 0.46 ± 0.13 on 57 closed leads (saved in `ml/reports/own-model-demo.json`). Checked in the browser: axe clean on Today, the campaign builder and Settings, on desktop and phone. Tests use fixtures and a fixed clock; the smoke test plans a campaign from the radar when a festival is in range
- M7, money leaks. `web/lib/metrics/index.ts` has eight pure functions (conversion by source, reply speed, quote win rate by price band and product, unfollowed quotes, lost reasons, repeat rate, revenue around festivals, cost per order), each returning value, n, breakdown and definition, with no rate under 10 cases. `lib/services/leaks.ts` reads the rows once and ranks up to five leaks in rupees with their rows and a fix. `/insights/leaks` shows them with the three rate tables; the This week tab names the largest as "Fix this week"; Money leaks is in the menu. The Copilot gets `find_leaks` and `get_metric` (read only) and three new suggested questions. Owners pick why a lost lead was lost from the fixed list on the lead page; it clears if the lead reopens. Reply speed counts leads at least 14 days old, not only closed ones, because slow leads mostly sit open. The demo answers keener leads within the hour by moving only the time of the first reply, so every lead's story and chat stay word for word the same (the gold chats still match), and lost leads get reasons from their own random draw. Tests: every metric against SQL by hand on the sample data in PGlite, edge cases on fixtures, the reply-speed leak hidden for small gaps or samples, the Copilot sent back for an invented ₹ figure and given no rate under 10 cases. axe clean on the report and the This week tab at desktop and phone width. The smoke test opens the report and follows "See every leak"
- M8, live WhatsApp sync, built and tested with samples only (the user chose this on 15 Dec 2026; no Meta app or number exists). `POST /api/webhooks/whatsapp` checks `X-Hub-Signature-256`, reads `messages` and `smb_message_echoes` (field names checked against Meta's reference), finds the shop by `phone_number_id` (new `businesses.whatsapp_number_id`, unique, set in Business profile) and saves through `import_chat`, keyed by Meta's message id. New leads have origin `whatsapp` and are scored. Migration `20261215040000_whatsapp_sync.sql`. Today puts an enquiry still inside its first hour first in its group. The keyless demo has "Play a sample WhatsApp message", which runs `lib/data/samples/whatsapp-webhook.json` through the same code and opens the new chat. `docs/WHATSAPP.md` has the coexistence steps, India rates from provider pages (Meta's rate card not read directly; sources disagree on its date) and what is missing. Tests: signed valid, wrong signature, changed body, repeated delivery, unknown number, known customer by phone with the owner's reply and a stopped follow-up, the sample reaching Today. axe clean on Today and Business profile at desktop and phone width. The smoke test plays the sample

- S0, recordings and checks (15 Dec 2026): `record-ai --stale` redid every recording our checks no longer accept, including the three new Copilot questions and the two M2b drafts, which now quote the saved delivery time. The recorder gained `--at=<time>` to record on a later demo date beside the versions already saved, and a job that records the campaign a played-back Copilot plan starts. Copilot playback now plays the first saved version that passes the answer check, as other AI tasks already did (test in `tests/copilot-playback.test.ts`). No check was relaxed. 273 recordings; all 824 web tests, 24 scoring tests, the build and 9 smoke tests pass. Chat reader accuracy committed in `ml/reports/extraction.json`: precision 0.97, recall 0.77, details right 101 of 104, on 40 invented chats
- S0, screenshots and PDF (15 Dec 2026): the 8 screenshots were retaken from the keyless demo at 1440 px wide (2x), with recorded AI output marked as such, and `docs/Catalyst-Documentation.pdf` rebuilt: 21 pages, 5.0 MB
- S0, push (15 Dec 2026): `main` (M1 to M8 and the S0 work, a fast-forward from `chat-import`) pushed to GitHub with the user's approval. Checked on GitHub: the README shows Catalyst and all 9 images load. The tour now includes the leak report, "Where am I losing money?" and the WhatsApp sample

- S0, deploy (15 Dec 2026, with the user's approval; the user made the Render service and copied the secret keys): live at https://catalyst-theta-two.vercel.app. Vercel project `catalyst` set up from the terminal (`vercel link`, `web/scripts/vercel-env.sh` for the ten settings, region `bom1` beside the database in `ap-south-1`, `web/.vercelignore`). Render runs `catalyst-scoring` from `render.yaml`: `/health` answers, a call without the key gets 401, and a call with it returns a Fit score with SHAP contributions. Supabase project `growthloop`: the 20 missing migrations applied, and the live schema matched a PGlite run of every migration file (392 columns, 38 policies, same fingerprint); Vault holds `app_url` and `cron_secret` (checked equal to the Vercel value by hash, never printed), and the once-a-minute job calls the app. Live testing found and fixed four bugs, each with a test: (1) every guest after the first got "The sample business could not be loaded", because referral codes are unique across all shops and every copy drew the same ones; (2) Today showed "Nothing waiting on you" on a guest's first visit, because Next.js remembers GET responses for the rest of a render, so the card list read before saving came back again after it; every server Supabase request now has its own abort signal; (3) every Today visit, and the scheduled job every 15 minutes, rewrote all 98 cards one by one, because Postgres returns JSON keys in its own order; (4) the scheduled job read every guest copy's sample chats with live AI, 193 calls in 35 minutes, which used up Groq's free 100 a day; sample shops are now read in the background from recordings only. The smoke test now picks the Save answer button inside its own question, takes a past customer from the won leads, waits 15 s for a live import, and skips the keyless-only WhatsApp sample on a live site. Live smoke: all 8 live steps passed (the tour with live Gemini answers and one labelled recorded campaign step, the chat import, answers, quotes, Today, referrals, the festival radar, money leaks); the demo smoke passes 9 of 9; 828 web tests pass

- Submission document (15 Dec 2026): page 1 of `docs/Catalyst-Documentation.pdf` is now a cover for the jury with the live link and a QR code to it, the GitHub link, six proof points taken from the sections that measure them, and a three-minute path through the live site. Added where the app runs (System Architecture), phases 8 and 9 (Implementation Methodology), the four bugs only the live site showed (Challenges) and a real WhatsApp number as the first future step. 23 pages, 5.0 MB, all 12 required sections

- Documentation design (15 Dec 2026): the PDF now looks like the app. A yellow poster cover with crop marks, halftone dots, the loop, a QR code and both links; an "At a glance" page with four number tiles and the three-minute path; each section opens on a new page with its number in magenta over a cyan, magenta, yellow and key colour bar; Archivo throughout (kept in `docs/fonts` with its OFL licence so the build works offline); page numbers; challenges as cards; screenshots with a yellow offset shadow. 28 pages, 6.1 MB. Text and numbers unchanged

## In progress
- None

## Next
- The user: sign up once on the live site with a real email and open the confirmation link, then add the live link to the submission form
- P3 ideas, after asking the user

## Not verified yet
- The WhatsApp webhook with a real Meta app, number and coexistence onboarding; and migration `20261215040000_whatsapp_sync.sql` on a live database
- Signing up on the live database with a real email, and loading the sample business into a real account. This needs a person to open the confirmation email. The screens inside the app have been tested live as a guest, which uses the same database code.
- Razorpay payment links and the webhook. No Razorpay account was made, so they have only been tested against recorded requests.
- Web push. No VAPID keys were made, so the morning reminder has only been tested with a stand-in sender.
- Approved emails going out through Resend. No Resend key is set on the live site, so approved emails wait as "due now" like WhatsApp messages.

## Needed from the team
- Days left, hours per day, team size

## Decisions that differ from the plan
- IMPOSTER keeps its placeholder details. The team chose to skip the real report.
- `Lead Origin` is not a model feature. Its values describe the education company's own forms and don't carry over. Leaving it out cost 0.0004 ROC-AUC.
- Quick AI tasks use `gemini-3.5-flash-lite` (about 1.5 s). `gemini-3.8-flash` took 72 s on a trivial prompt, so it is kept for longer writing only.
- Hot starts at 60 and warm at 35, not 70 and 40, because engagement rarely passes 65.

## Limits to state in the documentation
- WhatsApp, LinkedIn and social posts need the owner's click. Their official APIs need a business approval we don't have.
- The app can't read the owner's inbox. Replies arrive when the owner imports or pastes a chat, or logs them by hand.
- WhatsApp exports carry no phone number unless the contact isn't saved, so most chats are matched by name. The preview shows the match before anything is saved.
- Groq's free limit is 8,000 tokens a minute, about one campaign. If Gemini is also overloaded, a step can fail and needs the "Try this step again" button.
- Code catches invented prices, discounts, evidence and delivery times, but not every vague claim, such as "draws repeat visitors". That is why a person approves everything.
- The Copilot shows each step as it happens, but the answer appears all at once, not word by word.
- The Copilot remembers the last six questions in a chat, and full tool results for the last two, to stay inside the free limits.
- The AI checks compare each number and what it counts, such as 7 days or 7 orders. They can't tell that a correct number was given to the wrong lead or campaign.
- Hindi and Hinglish checks read common wording, not every way to say something.
- The Instagram webhook is a stub. It saves nothing.
- Rupees recovered shows timing, not cause: an order that came within 14 days after a card was done.
- The Today chances use days since a lead or quote started, not days since last contact.
- "They reviewed" is the owner's word. There is no Google API, so a review is never checked.
- The festival calendar covers 2026 and 2027 only, from the Delhi list of central government offices. Regional festivals and seasons such as weddings and college fests are not in it, because no source gives them dates. It needs a new file each year.
- The demo makes last year's customers for the festivals that are three to six weeks from the day it is opened, so the radar cards change with the date and some weeks have none.
- The app cannot see UPI payments. The customer sends a screenshot and the owner records the payment.
- The model learned from an education company's leads, not a print shop's.
- Only 58 training rows came from social media, so the Instagram effect is weakly supported.
- The dataset's licence is not stated on Kaggle. We link to it and don't redistribute it.
- Without an AI key, the weekly summary plays only while the sample data is untouched. After changes it says there is no recording.

## Known bugs
- None known
