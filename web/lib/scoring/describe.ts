import type { FitFeature, Lead } from "@/lib/data/types";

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
    case "visits": return lead.visits === 0 ? "Hasn't visited your site" : lead.visits === 1 ? "Visited your site once" : `Visited your site ${lead.visits} times`;
    case "time_on_site": {
      if (lead.time_on_site === 0) return "Spent no time on your site";
      const minutes = Math.round(lead.time_on_site / 60);
      return minutes < 1 ? "Spent under a minute on your site" : `Spent ${minutes} ${minutes === 1 ? "minute" : "minutes"} on your site`;
    }
    case "pages_per_visit": return lead.pages_per_visit === 0 ? "Viewed no pages" : `Viewed ${lead.pages_per_visit} pages per visit`;
    case "do_not_email": return lead.do_not_email ? "Opted out of email" : "Accepts email";
  }
}
