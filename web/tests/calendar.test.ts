import { beforeEach, describe, expect, it } from "vitest";
import { createDemoStore, demoBusinessStore } from "@/lib/data/demo";
import type { Db } from "@/lib/data/provider";
import { changeContent } from "@/lib/services/content";
import { changeMessage } from "@/lib/services/followups";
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

describe("who wrote it", () => {
  it("is the owner once they change the words, and still the AI when only the time changes", async () => {
    const business = (await demoBusinessStore(createDemoStore(now)).find())!;
    const hashtags = ["#posters"];
    const ai = { created_by: "ai" as const, recorded: true };
    const [post] = await db.insert("social_posts", [{ platform: "instagram", caption: "Hello", hashtags, ...ai }]);
    const save = { action: "save" as const, hashtags, scheduled_at: later, approve: true };
    expect(await changePost(db, post.id, { ...save, caption: "Hello" }, now)).toMatchObject({ status: "scheduled", ...ai });
    expect(await changePost(db, post.id, { ...save, caption: "My words" }, now)).toMatchObject({ created_by: "user", recorded: false });

    const [item] = await db.insert("content_items", [{ type: "ad", title: "Posters", body: "Buy posters", status: "approved", ...ai }]);
    expect(await changeContent(db, item.id, { action: "save", title: "Posters", body: "My words" })).toMatchObject({ status: "draft", created_by: "user", recorded: false });

    const [lead] = await db.list("leads");
    const [sequence] = await db.insert("sequences", [{ lead_id: lead.id, goal: "Reply", status: "active" }]);
    const [message] = await db.insert("followup_messages", [{ sequence_id: sequence.id, lead_id: lead.id, step: 1, channel: "whatsapp", body: "Hi", scheduled_at: later, status: "scheduled", ...ai }]);
    const edit = { action: "edit" as const, subject: null, scheduled_at: later };
    expect(await changeMessage(db, business, message.id, { ...edit, body: "Hi" }, now)).toMatchObject(ai);
    expect(await changeMessage(db, business, message.id, { ...edit, body: "Hi there" }, now)).toMatchObject({ created_by: "user", recorded: false });
  });
});
