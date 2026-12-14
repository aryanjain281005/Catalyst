# Submission form text

Copy each part into the matching field.

## Project title

Catalyst: AI business growth and marketing automation

## One-line pitch

Catalyst shows a small business which lead to contact first, writes the follow-up, builds the campaign and reports what earned money.

## Project description

Small businesses lose orders because every enquiry looks the same, follow-ups get forgotten and marketing tools don't share data. Catalyst puts the whole cycle in one place. A lead arrives and gets a Fit score from a trained model, an Engagement score from recent actions, and the reasons behind both. Customers arrive through a form behind a QR code, or from a pasted WhatsApp or Instagram chat. Fit then learns from the shop's own wins and losses. AI writes follow-ups in the brand's voice, in English, Hindi or Hinglish. Five AI agents turn a goal into a campaign with posts, an email, an ad and a poster brief for each post, which land on a drag-and-drop calendar. The dashboard shows which sources and campaigns made money.

The Growth Copilot ties it together. Ask it to write follow-ups for your hottest quiet leads, and it finds them, drafts the messages and waits for your approval.

AI never acts alone. Code checks its writing for invented prices, numbers and claims, and nothing is scheduled without a click. Judges can run the full demo without any accounts or keys.

## Approach

We built one connected loop first: lead, score, follow-up, campaign, content, calendar, dashboard. Then we added depth.

For scoring, we compared logistic regression with XGBoost on 9,240 public leads. XGBoost reached a ROC-AUC of 0.825 on 1,848 held-out leads. We left out columns that staff fill in later, even though they would have raised our cross-validated score from 0.827 to 0.958, because they don't exist when a lead arrives. SHAP values explain every score.

For generative AI, every reply must fit a schema and pass checks in code. Failed replies go back with the reason, and other models take over if one is down. The screens and the Copilot share the same business rules, and a person approves everything.

## Technologies used

Next.js, React, TypeScript, Tailwind CSS, shadcn/ui, Recharts, dnd-kit, Zod, Supabase (PostgreSQL and Auth), Python, FastAPI, scikit-learn, XGBoost, SHAP, Gemini API, Groq API, Vitest, pytest

## Links to add

- GitHub repository: https://github.com/aryanjain281005/Catalyst
- Live demo: add after you deploy
- Documentation: upload [Catalyst-Documentation.pdf](Catalyst-Documentation.pdf)
- Screenshots: upload the eight files in [images/screenshots](images/screenshots)
