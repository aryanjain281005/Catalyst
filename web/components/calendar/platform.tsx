import type { Platform, SocialPost } from "@/lib/data/types";
import { label } from "@/lib/format";

const DOT: Record<Platform, string> = { instagram: "bg-magenta", facebook: "bg-cyan", linkedin: "bg-overprint", x: "bg-foreground" };

/** Platform name with its dot. The name is always there, so colour is never the only clue. */
export function PlatformTag({ platform }: { platform: Platform }) {
  return <span className="inline-flex items-center gap-1.5 text-xs font-medium"><span className={`size-2 rounded-full ${DOT[platform]}`} aria-hidden />{label(platform)}</span>;
}

const POST_STATUS: Record<SocialPost["status"], string> = { draft: "Draft", approved: "Approved", scheduled: "Scheduled", posted_mock: "Posted in demo" };
export function PostStatus({ status }: { status: SocialPost["status"] }) {
  const tone = status === "draft" ? "bg-yellow/35" : status === "posted_mock" ? "bg-secondary" : "bg-accent text-accent-foreground";
  return <span className={`rounded-sm px-2 py-0.5 text-xs font-medium ${tone}`}>{POST_STATUS[status]}</span>;
}

/** Roughly how a post looks on each platform. Our own drawing, not the real interface. */
export function PostPreview({ platform, caption, hashtags, name }: { platform: Platform; caption: string; hashtags: string[]; name: string }) {
  const handle = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  const tags = hashtags.length > 0 && <span className="text-cyan">{hashtags.join(" ")}</span>;
  const avatar = <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-overprint text-sm font-bold text-white" aria-hidden>{name[0]}</span>;
  // The headline on the sample artwork is the caption's first sentence.
  const art = (ratio: string) => (
    <div className={`relative flex ${ratio} items-center justify-center overflow-hidden bg-overprint p-6 text-center text-white`} aria-hidden>
      <span className="absolute -top-10 -left-10 size-40 rounded-full bg-cyan/70 mix-blend-screen" />
      <span className="absolute -right-10 -bottom-10 size-40 rounded-full bg-magenta/70 mix-blend-screen" />
      <span className="relative line-clamp-4 text-xl leading-tight font-bold [font-stretch:78%]">{caption.split(/(?<=[.!?])\s/)[0]}</span>
    </div>
  );
  return (
    <div className="w-full max-w-sm overflow-hidden rounded-lg border bg-card text-sm">
      <div className="flex items-center gap-3 p-3">
        {avatar}
        <div className="leading-tight">
          <p className="font-semibold">{platform === "instagram" ? handle : name}</p>
          <p className="text-xs text-muted-foreground">{platform === "x" ? `@${handle}` : platform === "linkedin" ? "Company page" : label(platform)}</p>
        </div>
      </div>
      {platform === "instagram" ? (
        <>{art("aspect-square")}<p className="p-3 break-words whitespace-pre-line"><strong>{handle}</strong> {caption} {tags}</p></>
      ) : platform === "x" ? (
        <p className="px-3 pb-4 text-base break-words whitespace-pre-line">{caption} {tags}</p>
      ) : (
        <><p className="px-3 pb-3 break-words whitespace-pre-line">{caption} {tags}</p>{art("aspect-video")}</>
      )}
    </div>
  );
}
