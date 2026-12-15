# Put Catalyst online

Everything here uses free plans. You need a GitHub, Vercel, Render and Supabase account.

Deploy with Supabase, not in demo mode. If a Supabase setting is missing, the site refuses to start and says which one, so it can never show sample data by accident. Demo mode keeps its data in memory, and Vercel may answer two clicks from two different machines, so changes would seem to vanish.

## 1. Scoring service on Render

1. Choose New, then Blueprint, and pick this repository. Render reads [render.yaml](../render.yaml).
2. Copy the address it gives you.
3. Open Environment and copy `ML_SERVICE_KEY`. Render made it up for you. Only callers that send this key get scores.

The free plan sleeps when nobody uses it. The first score after a break can take about a minute. All other screens keep working.

## 2. Database and guest access in Supabase

This lets visitors open the sample business without an account. Each one gets a private copy.

1. In the SQL editor, run each file in [supabase/migrations](../supabase/migrations) that your project doesn't have yet, in order.
2. In Authentication, open Sign In / Providers and allow anonymous sign-ins.
3. In Authentication, open Rate Limits and check the limit for anonymous users. The app signs guests in from its own server, so many visitors can share one address.
4. In Authentication, open URL Configuration, set the Site URL to your Vercel address, and add `https://your-site.vercel.app/**` to the Redirect URLs, so the link in the sign-up email comes back to your site.

## 3. Web app on Vercel

1. Import the repository and set the root directory to `web`.
2. Add these environment variables:

| Name | Value |
|---|---|
| `SUPABASE_URL` | Your project address |
| `SUPABASE_PUBLISHABLE_KEY` | The publishable key. Never the secret one |
| `SUPABASE_SECRET_KEY` | The secret key. Only the server uses it, for scheduled sending and public enquiry forms |
| `SITE_URL` | Your Vercel address, such as `https://your-site.vercel.app`. Form links, QR codes and sign-up emails use it |
| `CRON_SECRET` | Long random text. Make it with `openssl rand -hex 32` |
| `GEMINI_API_KEY`, `GROQ_API_KEY` | Your free keys |
| `ML_SERVICE_URL` | The Render address, with no slash at the end |
| `ML_SERVICE_KEY` | The key you copied from Render |
| `GUEST_DEMO` | `true` |
| `RESEND_API_KEY`, `EMAIL_FROM` | Optional. Sends approved emails for real. Never used for the sample business |

3. Deploy, open the address, and choose "Open the demo".

You can do the same from a terminal instead of the Vercel website. This is how the live site was set up:

```bash
npm i -g vercel
vercel login
cd web
vercel link --yes --project catalyst
```

Put the settings above in `web/.env.production.local`, one `NAME=value` per line. Git ignores the file. Then send them to Vercel and deploy:

```bash
sh scripts/vercel-env.sh
vercel deploy --prod --yes
```

The script refuses if any value is empty, and prints only the names it set. `web/vercel.json` runs the app in Mumbai (`bom1`), beside a Supabase project in `ap-south-1`. Pick the region nearest your database, because a page makes many small database calls. `web/.vercelignore` keeps build folders and `.env` files out of the upload.
4. Test the whole tour on the live site. Run this in `web`, with your address:

```bash
SMOKE_URL=https://your-site.vercel.app npm run smoke
```

## 4. Send on time with no page open

Once a minute, the database looks for approved messages and posts whose time has come. If there are any, it calls the web app. It needs to know the app's address and the secret you set in step 3. In the Supabase SQL editor, run this with your own values:

```sql
select vault.create_secret('https://your-site.vercel.app', 'app_url');
select vault.create_secret('the same text as CRON_SECRET', 'cron_secret');
```

Approved emails then go out by themselves if Resend is set up. WhatsApp messages and posts turn into "due now" on the dashboard, because only you can send those. To see what happened, run `select status_code, content, created from net._http_response order by created desc limit 5;`.

## Good to know

- Visitors share your free AI limits. If they run out, the sample business plays back recorded answers, labelled "Recorded output". Requests without a recording show a clear message.
- One network can open 10 guest demos an hour, and one business can make 30 AI calls a minute. Both limits are in `web/lib/limits.ts`.
- Supabase pauses a free project that nobody uses for about a week. Open its dashboard the day before judging.
- Guest accounts and their data are deleted after 48 hours by a job in the database.
- Groq's free plan allows 100 requests a day for the model the app uses, and Gemini's free model sometimes answers "high demand". A full live smoke test with live AI uses a good share of that. Run it once, not on a loop.
- Sample businesses read their chats in the background from recordings only, so guest copies never spend the free AI limits unasked.
