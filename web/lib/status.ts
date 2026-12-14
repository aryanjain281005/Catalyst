import type { FollowupMessage, SocialPost } from "@/lib/data/types";

/** Went out, for real or in the demo, and has no reply yet. */
export const isSent = (m: Pick<FollowupMessage, "status">) => m.status === "sent" || m.status === "sent_mock";
/** Can still change or go out. A failed message waits for another try. */
export const isWaiting = (m: Pick<FollowupMessage, "status">) => ["draft", "approved", "scheduled", "failed"].includes(m.status);
export const isPosted = (p: Pick<SocialPost, "status">) => p.status === "posted" || p.status === "posted_mock";
