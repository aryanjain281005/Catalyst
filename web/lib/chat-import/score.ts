import type { Fact, FactType } from "@/lib/data/types";

export type GoldFact = { type: FactType; /** Every message that can prove it, counted from 0. */ at: number[]; /** Two careful readers could disagree, so it counts neither way. */ optional?: boolean; expect?: Record<string, unknown> };
export type GoldChat = { id: string; messages: ["in" | "out", string, string][]; facts: GoldFact[] };
type Found = { fact: Fact; at: number };
export type Tally = { right: number; wrong: number; missed: number };

/** Compares what the AI found in one chat with the labels. A fact is right when its kind and its message are. Its details are counted apart. */
export function scoreChat(gold: GoldFact[], found: Found[]) {
  const open = [...gold];
  const tally = new Map<FactType, Tally>();
  const of = (type: FactType) => tally.get(type) ?? tally.set(type, { right: 0, wrong: 0, missed: 0 }).get(type)!;
  const details = { right: 0, total: 0 };
  const mistakes: string[] = [];
  const agrees = (g: GoldFact, f: Found) => Object.entries(g.expect ?? {}).filter(([k, v]) => ((f.fact as Record<string, unknown>)[k] ?? null) === v).length;
  for (const f of found) {
    // Required labels first, then the one whose details fit best.
    const match = open.filter((g) => g.type === f.fact.type && g.at.includes(f.at)).sort((a, b) => Number(a.optional ?? false) - Number(b.optional ?? false) || agrees(b, f) - agrees(a, f))[0];
    if (!match) {
      of(f.fact.type).wrong++;
      mistakes.push(`found ${f.fact.type} in message ${f.at}, which nobody labelled`);
      continue;
    }
    open.splice(open.indexOf(match), 1);
    if (match.optional) continue;
    of(match.type).right++;
    const expected = Object.entries(match.expect ?? {});
    details.total += expected.length;
    details.right += agrees(match, f);
    for (const [k, v] of expected) if (((f.fact as Record<string, unknown>)[k] ?? null) !== v) mistakes.push(`${f.fact.type} in message ${f.at}: ${k} is ${(f.fact as Record<string, unknown>)[k] ?? "empty"}, should be ${v ?? "empty"}`);
  }
  for (const g of open) if (!g.optional) {
    of(g.type).missed++;
    mistakes.push(`missed ${g.type} in message ${g.at.join(" or ")}`);
  }
  return { tally, details, mistakes };
}
