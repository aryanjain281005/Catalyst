/**
 * Scores every demo lead with the running scoring service and saves the result.
 * Run after retraining the model: start the service, then `npm run record-scores`.
 */
import { writeFileSync } from "node:fs";
import { generateDemoData } from "@/lib/data/generator";
import { FEATURES, factKey } from "@/lib/data/generator/recorded-scores";
import { fetchFitScores } from "@/lib/ml/client";

async function main() {
  const { leads } = generateDemoData({ businessId: "demo", now: new Date() });
  // A lead may or may not have opted out, depending on the day, so record both.
  const variants = leads.flatMap((l) => [false, true].map((do_not_email) => ({ ...l, do_not_email, id: `${l.id}:${do_not_email}` })));
  const results = new Map((await fetchFitScores(variants)).map((r) => [r.id, r]));
  const scores: Record<string, number[]> = {};
  for (const lead of variants) {
    const r = results.get(lead.id)!;
    scores[factKey(lead)] = [r.fit_score, ...FEATURES.map((f) => r.contributions.find((c) => c.feature === f)!.impact)];
  }
  const { model_version } = results.values().next().value!;
  const lines = Object.entries(scores).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`);
  writeFileSync("lib/data/generator/scores.json", `{\n  "model_version": "${model_version}",\n  "scores": {\n${lines.join(",\n")}\n  }\n}\n`);
  console.log(`Recorded ${lines.length} scores from ${model_version}`);
}
void main();
