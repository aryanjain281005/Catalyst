/**
 * Measures the chat reader on 40 labelled chats and saves the result in ml/reports/extraction.json.
 * Needs a key in .env.local. Run with `npm run eval-extraction`. Real answers are kept as recordings,
 * so a second run continues where the free limit stopped the first. `-- --fresh` asks for all of them again.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { scoreChat, type GoldChat, type Tally } from "@/lib/chat-import/score";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import { otherHello } from "@/lib/data/generator";
import type { FactType } from "@/lib/data/types";
import { recordingKey, startTape, type Recording } from "@/lib/llm/recorded";
import { aboutOf, askAboutChat, goldLines } from "@/lib/services/extraction";

const FILE = "lib/llm/recordings.json";
const REPORT = "../ml/reports/extraction.json";
const wait = (s: number) => new Promise((resolve) => setTimeout(resolve, s * 1000));
const share = (a: number, b: number) => (b === 0 ? null : Math.round((a / b) * 1000) / 1000);

async function main() {
  const fresh = process.argv.includes("--fresh");
  const { chats } = JSON.parse(readFileSync("tests/fixtures/extraction-gold.json", "utf8")) as { chats: GoldChat[] };
  const store = demoBusinessStore(createDemoStore(new Date()));
  const business = (await store.find())!;
  const db = store.db(business.id);
  const keyOf = (c: GoldChat) => recordingKey("chat_facts", null, ...aboutOf(goldLines(c.messages)));
  const load = () => JSON.parse(readFileSync(FILE, "utf8")) as Recording[];

  const failed: string[] = [];
  // The demo greets some leads in either of two ways, depending on the hour. Both are recorded, and only the labelled one is scored.
  const other = chats.flatMap((c) => (c.messages.some(([, , body]) => otherHello(body)) ? [{ ...c, id: `${c.id}, other greeting`, messages: c.messages.map(([d, at, body]): GoldChat["messages"][number] => [d, at, otherHello(body) ?? body]) }] : []));
  for (const chat of [...chats, ...other]) {
    if (!fresh && load().some((r) => r.key === keyOf(chat))) continue;
    const tape = startTape();
    try {
      await askAboutChat(db, { ...business, is_demo: false }, goldLines(chat.messages));
      // Another recording script may have saved something meanwhile, so read the file again.
      const rest = load().filter((r) => r.key !== keyOf(chat));
      writeFileSync(FILE, `[\n${[...rest, ...tape].map((r) => JSON.stringify(r)).join(",\n")}\n]\n`);
      console.log(`read ${chat.id}`);
    } catch (error) {
      console.log(`failed ${chat.id}: ${(error as Error).message}`);
      failed.push(chat.id);
    }
    await wait(4); // Stay inside the free limits.
  }
  if (failed.length) return console.log(`No report: ${failed.length} of ${chats.length + other.length} chats are not read yet. Run this again later.`);

  // Scored from the saved answers, through the same checks the app uses.
  process.env.GEMINI_API_KEY = process.env.GROQ_API_KEY = "";
  const total = new Map<FactType, Tally>();
  const details = { right: 0, total: 0 };
  const mistakes: Record<string, string[]> = {};
  const saved = load().filter((r) => chats.some((c) => keyOf(c) === r.key));
  for (const chat of chats) {
    const lines = goldLines(chat.messages);
    const { facts } = await askAboutChat(db, business, lines);
    const result = scoreChat(chat.facts, facts.map((f) => ({ fact: f.fact, at: lines.indexOf(f.line) })));
    for (const [type, t] of result.tally) {
      const sum = total.get(type) ?? { right: 0, wrong: 0, missed: 0 };
      total.set(type, { right: sum.right + t.right, wrong: sum.wrong + t.wrong, missed: sum.missed + t.missed });
    }
    details.right += result.details.right;
    details.total += result.details.total;
    if (result.mistakes.length) mistakes[chat.id] = result.mistakes;
  }
  const line = (t: Tally) => ({ ...t, precision: share(t.right, t.right + t.wrong), recall: share(t.right, t.right + t.missed) });
  const all = [...total.values()].reduce((a, b) => ({ right: a.right + b.right, wrong: a.wrong + b.wrong, missed: a.missed + b.missed }));
  const report = {
    measured_at: new Date().toISOString(), chats: chats.length, models: Object.fromEntries(Map.groupBy(saved, (r) => r.model).entries().map(([m, rs]) => [m, rs.length])),
    note: "All 40 chats are invented, and most follow the demo's own scripts, so real chats may be harder. The labels were written before the AI read any chat.",
    all: line(all), details: { ...details, share: share(details.right, details.total) },
    by_type: Object.fromEntries([...total].sort((a, b) => b[1].right + b[1].missed - a[1].right - a[1].missed).map(([type, t]) => [type, line(t)])),
    refused_by_our_checks: saved.flatMap((r) => r.rejections ?? []).filter((r) => r.kind === "rule").length,
    mistakes,
  };
  writeFileSync(REPORT, `${JSON.stringify(report, null, 2)}\n`);
  console.table(report.by_type);
  console.log("All:", report.all, "Details:", report.details);
}
void main();
