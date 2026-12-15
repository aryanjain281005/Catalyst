---
title: Catalyst
subtitle: AI-powered business growth and marketing automation
---

<section class="cover">
<i class="crop tl"></i><i class="crop tr"></i><i class="crop bl"></i><i class="crop br"></i>
<p class="event">SVC Tech AI Buildathon 2026<br>Problem Statement 02</p>
<p class="title">Catalyst</p>
<p class="tagline">AI-powered business growth and marketing automation for small shops whose sales happen in chats.</p>
<div class="loop"><span>Lead</span><i>→</i><span>Score</span><i>→</i><span>Follow-up</span><i>→</i><span>Campaign</span><i>→</i><span>Content</span><i>→</i><span>Calendar</span><i>→</i><span>Dashboard</span></div>
<div class="cover-foot">
<img src="images/live-qr.png" alt="QR code for the live site">
<p><b>Try it live</b><br><a href="https://catalyst-theta-two.vercel.app">catalyst-theta-two.vercel.app</a><br>Choose "Open the demo". No sign-up.</p>
<p><b>Read the code</b><br><a href="https://github.com/aryanjain281005/Catalyst">github.com/aryanjain281005/Catalyst</a><br>Runs on a laptop with no keys.</p>
</div>
<div class="colorbar"><i></i><i></i><i></i><i></i></div>
</section>

<section class="glance">
<p class="kicker">At a glance</p>
<div class="stats">
<div><b>0.825</b><span>ROC-AUC of the lead scoring model on 1,848 held-out leads. The top fifth converted at 2.08 times the average rate.</span></div>
<div><b>97%</b><span>of the facts the chat reader suggests are right, on 40 WhatsApp chats labelled by hand.</span></div>
<div><b>852</b><span>automated tests, plus a browser test of the tour that passes on the live site.</span></div>
<div><b>₹0</b><span>to run. Every service is on a free plan.</span></div>
</div>
<div class="claims">
<p><b>Every required feature, in one loop.</b> Seven screens plus a Growth Copilot, all sharing one set of records.</p>
<p><b>AI that can't make things up.</b> Code checks every AI answer for invented prices, numbers and promises, and sends it back with the reason.</p>
</div>
</section>

::: tryit

**Try it in three minutes** on the live site

1. **Today:** the home screen lists the money moves for today, each with its evidence and the rupees at stake. Mark one done.
2. **Leads:** open the first lead. Its Fit score shows which facts raised or lowered it. Choose "Explain this score".
3. **Copilot:** ask "Where am I losing money?". It reads the leak report and answers only with numbers its tools found.
4. **Campaigns:** start a new campaign and watch five AI agents plan, research, write, review and brief the posters. Launch it.
5. **Calendar:** the campaign's posts are on it. Drag one to another day.
6. **Dashboard:** choose "Write this week's summary". Every number in it is checked against the records.

:::

## <span class="n">1.</span> Project Overview {#project-overview}

<p class="lede">Catalyst is one place where a small shop turns enquiries into orders: it shows who to answer first, writes the messages, plans the marketing and counts what earned money. AI does the work, and the owner decides.</p>

What makes it different is that these are not seven separate tools. They share one set of records and form one loop: lead, score, follow-up, campaign, content, calendar and dashboard, each feeding the next.

On top sits the Growth Copilot, a chat that can search those same records and prepare work. Ask it to "write follow-ups for my two hottest quiet leads" and it finds the leads, reads their history, writes the messages and shows them with an approve button.

The name is the idea: a catalyst speeds up a reaction without taking it over. Two rules hold everywhere:

::: rules

**A person decides.** AI output is always a draft. Nothing is scheduled, launched or sent until the owner clicks.

**AI may not invent facts.** Code checks what the AI writes before anyone sees it, and sends it back when it contains a made-up price, number or promise.

:::

The demo business is IMPOSTER, a sample shop that prints custom posters. All its leads, orders and results are invented and labelled as demo data.

| Required feature | Where it is in Catalyst |
|---|---|
| Intelligent lead management | Leads: table, board, WhatsApp chat and CSV import, record with conversation and timeline |
| AI lead scoring | Fit, Engagement and Priority scores, with reasons |
| Automated follow-up assistant | Follow-ups: AI message plans across WhatsApp, email, Instagram and LinkedIn, and tests of two versions |
| AI content marketing assistant | Content: posts, emails, blog posts and ads in the brand's voice, in English, Hindi or Hinglish |
| Social media content planner | Calendar: month and week, drag to move, previews, best time, a poster brief for each post |
| AI marketing campaign generator | Campaigns: five AI agents build a full campaign |
| Business analytics dashboard | Dashboard: funnel, sources, campaign profit, weekly AI summary |
| Extra: Growth Copilot | A chat that uses eight tools on the business's own records |
| Extra: AI checks | What code refused in AI answers, and why |

## <span class="n">2.</span> Problem Statement {#problem-statement}

<p class="lede">A small shop's sales happen in chats, and nothing in a chat app says which customer is worth money today.</p>

::: scene

