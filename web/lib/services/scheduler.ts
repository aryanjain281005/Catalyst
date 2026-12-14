import type { Db } from "@/lib/data/provider";
import type { Business } from "@/lib/data/types";
import { mailer } from "@/lib/email";
import { runDue } from "./followups";
import { postDue } from "./posts";

/** Hosting stops a request at 60 seconds. What is left waits for the next minute. */
const BUDGET_MS = 45_000;

/** Runs everything that is due, one business at a time. Trouble in one never holds up the others. */
export async function runAllDue(shops: { db: Db; business: Business }[], now = new Date(), mail = mailer()) {
  const began = Date.now();
  const total = { businesses: 0, sent: 0, ready: 0, failed: 0, cancelled: 0, errors: 0 };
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
    } catch (error) {
      console.error(`Running due work failed for business ${business.id}`, error);
      total.errors++;
    }
  }
  return total;
}
