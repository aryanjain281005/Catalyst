import type { FollowupMessage, SocialPost } from "@/lib/data/types";

/** Went out, for real or in the demo, and has no reply yet. */
export const isSent = (m: Pick<FollowupMessage, "status">) => m.status === "sent" || m.status === "sent_mock";
/** Approved and not out yet, including messages waiting for the owner's click. */
export const isPlanned = (x: { status: string }) => x.status === "scheduled" || x.status === "due";
/** Can still change or go out. Due means it waits for the owner's click, and failed for another try. */
export const isWaiting = (m: Pick<FollowupMessage, "status">) => ["draft", "approved", "scheduled", "due", "failed"].includes(m.status);
export const isPosted = (p: Pick<SocialPost, "status">) => p.status === "posted" || p.status === "posted_mock";