**An evening at a poster shop.** *(An illustration, not data.)* Four messages arrive within an hour. A college fest wants 40 A3 posters by Friday. A regular asks about framing a birthday photo. Someone writes "price?" and nothing more. And a quote sent three days ago is still unanswered. The owner replies to whoever wrote last. The fest order, the biggest of the four, waits until morning, and by then they have asked another shop.

:::

That evening holds the four problems Catalyst solves:

1. **No order of importance.** Every enquiry looks the same, so a serious buyer waits behind someone who was only browsing.
2. **Forgotten follow-ups.** A lead goes quiet after a quote, and nobody writes again.
3. **Marketing without memory.** Posts and campaigns are made from scratch, without looking at what past ones earned.
4. **Scattered tools.** Customer records, email, design and scheduling sit in different products that don't share data, and each costs money.

General AI chat tools help with writing, but they don't know the business. They can't say which lead to call, and they make up prices and discounts.

The task is to build one platform that manages leads, scores them, automates follow-ups, creates and plans content, generates campaigns and reports results.

## <span class="n">3.</span> Proposed Solution {#proposed-solution}

<p class="lede">Catalyst follows a customer from the first message to the repeat order. Each step below feeds the next, and a person approves anything that leaves the shop.</p>

### Know the shop

- **Business profile.** Products, prices, audience, tone and sample lines. Every AI feature works from it.
- **Answer once.** When a customer asks something the shop has not told the AI, such as how long delivery takes, the question waits for the owner. One answer is enough: every writer may use it from then on, with its numbers and conditions. The profile lists the saved answers and the open questions, with how many leads asked each one.

### Catch every enquiry

- **Enquiry form.** Shared as a link or a QR code. Each campaign has its own link, so its leads are credited to it.
- **WhatsApp exports.** Most of a shop's sales history is in WhatsApp. The owner drops one or many exported chats into the app. Code reads Android and iPhone formats, 12 and 24 hour clocks, Hindi and emoji, and works out the order of day and month from the whole file, asking when both are possible. A preview shows which lead each chat belongs to before anything is saved. A message is never added twice, a reply stops the customer's waiting follow-ups, and each file is saved whole or not at all, and can be taken out again.
- **Pasted chats.** Paste a WhatsApp or Instagram chat and AI fills in the lead form for the owner to check. An Instagram username is enough to save a lead.
- **CSV and by hand.** Imports show a preview, catch duplicates and list errors by row. Leads appear as a filtered table and a drag-and-drop board, and download as CSV.
- **Live WhatsApp.** Built and tested with signed sample webhooks, not yet with a real Meta app: once a shop's number is on Meta's Cloud API with coexistence, customers' messages and the owner's replies from the WhatsApp Business app arrive by themselves through the same path as an imported chat. Catalyst never sends from it.

### Read what customers said

AI reads a chat's new messages and lists what matters: what the customer wants and by when, a price the owner gave, a yes, an advance, a delivery, an occasion, a complaint, a reason for not buying, a question still open. Each fact shows the customer's exact words and links to the message. The owner accepts, edits or rejects it, and the app says beforehand what accepting will change. Nothing on the lead changes before that.

### Know who matters

Each lead gets three numbers. **Fit** comes from a trained model and says how much this lead resembles ones that bought. **Engagement** adds points for recent actions and fades over time. **Priority** combines them and sorts the list. The lead's page shows which facts raised or lowered the score, and AI puts that into plain English with one next step.

### Start each day with money moves

**Today** is the home screen: a short list of what to do, each card with its evidence and the rupees at stake.

- Reply to the customer who wrote an hour ago, nudge the quote that was opened but not answered, collect the advance on a confirmed order, get tomorrow's order ready, ask last week's customer for a review, check in with a lead who went quiet.
- Rules in code make each card from the rows, at most one per lead, and the list takes turns between kinds so one busy kind can't hide the rest.
- **Expected rupees** are the chance times the amount. The chance is counted from the shop's own history (leads, quotes and orders still open at the same age, by source once a source has 20 cases), pulled toward a starting estimate while the history is small, and shown with a 90% range and the number of past cases.
- A card with a ready message opens WhatsApp in the lead's language, with amounts and dates from the rows. An order within 14 days after a card for that lead was done counts as rupees recovered, which shows timing, not proof.
- **This week** compares the last 7 days with the 7 before, with each rate's sample size and range, and hides rates below 10 cases. A morning reminder at 8:30 can go to the owner's phone by web push once the site has push keys.

### Follow up without forgetting

The owner picks a goal, and AI writes one to four messages from the lead's history in the brand voice. The owner edits, approves or discards them. A logged reply stops the rest, and an opt-out stops all contact. To **test two versions** of a message, leads are split evenly and replies counted; after 20 sends the app suggests the better one, with both reply rates and how likely it is that the gap isn't luck.

### Quote, order and get paid

