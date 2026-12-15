import type { Db } from "@/lib/data/provider";
import type { Business } from "@/lib/data/types";
import { mailer } from "@/lib/email";
import { finishBy } from "@/lib/llm/clock";
import { readDue } from "./extraction";
import { runDue } from "./followups";
import { sendMorningPush } from "@/lib/push";
import { refreshActions } from "./actions";
import { postDue } from "./posts";

/** Hosting stops a request at 60 seconds. What is left waits for the next minute. */
const BUDGET_MS = 45_000;
/** Reading chats comes last, and only with enough time left for one good try. */
const READ_BY_MS = 52_000;
const READ_NEEDS_MS = 20_000;

/** Runs everything that is due, one business at a time. Trouble in one never holds up the others. */
export async function runAllDue(shops: { db: Db; business: Business }[], now = new Date(), mail = mailer()) {
  const began = Date.now();
  const total = { businesses: 0, sent: 0, ready: 0, failed: 0, cancelled: 0, read: 0, refreshed: 0, pushed: 0, errors: 0 };
  const trouble = new Set<Db>();
  for (const { db, business } of shops) {
    if (Date.now() - began > BUDGET_MS) break;
    total.businesses++;
    try {
      const messages = await runDue(db, business, now, mail);
      const posts = await postDue(db, now);
      total.sent += messages.sent;
      total.ready += messages.ready + posts.ready;
      total.failed += messages.failed;
      total.cancelled += messages.cancelled;
      // Today's cards follow the rows every 15 minutes, and the morning reminder goes once a day.
      if (now.getUTCMinutes() % 15 === 0) {
        await refreshActions(db, now);
        total.refreshed++;
      }
      total.pushed += await sendMorningPush(db, business, now);
    } catch (error) {
      console.error(`Running due work failed for business ${business.id}`, error);
      trouble.add(db);
      total.errors++;
    }
  }
  for (const { db, business } of shops) {
    if (READ_BY_MS - (Date.now() - began) < READ_NEEDS_MS) break;
    if (trouble.has(db)) continue;
    try {
      total.read += await finishBy(began + READ_BY_MS, () => readDue(db, business, now));
    } catch (error) {
      console.error(`Reading chats failed for business ${business.id}`, error);
      total.errors++;
    }
  }
  return total;
}
