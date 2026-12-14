# Put GrowthLoop online

Everything here uses free plans. You need a GitHub, Vercel, Render and Supabase account.

Deploy with Supabase, not in demo mode. Demo mode keeps its data in memory, and Vercel may answer two clicks from two different machines, so changes would seem to vanish.

## 1. Scoring service on Render

1. Choose New, then Blueprint, and pick this repository. Render reads [render.yaml](../render.yaml).
2. Copy the address it gives you.

The free plan sleeps when nobody uses it. The first score after a break can take about a minute. All other screens keep working.

## 2. Guest access in Supabase

This lets visitors open the sample business without an account. Each one gets a private copy.

1. In Authentication, open Sign In / Providers and allow anonymous sign-ins.
2. In Authentication, open URL Configuration and set the Site URL to your Vercel address.

## 3. Web app on Vercel

1. Import the repository and set the root directory to `web`.
2. Add these environment variables:

| Name | Value |
|---|---|
| `SUPABASE_URL` | Your project address |
| `SUPABASE_PUBLISHABLE_KEY` | The publishable key. Never the secret one |
| `GEMINI_API_KEY`, `GROQ_API_KEY` | Your free keys |
| `ML_SERVICE_URL` | The Render address, with no slash at the end |
| `GUEST_DEMO` | `true` |

3. Deploy, open the address, and choose "Open the demo".

## Good to know

- Visitors share your free AI limits. If they run out, AI buttons show a clear message and the rest of the app keeps working.
- Supabase pauses a free project that nobody uses for about a week. Open its dashboard the day before judging.
- Guest accounts stay in the database. Delete old ones under Authentication, Users.
