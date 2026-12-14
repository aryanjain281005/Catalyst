import { discs } from "@/lib/discs";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_SCORING_RULES, generateDemoData } from "@/lib/data/generator";
import { band, engagement, priority } from "@/lib/scoring";
import { mentionsSiteBehaviour } from "@/lib/scoring/describe";

const now = new Date("2026-12-14T12:00:00Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
const rules = DEFAULT_SCORING_RULES.map((r) => ({ ...r, half_life_days: 14, active: true }));
const score = (...events: [type: Parameters<typeof engagement>[0][number]["type"], days: number][]) =>
  engagement(events.map(([type, d]) => ({ type, occurred_at: daysAgo(d) })), rules, now).score;

describe("engagement score", () => {
  it("is zero with no activity", () => expect(score()).toBe(0));
  it("gives full points for something that just happened", () => expect(score(["reply_received", 0])).toBe(25));
  it("halves points after one half-life", () => {
    expect(score(["quote_requested", 14])).toBe(15);
    expect(score(["quote_requested", 28])).toBe(8);
  });
  it("counts capped events only twice a day", () =>
    expect(score(["message_opened", 0], ["message_opened", 0], ["message_opened", 0], ["message_opened", 0])).toBe(10));
  it("never passes 100", () => expect(score(...Array.from({ length: 9 }, () => ["quote_requested", 0] as [ "quote_requested", number]))).toBe(100));
  it("drops to zero after an opt-out", () => expect(score(["quote_requested", 0], ["opted_out", 0])).toBe(0));
  it("ignores our own messages and events in the future", () => expect(score(["message_sent", 0], ["reply_received", -1])).toBe(0));
  it("ignores rules that are switched off", () =>
    expect(engagement([{ type: "reply_received", occurred_at: daysAgo(0) }], rules.map((r) => ({ ...r, active: false })), now).score).toBe(0));
});

describe("priority", () => {
  it("weighs fit 60 and engagement 40", () => expect(priority(80, 50)).toBe(68));
  it("is empty until the model has scored the lead", () => expect(priority(null, 50)).toBeNull());
  it("sorts scores into bands", () => expect([60, 59, 35, 34].map(band)).toEqual(["hot", "warm", "warm", "cold"]));
});

describe("recorded demo scores", () => {
  it("come from the model that is in the repository", () => {
    const info = JSON.parse(readFileSync("../ml/artifacts/model-info.json", "utf8"));
    const recorded = JSON.parse(readFileSync("lib/data/generator/scores.json", "utf8"));
    expect(recorded.model_version).toBe(info.model_version);
  });
  it("include some leads who opted out, with no engagement", () => {
    const data = generateDemoData({ businessId: "b", now });
    const out = data.leads.filter((l) => l.do_not_email);
    expect(out.length).toBeGreaterThanOrEqual(2);
    for (const lead of out) {
      expect(engagement(data.lead_activities.filter((a) => a.lead_id === lead.id), rules, now).score).toBe(0);
    }
  });
  it("cover every demo lead at any time of day", () => {
    for (const time of ["2026-12-14T00:10:00Z", "2026-12-14T17:00:00Z", "2027-03-02T09:30:00Z"]) {
      const data = generateDemoData({ businessId: "b", now: new Date(time) });
      expect(data.lead_scores).toHaveLength(data.leads.length);
    }
  });
});

describe("leads without website data", () => {
  const data = generateDemoData({ businessId: "b", now });
  const score = new Map(data.lead_scores.map((s) => [s.lead_id, s]));
  const blind = data.leads.filter((l) => l.visits === null);

  it("exist in the demo, and none of them shows a reason about the website", () => {
    expect(blind.length).toBeGreaterThan(20);
    for (const lead of data.leads) {
      const { basis, contributions } = score.get(lead.id)!;
      expect(basis).toBe(lead.visits === null ? "source_only" : "website_and_source");
      if (lead.visits === null) expect(contributions.map((c) => c.feature).filter((f) => f !== "source" && f !== "do_not_email")).toEqual([]);
    }
  });
  it.each([
    "Asha spent no time on your site.", "They visited your website twice.", "Low website activity lowered the score.", "The site shows few visits.", "Viewed 3 pages per visit.",
  ])("may not be explained with: %s", (text) => expect(mentionsSiteBehaviour(text)).toBe(true));
  it.each([
    "Asha found you on Instagram and asked for a quote.", "Send a WhatsApp message this morning with the price.", "They came straight to your website.", "It's time to send a quote.",
  ])("may be explained with: %s", (text) => expect(mentionsSiteBehaviour(text)).toBe(false));
});

describe("the score drawing", () => {
  it("stays inside its frame, and overlaps more as priority rises", () => {
    for (const fit of [0, 50, 100]) for (const engagement of [0, 50, 100]) {
      const d = discs(fit, engagement, priority(fit, engagement)!);
      expect(d.x1 - d.r1).toBeGreaterThanOrEqual(0);
      expect(d.x2 + d.r2).toBeLessThanOrEqual(400);
      expect(d.lens).not.toContain("NaN");
      // Neither disc may swallow the other, or a number would have nowhere to sit.
      expect(d.overlap).toBeLessThan(2 * Math.min(d.r1, d.r2));
    }
    expect(discs(80, 80, 80).overlap).toBeGreaterThan(discs(20, 20, 20).overlap);
  });
});
