import { beforeEach, describe, expect, it } from "vitest";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import type { Db } from "@/lib/data/provider";
import { changePost, listUnscheduled } from "@/lib/services/posts";

const now = new Date("2026-12-14T06:30:00Z");
const later = "2026-12-20T14:00:00.000Z";
let db: Db;
beforeEach(() => { db = demoBusinessStore(createDemoStore(now)).db("b"); });

describe("unscheduled drafts", () => {
  it("takes a planned post off the calendar, as a draft, and puts it back on a day", async () => {
    const [post] = await db.list("social_posts", { eq: { status: "scheduled" } });
    await changePost(db, post.id, { action: "unschedule" }, now);
    expect(await listUnscheduled(db)).toMatchObject([{ id: post.id, status: "draft", scheduled_at: null }]);
    await changePost(db, post.id, { action: "move", scheduled_at: later }, now);
    expect(await listUnscheduled(db)).toEqual([]);
    expect(await db.get("social_posts", post.id)).toMatchObject({ status: "draft", scheduled_at: later });
  });

  it("saves a draft without a time, but never approves one", async () => {
    const [post] = await db.insert("social_posts", [{ platform: "instagram", caption: "Hello" }]);
    const save = { action: "save" as const, caption: "New words", hashtags: [], scheduled_at: null };
    expect(await changePost(db, post.id, { ...save, approve: false }, now)).toMatchObject({ caption: "New words", scheduled_at: null });
    await expect(changePost(db, post.id, { ...save, approve: true }, now)).rejects.toThrow("Choose a date and time");
  });
});
