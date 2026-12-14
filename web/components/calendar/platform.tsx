import { Poster } from "@/components/app/poster";
import { isHex } from "@/lib/colours";
import type { Platform, PosterBrief, SocialPost } from "@/lib/data/types";
import { label, langOf } from "@/lib/format";
import { isPosted } from "@/lib/status";

const DOT: Record<Platform, string> = { instagram: "bg-magenta", facebook: "bg-cyan", linkedin: "bg-overprint", x: "bg-foreground" };

/** Solid ink for a planned post, so a week reads as blocks of colour. */
export const PLATFORM_INK: Record<Platform, string> = { instagram: "bg-magenta text-white", facebook: "bg-cyan text-key", linkedin: "bg-overprint text-white", x: "bg-key text-white" };

/** Platform name with its dot. The name is always there, so colour is never the only clue. */
export function PlatformTag({ platform }: { platform: Platform }) {
  return <span className="inline-flex items-center gap-1.5 text-xs font-semibold"><span className={`size-2 rounded-full ${DOT[platform]}`} aria-hidden />{label(platform)}</span>;
}

export const POST_STATUS: Record<SocialPost["status"], string> = { draft: "Draft", approved: "Approved", scheduled: "Scheduled", due: "Post it now", posted: "Posted", posted_mock: "Posted in demo" };
export function PostStatus({ status }: { status: SocialPost["status"] }) {
  const tone = status === "draft" || status === "due" ? "bg-yellow text-key" : isPosted({ status }) ? "bg-secondary" : "bg-accent text-accent-foreground";
  return <span className={`rounded-sm px-2 py-0.5 text-xs font-medium ${tone}`}>{POST_STATUS[status]}</span>;
}

/** Roughly how a post looks on each platform. Our own drawing, not the real interface. */
export function PostPreview({ platform, caption, hashtags, name, brief }: { platform: Platform; caption: string; hashtags: string[]; name: string; brief?: PosterBrief | null }) {
  const handle = name.toLowerCase().replace(/[^a-z0-9]/g, "") || name;
  const lang = langOf(caption);
  const headline = brief?.headline || caption.split(/(?<=[.!?।])\s/)[0];
  const tags = hashtags.length > 0 && <span className="text-cyan-ink">{hashtags.join(" ")}</span>;
  const avatar = <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-overprint text-sm font-bold text-white" aria-hidden>{name[0]}</span>;
  const inks = brief?.colours.map((c) => c.colour).filter(isHex) ?? [];
  // The sample artwork follows the poster brief. Without one, its headline is the caption's first sentence.
  const art = (ratio: string) => (
    <div aria-hidden><Poster seed={headline} inks={inks} className={`flex ${ratio} p-6`}>
      <span lang={langOf(headline)} className="line-clamp-5 h-fit max-w-[90%] pb-1 text-5xl leading-[0.9] font-extrabold [font-stretch:62%] lang-hi:text-4xl lang-hi:leading-tight">{headline}</span>
    </Poster></div>
  );
  return (
    <div className="w-full max-w-sm overflow-hidden rounded-lg bg-tint text-sm">
      <div className="flex items-center gap-3 p-3">
        {avatar}
        <div className="leading-tight">
          <p className="font-semibold">{platform === "instagram" ? handle : name}</p>
          <p className="text-xs text-muted-foreground">{platform === "x" ? `@${handle}` : platform === "linkedin" ? "Company page" : label(platform)}</p>
        </div>
      </div>
      {platform === "instagram" ? (
        <>{art("aspect-square")}<p lang={lang} className="p-3 break-words whitespace-pre-line"><strong>{handle}</strong> {caption} {tags}</p></>
      ) : platform === "x" ? (
        <p lang={lang} className="px-3 pb-4 text-base break-words whitespace-pre-line">{caption} {tags}</p>
      ) : (
        <><p lang={lang} className="px-3 pb-3 break-words whitespace-pre-line">{caption} {tags}</p>{art("aspect-video")}</>
      )}
    </div>
  );
}
