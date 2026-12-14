import { z } from "zod";
import { FIT_BASES, type Lead } from "@/lib/data/types";

const responseSchema = z.object({
  model_version: z.string(),
  scores: z.array(z.object({
    id: z.string(),
    fit_score: z.number().int().min(0).max(100),
    basis: z.enum(FIT_BASES),
    contributions: z.array(z.object({
      feature: z.enum(["visits", "time_on_site", "pages_per_visit", "do_not_email", "source"]),
      impact: z.number(),
    })),
  })),
});
export type FitResult = z.infer<typeof responseSchema>["scores"][number] & { model_version: string };
export type LeadFacts = Pick<Lead, "id" | "source" | "visits" | "time_on_site" | "pages_per_visit" | "do_not_email">;

export class ScoringUnavailable extends Error {
  constructor(cause: unknown) {
    super("The scoring service is not reachable right now. Your leads are saved and can be scored later.", { cause });
  }
}

const BATCH = 1000;

/** Sends leads to the Python scoring service. The timeout leaves room for a free host waking up. */
export async function fetchFitScores(leads: LeadFacts[]): Promise<FitResult[]> {
  const url = process.env.ML_SERVICE_URL || "http://localhost:8000";
  const results: FitResult[] = [];
  for (let i = 0; i < leads.length; i += BATCH) {
    const body = {
      leads: leads.slice(i, i + BATCH).map(({ id, source, visits, time_on_site, pages_per_visit, do_not_email }) =>
        ({ id, source, visits, time_on_site, pages_per_visit, do_not_email })),
    };
    try {
      const response = await fetch(`${url}/score`, {
        method: "POST",
        headers: { "content-type": "application/json", ...(process.env.ML_SERVICE_KEY && { "x-service-key": process.env.ML_SERVICE_KEY }) },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(50_000),
      });
      if (!response.ok) throw new Error(`Scoring service answered ${response.status}`);
      const { model_version, scores } = responseSchema.parse(await response.json());
      results.push(...scores.map((s) => ({ ...s, model_version })));
    } catch (error) {
      throw new ScoringUnavailable(error);
    }
  }
  return results;
}