- A quote takes lines from the product list, a discount, an advance and a validity. If AI has read what the customer wants from the chat, the quote starts from it. Code works out every sum, and the database refuses a quote whose total doesn't add up.
- Sending opens WhatsApp with a short message and a private link. The customer's page needs no account: it shows the lines and the advance, a UPI button and QR code with the amount filled in, and buttons to accept or decline. Hindi readers see it in Hindi.
- Accepting wins the lead and starts an order. The Orders board shows each order by stage with late ones marked, and the dashboard counts money booked and money collected. A Razorpay payment link is in the code as an option, untested against the real service.

### Keep customers coming back

- Orders sort customers into six groups by fixed rules on how recently, how often and how much they buy. Champions ordered again lately and spend at least as much as most; At risk ordered more than once but is past one and a half times their usual gap. A campaign can be aimed at one group.
- Each customer gets a **referral link**; an enquiry through it is credited to them, and their page shows what it brought, such as 3 enquiries, 2 orders and the rupees from them.
- After delivery, Today suggests asking for a review, with the customer's referral link in the same message. It also suggests a message when a repeat buyer is overdue and three weeks before a birthday or anniversary, only for customers who agreed to offers, and never after they asked to stop.

### Plan the next sale

- **Festival radar.** Today lists festivals three to six weeks away, with dates from the central government's holiday lists for 2026 and 2027 and a source on every row, and counts what the shop sold around the same festival last year: "Around Makar Sankranti last year: 6 orders, ₹7,491, from 6 customers." Festivals that brought fewer than 3 orders are left out. "Plan a campaign" makes a group of last year's buyers who agreed to offers and opens the campaign builder with it chosen.
- **Campaigns by five agents**, in view: a supervisor plans, a researcher reads the shop's own records, a writer creates posts, an email and an ad, a reviewer approves the draft or sends it back once, and a designer writes a poster brief for each post.
- **Content and calendar.** Posts, emails, blog posts and ads on demand. Posts land on a calendar at a suggested time with the reason shown, and can be dragged, edited beside a preview and rewritten. A poster brief gives the headline, scene, layout, brand colours and a prompt for an image tool.
- **Three languages.** English, Hindi or Hinglish, per business and per lead. Code checks that the AI really used it, and the checks on prices and promises read Hindi too.

### See what earned money

- **Dashboard.** This week against last, where leads drop out, which sources and campaigns bring money, and who needs attention. On request, AI picks the three points most worth acting on this week, each linked to the fact behind it.
- **Money leaks.** The five largest places the shop is losing money, each in rupees that add up from rows: quotes with no message for two days, leads lost after a slow first reply, leads lost on price, balances due on delivered orders, open leads gone quiet, and campaign spend with no orders. Each shows its definition, how many cases it rests on, the rows behind it and one fix. In the sample shop on 15 Dec 2026, 15 of 31 leads answered within the hour bought, against 4 of 44 answered later; the generator builds that in. A rate from fewer than 10 cases is never shown.

### Ask in plain words

The **Growth Copilot** reaches all of this from one chat. Ask it to "write follow-ups for my two hottest quiet leads" and it finds the leads, reads their history, writes the messages and shows them with an approve button. Each tool it uses is shown with its inputs, result and time taken.

### Send, by a person's hand

An approved WhatsApp message opens with one tap, already written, and the owner presses send. Instagram works the same way with the text copied first. Approved emails go out by themselves at the planned time when an email service is connected. Posts are copied and published by hand. Messages to the sample business's invented leads never leave the app.

## <span class="n">4.</span> System Architecture {#system-architecture}

<p class="lede">One Next.js app, one Postgres database that keeps every shop's rows apart, a small Python scoring service, and a single gate that every AI request passes through.</p>

![System architecture](images/architecture.png)

**Web app.** One Next.js application holds the screens, the API routes and the business rules. The rules live in a single service layer. The screens and the Copilot call the same functions, so both follow the same limits.

**Data layer.** Services talk to a small data interface with two versions. One uses Supabase. The other keeps the sample business in memory, so anyone can run the project without creating an account.

**Database.** Postgres on Supabase with 35 tables. Row level security is on for every table, so a signed-in user can only reach rows of their own business, even if application code has a mistake. Two server jobs have no signed-in user and use a secret key instead: the public form and scheduled sending. Both work on one business at a time. The customer's quote page uses neither: it can only call two database functions that find one quote by its random 22-character link, show its public fields and record a yes or no.

**Private by default.** Chats hold personal data, and India's Digital Personal Data Protection Act asks a business to keep only what it needs. Phone numbers, email addresses and UPI IDs are taken out of each message before it is saved. The owner can choose to keep the original text too. Either way, only the cleaned copy may ever go to an AI service.

**Work on time.** Once a minute, a job in the database (`pg_cron`) looks for approved messages and posts whose time has come, and for imported chats that nobody has read. If there are any, it calls the app with a secret. So email goes out with no page open.

**Scoring service.** A small FastAPI service loads the trained model and returns a score and the reasons for it. Scores are saved in the database, so every screen keeps working if this service is asleep.

**AI layer.** Every AI request goes through one function. It sends the request, checks the reply, asks for a correction if needed, moves to the next model if one fails, and records the outcome. All of that shares one time limit of 40 seconds, so a slow model can't outlast the hosting limit of 60.

