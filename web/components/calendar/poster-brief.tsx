"use client";

import { Image as Picture } from "lucide-react";
import { copyText } from "@/components/app/copy-buttons";
import { RecordedTag } from "@/components/app/recorded";
import { Button } from "@/components/ui/button";
import { isHex } from "@/lib/colours";
import type { Platform, PosterBrief } from "@/lib/data/types";
import { langOf } from "@/lib/format";
import { toast } from "sonner";

/** Sizes each platform shows without cropping. */
export const IMAGE_SIZE: Record<Platform, string> = { instagram: "1080 × 1350 px, upright", facebook: "1200 × 630 px, wide", linkedin: "1200 × 627 px, wide", x: "1600 × 900 px, wide" };

const asText = (b: PosterBrief, platform: Platform) => [
  `Size: ${IMAGE_SIZE[platform]}`, `Picture: ${b.subject}`, `Layout: ${b.layout}`,
  `Colours: ${b.colours.map((c) => `${c.colour} (${c.use})`).join(", ")}`, `Headline on the poster: ${b.headline}`, b.small_text && `Small text: ${b.small_text}`,
].filter(Boolean).join("\n");

type Props = { brief: PosterBrief | null; platform: Platform; caption: string; writing: boolean; locked: boolean; onWrite: () => void };

/** What the poster should look like, ready to hand to a designer or a design app. */
export function PosterBriefPanel({ brief: b, platform, caption, writing, locked, onWrite }: Props) {
  if (!b) return locked ? null : (
    <section aria-label="Poster brief" className="grid justify-items-start gap-2 rounded-lg bg-tint p-4">
      <p className="flex items-center gap-1.5 text-sm font-medium"><Picture className="size-4" aria-hidden /> Poster brief</p>
      <p className="text-sm text-muted-foreground">What the picture should show, where things go, your colours and the words on it.</p>
      <Button type="button" variant="outline" size="sm" disabled={writing || !caption.trim()} onClick={onWrite}>{writing ? "Writing the brief…" : "Write a brief"}</Button>
    </section>
  );
  return (
    <section aria-label="Poster brief" className="grid gap-3 rounded-lg bg-tint p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 font-medium"><Picture className="size-4" aria-hidden /> Poster brief</p>
        <div className="flex gap-2">
          {!locked && <Button type="button" variant="ghost" size="sm" disabled={writing} onClick={onWrite}>{writing ? "Writing…" : "Write again"}</Button>}
          <Button type="button" variant="outline" size="sm" onClick={async () => { if (await copyText(asText(b, platform))) toast.success("Brief copied"); }}>Copy brief</Button>
        </div>
      </div>
      {b.recorded && <RecordedTag className="justify-self-start" />}
      {b.caption !== caption && <p className="rounded-md bg-yellow px-3 py-2 text-key">The caption has changed since this was written.</p>}
      <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-[6rem_1fr]">
        <dt className="text-muted-foreground">Words on it</dt>
        <dd lang={langOf(b.headline)}><span className="block font-semibold">{b.headline}</span>{b.small_text}</dd>
        <dt className="text-muted-foreground">Picture</dt><dd>{b.subject}</dd>
        <dt className="text-muted-foreground">Layout</dt><dd>{b.layout}</dd>
        <dt className="text-muted-foreground">Colours</dt>
        <dd><ul className="grid gap-1">{b.colours.map((c) => <li key={c.colour + c.use} className="flex items-center gap-2">{isHex(c.colour) && <span className="size-4 shrink-0 rounded-sm ring-1 ring-key/20" style={{ background: c.colour }} aria-hidden />}<span><span className="tabular-nums">{c.colour}</span>, {c.use}</span></li>)}</ul></dd>
        <dt className="text-muted-foreground">Size</dt><dd>{IMAGE_SIZE[platform]}</dd>
      </dl>
    </section>
  );
}
