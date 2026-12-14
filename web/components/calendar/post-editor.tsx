"use client";

import { Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CopyButtons } from "@/components/app/copy-buttons";
import { DeleteButton } from "@/components/app/delete-button";
import { RecordedTag } from "@/components/app/recorded";
import { useAction } from "@/components/app/use-action";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api, messageOf } from "@/lib/client-api";
import type { SocialPost } from "@/lib/data/types";
import { label, when } from "@/lib/format";
import { isPlanned, isPosted } from "@/lib/status";
import { fromIndiaInput, toIndiaInput } from "@/lib/time";
import { PostPreview, PostStatus } from "./platform";
import { PosterBriefPanel } from "./poster-brief";

const TWEAKS = { shorter: "Shorter", punchier: "Stronger opening", question: "End with a question", clearer: "Plainer" } as const;
const X_LIMIT = 280;

export function PostEditor({ post, name, onClose }: { post: SocialPost | null; name: string; onClose: () => void }) {
  return (
    <Dialog open={post !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-4xl">
        {post && <Editor key={post.id} post={post} name={name} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function Editor({ post: opened, name, onClose }: { post: SocialPost; name: string; onClose: () => void }) {
  const [post, setPost] = useState(opened);
  const [caption, setCaption] = useState(post.caption);
  const [tags, setTags] = useState(post.hashtags.join(" "));
  const [time, setTime] = useState(post.scheduled_at ? toIndiaInput(post.scheduled_at) : "");
  const [ideas, setIdeas] = useState<string[]>([]);
  const [recorded, setRecorded] = useState(false);
  const [error, setError] = useState("");
  const [pending, run] = useAction();
  const [thinking, think] = useTransition();
  const [briefing, brief] = useTransition();
  const router = useRouter();
  const hashtags = tags.split(/[\s,]+/).filter(Boolean).map((t) => (t.startsWith("#") ? t : `#${t}`));
  const posted = isPosted(post);
  const length = [caption, ...hashtags].join(" ").length;

  const change = (body: object, done: string) => run(async () => {
    await api(`/api/posts/${post.id}`, "PATCH", body);
    onClose();
    return done;
  });
  const save = (approve: boolean) => {
    if (!time && (approve || post.status !== "draft")) return setError("Choose a date and time.");
    const scheduled_at = !time ? null : post.scheduled_at && time === toIndiaInput(post.scheduled_at) ? post.scheduled_at : fromIndiaInput(time);
    change({ action: "save", caption, hashtags, scheduled_at, approve }, approve ? "Approved and scheduled" : "Post saved");
  };
  /** The brief is written for the words on screen, so those are saved first. */
  const writeBrief = () => brief(async () => {
    setError("");
    try {
      if (caption !== post.caption) await api(`/api/posts/${post.id}`, "PATCH", { action: "save", caption, hashtags, scheduled_at: post.scheduled_at, approve: false });
      setPost((await api<SocialPost[]>("/api/posts/briefs", "POST", { post_ids: [post.id] }))[0]);
      router.refresh();
    } catch (e) {
      setError(messageOf(e));
    }
  });
  const suggest = (tweak: keyof typeof TWEAKS) => think(async () => {
    setError("");
    try {
      const reply = await api<{ captions: string[]; recorded: boolean }>(`/api/posts/${post.id}/suggest`, "POST", { caption, tweak });
      setIdeas(reply.captions);
      setRecorded(reply.recorded);
    } catch (e) {
      setError(messageOf(e));
    }
  });

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-3">{label(post.platform)} post <PostStatus status={post.status} /></DialogTitle>
        <DialogDescription>{post.status === "posted_mock" ? "This went out in demo. Nothing was really published." : posted ? `Posted ${when(post.scheduled_at!)}` : post.status === "due" ? `Due since ${when(post.scheduled_at!)}. Copy it, post it on ${label(post.platform)}, then mark it as posted.` : post.time_reason ?? (post.scheduled_at ? `Planned for ${when(post.scheduled_at)}` : "No time chosen yet")}</DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-[1.2fr_1fr]">
        <div className="grid content-start gap-4">
          {post.status === "posted" ? (
            <Results post={post} onSaved={onClose} />
          ) : posted ? (
            <dl className="grid grid-cols-2 gap-4">
              {Object.entries(post.metrics).map(([key, value]) => (
                <div key={key}><dt className="text-sm text-muted-foreground">{label(key)}</dt><dd className="text-2xl font-semibold tabular-nums">{value.toLocaleString("en-IN")}</dd></div>
              ))}
              {Object.keys(post.metrics).length === 0 && <p className="col-span-2 text-sm text-muted-foreground">No results, because nothing was really posted.</p>}
            </dl>
          ) : (
            <>
              <div className="grid gap-2">
                <Label htmlFor="post-caption">Caption</Label>
                <Textarea id="post-caption" rows={6} value={caption} maxLength={3000} onChange={(e) => setCaption(e.target.value)} />
                {post.platform === "x" && <p className={`text-xs tabular-nums ${length > X_LIMIT ? "font-semibold text-destructive" : "text-muted-foreground"}`}>{length} of {X_LIMIT} characters, hashtags included</p>}
              </div>
              <div className="grid gap-2">
                <p className="flex items-center gap-1.5 text-sm font-medium"><Sparkles className="size-4" aria-hidden /> Rewrite with AI</p>
                <div className="flex flex-wrap gap-2">
                  {(Object.keys(TWEAKS) as (keyof typeof TWEAKS)[]).map((t) => (
                    <Button key={t} type="button" variant="outline" size="sm" disabled={thinking || !caption.trim()} onClick={() => suggest(t)}>{TWEAKS[t]}</Button>
                  ))}
                </div>
                {thinking && <p className="text-sm text-muted-foreground" role="status">Writing three options…</p>}
                {!thinking && ideas.length > 0 && (
                  <>{recorded && <RecordedTag className="justify-self-start" />}<ul className="grid gap-2">
                    {ideas.map((idea) => (
                      <li key={idea}><button type="button" onClick={() => { setCaption(idea); setIdeas([]); }} className="w-full rounded-md bg-accent px-3 py-2 text-left text-sm outline-none hover:ring-2 hover:ring-ring focus-visible:ring-2 focus-visible:ring-ring"><span className="block">{idea}</span><span className="mt-1 block text-xs font-medium text-primary">Use this one</span></button></li>
                    ))}
                  </ul></>
                )}
              </div>
              <div className="grid gap-2"><Label htmlFor="post-tags">Hashtags</Label><Input id="post-tags" value={tags} onChange={(e) => setTags(e.target.value)} /></div>
              <div className="grid gap-2"><Label htmlFor="post-time">Date and time in India{post.status === "draft" && ", empty for later"}</Label><Input id="post-time" type="datetime-local" value={time} onChange={(e) => setTime(e.target.value)} /></div>
            </>
          )}
          <PosterBriefPanel brief={post.poster_brief} platform={post.platform} caption={caption} writing={briefing} locked={posted} onWrite={writeBrief} />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
        <div>
          <p className="mb-2 text-sm font-medium">Preview</p>
          <PostPreview platform={post.platform} caption={caption} hashtags={hashtags} name={name} brief={post.poster_brief} />
          <div className="mt-3 flex flex-wrap gap-2">
            <CopyButtons variant="outline" title={`${post.platform} ${caption.slice(0, 40)}`} text={[caption, hashtags.join(" ")].filter(Boolean).join("\n\n")} />
            {!posted && post.status !== "draft" && (
              <Button size="sm" disabled={pending} onClick={() => run(async () => {
                setPost(await api<SocialPost>(`/api/posts/${post.id}`, "PATCH", { action: "posted" }));
                return "Marked as posted. Add its results when you have them.";
              })}>Mark as posted</Button>
            )}
          </div>
        </div>
      </div>
      {!posted && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
          <DeleteButton label="Delete post" question="Delete this post for good?" pending={pending} onDelete={() => change({ action: "delete" }, "Post deleted")} />
          <div className="flex flex-wrap gap-2">
            {isPlanned(post) ? (
              <><Button variant="outline" disabled={pending} onClick={() => change({ action: "unapprove" }, "Back to draft")}>Back to draft</Button><Button disabled={pending} onClick={() => save(false)}>Save post</Button></>
            ) : (
              <><Button variant="outline" disabled={pending} onClick={() => save(false)}>Save draft</Button><Button disabled={pending} onClick={() => save(true)}>Approve and schedule</Button></>
            )}
          </div>
        </div>
      )}
    </>
  );
}

/** Real numbers from the platform. The best posting times learn from them. */
function Results({ post, onSaved }: { post: SocialPost; onSaved: () => void }) {
  const [pending, run] = useAction();
  return (
    <form className="grid gap-4" onSubmit={(e) => {
      e.preventDefault();
      const form = new FormData(e.currentTarget);
      const number = (key: string) => (form.get(key) === "" ? null : Number(form.get(key)));
      run(async () => {
        await api(`/api/posts/${post.id}`, "PATCH", { action: "results", reach: number("reach"), likes: number("likes"), comments: number("comments") });
        onSaved();
        return "Results saved";
      });
    }}>
      <div><h3>How did it do?</h3><p className="mt-1 text-sm text-muted-foreground">Copy the numbers from {label(post.platform)}. Suggested posting times learn from reach.</p></div>
      <div className="grid grid-cols-3 gap-3">
        {(["reach", "likes", "comments"] as const).map((key) => (
          <div key={key} className="grid gap-2"><Label htmlFor={`result-${key}`}>{label(key)}</Label><Input id={`result-${key}`} name={key} type="number" min={0} step={1} defaultValue={post.metrics[key] ?? ""} /></div>
        ))}
      </div>
      <Button type="submit" disabled={pending} className="justify-self-start">{pending ? "Saving…" : "Save results"}</Button>
    </form>
  );
}