**Campaign runs.** Each agent step is its own request, and its result is saved. A long campaign doesn't depend on one long connection, and a failed step can be retried alone.

**Where it runs.** The web app is on Vercel in Mumbai, next to the Supabase database in the same region, because one page makes many small database calls. The scoring service runs on Render. Visitors who choose "Open the demo" are signed in as guests and get their own copy of the sample shop, which is deleted after two days. Without the Supabase settings, the live site refuses to start rather than show sample data by mistake.

## <span class="n">5.</span> Technologies and Tools Used {#technologies-and-tools-used}

<p class="lede">Widely used tools with free plans, chosen so the whole system costs nothing to run.</p>

| Area | Technology | Why we chose it |
|---|---|---|
| Web app | Next.js 16, React 19, TypeScript | Screens and API in one project |
| Design | Tailwind CSS 4, shadcn/ui, Lucide icons | Accessible building blocks, restyled like a print shop: four inks, poster type and halftone dots |
| Score drawing | Our own SVG | Two overlapping discs, Fit and Engagement. Each grows with its score, and the overlap shows Priority |
| Charts | Recharts and plain HTML | Interactive where it helps, light elsewhere |
| Calendar and board | dnd-kit | Drag and drop for mouse, touch and keyboard |
| Validation | Zod | One definition checks both user input and AI replies |
| Database and sign-in | Supabase (Postgres, Auth) | Row level security and a free plan |
| Machine learning | Python, scikit-learn, XGBoost, SHAP | Strong on table data, with reasons per lead |
| Scoring service | FastAPI, Uvicorn | Small, typed and fast to start |
| Language models | Gemini 3.5 Flash-Lite, gpt-oss-120b and gpt-oss-20b on Groq | Free tiers, with two fallbacks |
| Tests | Vitest, PGlite, pytest | Database rules tested on real Postgres without Docker |

Every service has a free plan that is enough for this project.

We also studied five open-source projects for ideas: Atomic CRM, its CopilotKit fork, Twenty, Postiz and Mautic. No code was copied from them. The README lists what each one inspired.

## <span class="n">6.</span> Implementation Methodology {#implementation-methodology}

<p class="lede">We built the whole loop first, then deepened it, and every AI answer passes through the same six steps before anyone sees it.</p>

We built the core loop first, then added depth. Each phase ended with a working product, passing tests and an updated progress log.

| Phase | Result |
|---|---|
| 0. Plan | Scope, database design, scoring approach and research on similar products |
| 1. Foundation | App, sign-in, business profile, database with access rules, demo mode |
| 2. Leads and scoring | Model training, scoring service, lead list, board, import and record page |
| 3. Follow-ups | AI message plans, approval, scheduling, and sending through WhatsApp, the owner's email app or an email service |
| 4. Campaigns | Campaign agents, content assistant, calendar and campaign results |
| 5. Insight | Dashboard, weekly AI summary and Growth Copilot |
| 6. Delivery | Keyless demo, polish, README and this document |
| 7. Improvements | After a full review: enquiry forms, real sending, a model that learns from the shop's own results, stricter AI checks, three languages, poster briefs, message tests and CSV files |
| 8. Growth | WhatsApp chat import and the chat reader, answer once, quotes and orders, Today, after the sale, the festival radar, money leaks and the WhatsApp webhook |
| 9. Live | Deployed on free plans, the browser test run against the live site, and four bugs fixed that only a real database showed (see Challenges) |

**How we handled AI output.** A request that asks for text follows the same path each time:

1. Code gathers the facts from the database. The AI never queries data on its own outside its tools.
2. The prompt carries those facts, the brand profile and a schema for the reply.
3. The reply is parsed and checked against the schema.
4. Code checks the meaning: prices must exist in the product list, numbers must appear in the cited fact, and links, unfilled blanks, and any discount, delivery time or payment term the owner has not saved as an answer are refused.
5. If anything fails, the reply goes back with the reason. After three attempts the next model takes over.
6. The result is saved as a draft for a person to approve.

**How we tested.** There are 852 automated tests: 828 for the web app and 24 for the scoring service. They cover the data access rules, the scoring points, reply parsing, every writing check in all three languages, the campaign steps, scheduled sending, the Copilot's limits, the business metrics (each checked against SQL written by hand on the sample data) and the scoring API. We also ran real AI requests against the live models and went through the screens of a production build in demo mode, on desktop and at phone width. A scripted browser check completes every feature from start to finish, a second one (`npm run smoke`) plays the main steps of the tour against the demo or a live address (all 9 pass on the demo, and 8 on the live site at catalyst-theta-two.vercel.app, where the recorded WhatsApp sample is not offered), and an accessibility scan (axe, WCAG 2.1 AA rules) reports no problems on the 14 pages it covers.

## <span class="n">7.</span> AI/ML Model Details {#aiml-model-details}

<p class="lede">A trained model ranks leads and explains every score. Language models do the writing, and code checks everything they write.</p>

### Lead scoring: three numbers

