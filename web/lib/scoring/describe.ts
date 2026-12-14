import type { FitFeature, Lead, LeadSource } from "@/lib/data/types";
import { label } from "@/lib/format";
import type { OwnContribution } from "./own-model";

const SOURCE: Record<Lead["source"], string> = {
  instagram: "Found you on Instagram",
  website: "Came straight to your website",
  whatsapp: "Started on WhatsApp",
  referral: "Was referred by someone",
  google: "Found you on Google",
  import: "Came from an imported list",
};

/** A model input in words, such as "Spent 12 minutes on your site". */
export function describeFact(feature: FitFeature, lead: Lead): string {
  switch (feature) {
    case "source": return SOURCE[lead.source];
    case "visits": return lead.visits === null ? "No record of site visits" : lead.visits === 0 ? "Hasn't visited your site" : lead.visits === 1 ? "Visited your site once" : `Visited your site ${lead.visits} times`;
    case "time_on_site": {
      if (lead.time_on_site === null) return "No record of time on your site";
      if (lead.time_on_site === 0) return "Spent no time on your site";
      const minutes = Math.round(lead.time_on_site / 60);
      return minutes < 1 ? "Spent under a minute on your site" : `Spent ${minutes} ${minutes === 1 ? "minute" : "minutes"} on your site`;
    }
    case "pages_per_visit": return lead.pages_per_visit === null ? "No record of pages viewed" : lead.pages_per_visit === 0 ? "Viewed no pages" : `Viewed ${lead.pages_per_visit} pages per visit`;
    case "do_not_email": return lead.do_not_email ? "Opted out of email" : "Accepts email";
  }
}

/** What the shop's own model looked at, in words. */
export function describeOwn({ feature, level }: Pick<OwnContribution, "feature" | "level">): string {
  switch (feature) {
    case "source": return SOURCE[level as LeadSource];
    case "interest": return level === "none" ? "Hasn't said what they want" : level === "other" ? "Wants something off your list" : `Wants: ${level}`;
    case "value": return { none: "No order value noted", low: "One of your smaller orders", middle: "A typical order size for you", high: "One of your bigger orders" }[level]!;
    case "buyer": return level === "none" ? "Buyer not noted" : level === "individual" ? "Buying for themselves" : `Buying for ${level === "event_organiser" ? "an event" : `a ${label(level).toLowerCase()}`}`;
    case "asked_price": return level === "yes" ? "Asked for a quote on the first day" : "Didn't ask for a quote on the first day";
  }
}

const SITE = String.raw`(?:web ?site|site|pages?)\b`;
const VISIT = String.raw`\b(?:visit\w*|brows\w+|view\w*|spen[dt]\w*|time|minutes?|seconds?|activity|behaviou?r)\b`;
const SITE_BEHAVIOUR = new RegExp(String.raw`${VISIT}[^.!?]{0,40}\b${SITE}|\b${SITE}[^.!?]{0,30}${VISIT}`, "i");
/** True when a text talks about what a lead did on the website. Never allowed when we have no website data. */
export const mentionsSiteBehaviour = (text: string) => SITE_BEHAVIOUR.test(text);