| Score | Source |
|---|---|
| **Fit** (0 to 100) | Trained XGBoost model. Uses only facts known when a lead arrives |
| **Engagement** (0 to 100) | Points for actions: open 5, return visit 5, link click 10, reply 25, quote request 30. Each loses half its value every 14 days. An opt-out sets it to 0 |
| **Priority** | 60% Fit plus 40% Engagement. Hot from 60, warm from 35, otherwise cold |

Two scores are more useful than one. A lead can be a perfect match and silent, or very active and unlikely to buy. Each needs a different next step.

### The Fit model

We compared logistic regression with XGBoost. Settings were chosen by cross-validation on the training split, and the test split was used once.

| Held-out test, 1,848 leads | Logistic regression | XGBoost (used) |
|---|---|---|
| ROC-AUC | 0.7958 | **0.8254** |
| Average precision | 0.6947 | **0.7422** |
| Brier score (lower is better) | 0.1752 | **0.1593** |
| Cross-validated ROC-AUC | 0.8017 ± 0.0095 | 0.8261 ± 0.0093 |

**Leads with no website data.** Someone who writes on WhatsApp has never been measured on a website, and "unknown" is not the same as "spent no time there". Those leads get a second XGBoost model, trained on the same split, that sees only the lead source and the email opt-out. It is weaker, and we say so: a held-out ROC-AUC of 0.642 (cross-validated 0.664 ± 0.013). The lead page states which facts a score is based on, and code stops the AI from mentioning website behaviour that nobody measured.

For the full model, at the threshold of 0.35, chosen on training data only, precision is 0.720, recall is 0.718 and F1 is 0.719. Of the fifth of test leads that scored highest, 80.2% converted, which is 2.08 times the average rate.

<div class="pair">

![ROC curve](../ml/reports/roc.png)

![Calibration](../ml/reports/calibration.png)

</div>

**Reasons for every score.** The service returns a SHAP value for each fact, which says how far it moved this lead's score up or down. The lead page shows them as bars.

<div class="pair">

![Average effect of each fact](../ml/reports/shap_summary.png)

![Confusion matrix](../ml/reports/confusion.png)

</div>

**Fit then learns from the shop's own results.** A public dataset is a starting point, not the truth about one shop. Once a business has 30 won or lost leads, its owner can train a second model with one click. It is an L2-regularised logistic regression written in TypeScript, and it uses only facts known on the first day: source, product, order size, who is buying and whether they asked for a quote. With *n* closed leads its weight in Fit is *n* / (*n* + 50), so 50 closed leads make it count for half. The lead page shows both opinions, both weights and the reasons of each. Because each reason is a coefficient measured from the average lead, the bars add up exactly to the score.

The app tests this model with 5-fold cross-validation and shows the result in plain words. On the sample shop's 57 closed leads (on 15 Dec 2026) it reaches an AUC of 0.46 ± 0.13, no better than a coin toss, and the screen says so (`ml/reports/own-model-demo.json`). Two things matter here. First, 57 leads is very little data. Second, the sample customers are invented: our generator makes clubs, businesses and event organisers close more often than individuals, so this number describes our generator and not a real print shop. If a shop's own model can't beat 0.50, its weight is zero.

**We refused an easier, better-looking number.** The dataset has columns that sales staff filled in after talking to the lead, such as tags and lead quality. Adding them lifts cross-validated ROC-AUC from 0.827 to 0.958, but that information doesn't exist when a lead arrives. A model using it would look excellent and fail in real use, so we left those columns out.

**Built-in common sense.** The model is limited so that more time on the site never lowers a score, and opting out of email never raises one.

### Generative AI

| Task | What the AI does | What code enforces |
|---|---|---|
| Score explanation | Turns the reasons into plain English with one next step | No guessed gender, no website behaviour we never measured, no number that isn't in the lead's facts |
| Follow-ups | Writes 1 to 4 messages | Channels, length, list prices only, no discounts, promised times, stalling or talk of tracking. What the AI can't answer is listed for the owner |
| Two versions of a message | Writes both | The same checks as follow-ups, both must use the lead's name, and they can't be the same |
| Pasted chats | Fills in the lead form | Every name, quantity and date must be in the chat. Contacts are hidden from the AI |
| Chat reader | Lists up to 12 facts from the new messages | The quote must be in that message, written by the right side. Amounts, quantities and product must be in the quote or on the price list. AI only copies words like "by Friday", and code works out the date. A fact that still fails after one correction is dropped and logged |
| Saved answers | Repeats what the owner has told customers | Code removes from the text only what a saved answer fully covers, then judges the rest by the usual rules. "3 to 4 days in the city" allows "3–4 din city mein", and refuses "2 days" or the same time without the city. The rule reads English, Hinglish and Hindi. In Hindi script it only compares common words such as city and outside, not place names |
| Campaign agents | Plan, research, write, review, brief the posters | Findings cite a numbered fact, use only its numbers and can't just repeat how the group was chosen |
| Content and captions | Posts, emails, blog posts, ads, rewrites | Platform limits, prices, no invented evidence, the right language |
| Poster briefs | Headline, scene, layout, image prompt | Text on the poster passes the writing checks, only the brand's own colours, and no well-known characters, people or brands from our list |
| Weekly summary | Picks three points | Each cites a different fact, names one source, campaign or lead, and compares two matching numbers |
| Copilot | Chooses tools and answers | Numbers must come from results. It can't claim to have sent anything |

Numbers are compared with what they count, so "7 days" in a fact doesn't prove "7 orders" in an answer. Every refusal is saved with its reason, and the **AI checks** screen shows them to the owner: what was caught, and the last 50 AI answers with model, tries and time.

Quick tasks go to Gemini 3.5 Flash-Lite first, then gpt-oss-120b and gpt-oss-20b on Groq. Across the 273 live answers recorded for the keyless demo (15 Dec 2026), the middle response time was 1.5 seconds and nine in ten took 4.3 seconds or less. That includes corrections by the model that answered, but not time lost on a model that failed first.

**How well the chat reader reads.** We labelled 40 invented chats by hand before the AI read any of them: the 3 sample files, 22 demo chats and 15 written with a trap (`web/tests/fixtures/extraction-gold.json`). On 15 Dec 2026 (`npm run eval-extraction`, saved in `ml/reports/extraction.json`), 98 of the facts it kept were right and 3 were wrong, a precision of 0.97. It found 98 of the 127 labelled facts, a recall of 0.77, and our checks refused 26 suggestions along the way. When it found the right fact, the amount, quantity or date was right 101 times out of 104. It misses most often what the owner told the customer (recall 0.68) and what the customer needs (0.71). The chats are invented and many follow the demo's own scripts, so real chats are likely harder.

The Copilot has eight tools: search leads, read a lead, read results, find money leaks, read one measured rate, draft follow-ups, prepare drafts for approval and prepare a campaign. The two measuring tools give no rate from fewer than 10 cases, so the model has nothing to quote, and any number in an answer that is not in a tool result is sent back. None of them can send, schedule or launch. The tools leave out surnames, phone numbers and email addresses before anything goes to a language model.

## <span class="n">8.</span> Dataset Information {#dataset-information}

<p class="lede">The scoring model learned from 9,240 real leads in a public dataset. The app is filled with an invented print shop, labelled as demo data everywhere.</p>

### Training data

| | |
|---|---|
| Name | Lead Scoring Dataset, X Education |
| Source | Kaggle: amritachatterjee09/lead-scoring-dataset |
| Size | 9,240 leads, 37 columns |
| Converted | 38.5% |
| Split | 7,392 for training, 1,848 for testing, keeping the same conversion rate |
| Facts used | Lead source, visits, time on site, pages per visit, opted out of email |

The licence is listed as unknown on Kaggle. We link to the dataset and don't include it in our repository.

**Cleaning.** Source names were joined into six groups. Very large values were capped at fixed limits. Missing values are handled by the model during training. In use, a lead missing any website number goes to the source-only model. Columns filled in by staff, and ones that describe behaviour after a lead arrived, were left out.

**Limits.** The data comes from an online education company, not a poster shop. Fit is a good way to rank leads, not a promise of how likely one is to buy. Only 58 of the rows came from social media, so the effect of Instagram is weakly supported. That is why the app can also learn from a business's own closed leads.

### Demo data

The sample business is generated by our own code: 168 leads from 30 days of activity, plus people who asked around last year's festivals now three to six weeks away (14 on 15 Dec 2026, half of whom bought), 3 campaigns and 23 social posts. Names are invented, emails use example.com and phone numbers are not real. The Fit scores shown for these leads are real output of the trained model.

81 of the demo leads have an invented WhatsApp chat in English, Hinglish or Hindi. Each chat follows the lead's own timeline and quotes the lead's own order value. Three sample export files, for Android, iPhone and Hinglish, are in `web/public/samples`.

Every demo lead who was sent a quote has one (47), and each of the 23 won leads has an order. A quote's total equals the lead's value, so the money on the dashboard is the same whichever way it is counted. When a chat shows the customer saying yes and paying, the order's payment comes from that message.

## <span class="n">9.</span> API Integrations {#api-integrations}

<p class="lede">Free AI services with fallbacks, Supabase for data and sign-in, and our own routes for every screen. Each outside service can fail without taking the app down.</p>

### Outside services

| Service | Used for | If it fails |
|---|---|---|
| Gemini API | Writing, agents, Copilot tool calls | Groq takes over, even in the middle of a chat |
| Groq API | Second and third model | The sample business plays a recorded answer, labelled as one. Otherwise a clear message and a retry button |
| Resend, optional | Sends approved emails at their time | The message is marked as failed with the reason, and can be sent another way |
| WhatsApp and Instagram links | Open a chat with the customer. WhatsApp also fills in the text | The text can be copied |
| Web push, optional and not yet set up | The 8:30 reminder on the owner's phone or computer | Today works the same, without the reminder |
| Razorpay, optional and not yet connected | A card or UPI payment link for the advance, and a signed message when it is paid | The quote page shows only the UPI button and QR code, and the owner records payments by hand |
| Supabase | Database, sign-in, access rules, the once-a-minute job | The demo runs without it. A live site with missing settings refuses to start |
| Our scoring service | Fit score and SHAP values | Leads are saved and can be scored later |

### Our main API routes

| Route | Purpose |
|---|---|
| `POST /api/chat-imports` | Preview or import WhatsApp export files, up to 10 MB |
| `GET /api/chat-imports`, `DELETE /{id}` | List imports, or take one out again |
| `GET, POST /api/leads/{id}/conversation` | Read a lead's chats, or add pasted messages |
| `POST /api/leads/{id}/read` | Have AI list the facts in a lead's new messages |
| `PATCH /api/extractions/{id}` | Accept, edit or reject one of them |
| `POST /api/business-facts`, `PATCH /{id}` | Save, change or stop using an answer to customers |
| `PATCH /api/actions/{id}`, `POST /{id}/send` | Mark a Today card done or snoozed, or open its message and log it on the timeline |
| `POST, DELETE /api/push-subscriptions` | Turn the morning reminder on or off for this browser |
| `POST /api/radar/{festival}` | Make the group of last year's buyers for a radar card, and a goal for the campaign builder |
| `POST /api/leads/{id}/referral` | Make or fetch the customer's referral link |
| `POST /api/leads/{id}/occasions`, `DELETE /api/occasions/{id}` | Add or remove a date to remember |
| `POST /api/orders/{id}/review`, `PATCH /api/reviews/{id}` | Note that a review was asked for, or that the customer left it |
| `POST /api/leads/{id}/quotes` | Save a quote as a draft. Code works out the sums |
| `POST /api/quotes/{id}/send`, `PATCH, DELETE /{id}` | Send a quote, mark it accepted or declined, or delete a draft |
| `POST /api/public/quotes/{token}` | The customer accepts or declines. No sign-in, so it has its own limits |
| `POST /api/orders/{id}/payments`, `PATCH /api/orders/{id}` | Record a payment, or move an order to its next stage |
| `POST /api/webhooks/razorpay` | Takes Razorpay's signed message that an advance was paid. Off unless a webhook secret is set |
| `POST /api/leads`, `/api/leads/import` | Add or import leads |
| `POST /api/public/leads` | Take an enquiry from the public form. No sign-in, so it has its own limits and a trap for bots |
| `POST /api/leads/from-chat` | Read a pasted chat into a lead form. Saves nothing |
| `PATCH, DELETE /api/leads/{id}` | Edit or delete a lead |
| `POST /api/leads/score` | Score leads that have no score |
| `POST /api/fit-model` | Learn from the business's own won and lost leads |
| `POST /api/leads/{id}/explain` | Explain a score and suggest a next step |
| `POST /api/followups/generate` | Draft a message plan |
| `POST /api/message-tests`, `/write` | Start a test of two versions, or have AI write them |
| `PATCH /api/sequences/{id}` | Approve or stop a plan |
| `POST /api/campaign-runs`, `/{id}/next` | Start a campaign and run the next agent |
| `POST /api/campaigns/{id}/metrics` | Log a day of spend, impressions and clicks |
| `POST /api/content/generate` | Write a post, email, blog post or ad |
| `PATCH /api/posts/{id}` | Edit, move or approve a post |
| `POST /api/posts/briefs` | Write poster briefs |
| `GET /api/export/leads`, `/followups`, `/campaigns` | CSV files |
| `POST /api/insights/generate` | Write the weekly summary |
| `GET /api/analytics` | All dashboard numbers |
| `POST /api/copilot` | Chat, streamed step by step |
| `POST /api/cron/run-due` | Handle messages and posts whose time has come. The database calls it with a secret |
| `GET, POST /api/webhooks/whatsapp` | Meta's WhatsApp Cloud API webhook, off until configured. Checks the signature, saves customers' messages and the owner's replies from the Business app once each, never sends |
| `POST /api/demo/whatsapp-sample` | Keyless demo only: plays the recorded webhook through the same steps |
| `GET, POST /api/webhooks/instagram` | A stub, off by default. It checks Meta's signature and reads messages, but saves nothing yet |

The scoring service has three routes: `GET /health`, `GET /model-info` and `POST /score`, which takes up to 1,000 leads at once.

The scoring service only answers callers that send a shared secret key. AI routes allow 30 calls a minute per business, and one network can open 10 guest demos an hour. Guests and their data are deleted after 48 hours.

Keys stay on the server in environment files and are never sent to the browser. The repository contains only an example file with empty values.

## <span class="n">10.</span> Screenshots of the Application {#screenshots-of-the-application}

<p class="lede">The seven required features and the Copilot, one screen each, in the order of the loop.</p>

All screens show the IMPOSTER sample business in the keyless demo, taken on 15 Dec 2026. Its AI text was written by live models when it was recorded, is played back without a key and is marked "Recorded output". The sample posts and messages are demo data.

![1. Analytics dashboard. The next lead to call, the whole loop in numbers, this week against last, and an AI summary whose numbers are checked by code.](images/screenshots/1-dashboard.png)

![2. Lead management. Every lead sorted by priority, with Fit and Engagement side by side.](images/screenshots/2-leads.png)

![3. AI lead scoring. The three scores, an AI explanation that ends in one next step, and the facts it was written from.](images/screenshots/3-lead-score.png)

![4. Follow-up assistant. A plan across WhatsApp and email, waiting for approval. Leads gone quiet are on the right.](images/screenshots/4-follow-ups.png)

![5. Campaign generator. The agents at work, with the model, time and corrections shown for each.](images/screenshots/5-campaign-agents.png)

![6. Content assistant. Social posts written in the brand voice, with the form for writing more.](images/screenshots/6-content.png)

![7. Social media planner. Drag posts between days. Dashed posts are drafts.](images/screenshots/7-calendar.png)

![8. Growth Copilot. Asked where the shop is losing money, it reads the leak report and answers from its numbers.](images/screenshots/8-copilot.png)

The same screens on a phone:

![Dashboard, leads, calendar and campaigns at phone width.](images/phones.png)

## <span class="n">11.</span> Challenges Faced {#challenges-faced}

<p class="lede">Our hardest problems were about honesty: data that gives away the answer, AI that invents, checks that were too loose, and bugs that only a live site shows.</p>

::: cards

**A tempting data leak.** The dataset has columns that staff filled in while working on a lead. Using them would have raised our ROC-AUC from 0.827 to 0.958. They hint at the answer and don't exist when a lead arrives, so we measured their effect, reported it and left them out.

**A score for "unknown".** Late in the project we sent the same WhatsApp lead to the model twice. With its blank website fields stored as zero it scored 24. With them marked unknown it scored 70. Neither was true, and the reasons talked about a website the lead had never visited. We made unknown a real value in the database, trained a separate model for those leads and show which facts each score used.

**AI that invents.** In our test runs, drafts cited evidence that didn't exist, reused our sample lines word for word and mentioned what people did online. Better prompts helped but were not enough. Code now checks every text and returns it with the exact reason.

**Our own checks were too loose.** They first compared bare numbers, so any 7 proved any other 7. When we made them compare what is counted and ran our saved answers again, they refused 32 of 132, mostly weekly summaries. Some had quoted counts from a different hour of the day, and others told a lead "we'll get back to you". We replaced them instead of loosening the rule.

**Free limits.** Gemini was often overloaded and Groq allows 8,000 tokens a minute, about one campaign. We added short waits, two fallback models, a time budget and single-step retries.

**One test caught the checker itself.** When the Copilot used a wrong number, our correction message repeated that number, so the second attempt counted it as known. An automated test exposed this before release.

**Keeping people in control.** The Copilot is given no tool that schedules or launches. It shows a card, and the same button as on the normal screen does the work.

**Running without accounts.** Trying the project should not need several sign-ups. Demo mode keeps the sample business in memory, ships real model scores, and plays back recorded answers from real AI runs when no key is set. Those are marked as recorded output. Answers that quote the shop's numbers are recorded on several demo dates, and each saved answer still goes through the same checks when it plays, so one that no longer matches the records is not shown.

**What only the live site showed.** Every test passed on our in-memory demo, yet the first run of the browser test against the live site failed 8 of 9 steps. Four real bugs were behind it, and each now has a test:

- Only the first visitor could open the demo. Each guest gets a copy of the sample shop, and every copy drew the same referral codes, which must be unique across all shops.
- Today said "Nothing waiting on you" on a guest's first visit. Next.js remembers the answer to a read for the rest of a page, so the list it read before saving the day's cards came back again after. Every database read now goes out fresh.
- Each visit to Today saved all 98 cards again, one by one. The database returns stored JSON with its keys in a different order, so unchanged cards looked changed.
- In the background, the app read every guest copy's sample chats with live AI: 193 requests in 35 minutes, enough to use up Groq's free 100 a day. Sample shops now use recorded answers in the background, so visitors never spend the free limits unasked.

**Scores that looked too low.** Our first limit for a hot lead was 70, which almost no lead could reach, because engagement rarely passes 65. We looked at the spread and moved it to 60.

:::

## <span class="n">12.</span> Future Enhancements {#future-enhancements}

<p class="lede">Next is moving from built and tested to connected and automatic.</p>

1. **A real WhatsApp number.** The webhook that brings in a shop's WhatsApp messages is built and tested with signed samples. It needs a Meta app and a number on Meta's Cloud API, and `docs/WHATSAPP.md` lists the steps.
2. **Sending without a click.** Send from WhatsApp Business and post to the social platforms directly, once the business is approved for their APIs.
3. **Messages as a direct source.** Instagram chats arrive by themselves instead of being pasted. The address that would receive them is built as a stub, and `docs/INSTAGRAM.md` lists the steps left.
4. **Watching the model.** Warn the owner when Fit stops matching which leads really buy.
5. **Learned engagement points.** Replace our chosen points and the 60/40 balance with values learned from real outcomes.
6. **More Indian languages.** Tamil, Marathi, Bengali and others. Each needs its own checks for numbers and promises.
7. **Team accounts.** Several people per business, with roles and assigned leads.
8. **Poster images.** Turn each poster brief into finished artwork inside the app.
