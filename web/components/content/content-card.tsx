"use client";

import { useState } from "react";
import { Poster } from "@/components/app/poster";
import { CopyButtons } from "@/components/app/copy-buttons";
import { DeleteButton } from "@/components/app/delete-button";
import { RecordedTag } from "@/components/app/recorded";
import { useAction } from "@/components/app/use-action";
import { PlatformTag, PostStatus } from "@/components/calendar/platform";
import { PostEditor } from "@/components/calendar/post-editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/client-api";
import type { ContentItem, SocialPost } from "@/lib/data/types";
import { label, langOf, when } from "@/lib/format";

const KIND: Record<ContentItem["type"], string> = { social: "Social", email: "Email", blog: "Blog post", ad: "Ad" };

type Props = { item: ContentItem; posts: SocialPost[]; campaign?: string | null; name: string; /** Place in the list, so neighbours print in different inks. */ seed?: number };

export function ContentCard({ item, posts, campaign, name, seed }: Props) {
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState(false);
  const [post, setPost] = useState<SocialPost | null>(null);
  const [pending, run] = useAction();
  const change = (body: object, done: string) => run(async () => {
    await api(`/api/content/${item.id}`, "PATCH", body);
    setEditing(false);
    return done;
  });
  const social = item.type === "social";
  const long = item.body.length > 420;
  return (
    <article className="sheet mb-4 break-inside-avoid overflow-hidden">
      {social && (
        <Poster seed={seed ?? item.id} className="flex min-h-44 flex-col justify-between gap-8 p-5">
          <h3 lang={langOf(item.title)} className="max-w-[80%] text-4xl leading-[0.9] lang-hi:leading-tight">{item.title}</h3>
          <p className="w-fit rounded-sm bg-white px-2 py-0.5 text-sm font-semibold text-key">{KIND[item.type]}{campaign && ` for ${campaign}`}</p>
        </Poster>
      )}
      <div className="p-5">
      {social ? item.recorded && <RecordedTag className="mb-2" /> : <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 lang={langOf(item.title)}>{item.title}</h3>
          <p className="text-sm text-muted-foreground">{KIND[item.type]}{campaign && ` for ${campaign}`}</p>
          {item.recorded && <RecordedTag className="mt-1.5" />}
        </div>
        <span className={`rounded-sm px-2 py-0.5 text-xs font-medium ${item.status === "draft" ? "bg-yellow text-key" : "bg-accent text-accent-foreground"}`}>{item.status === "draft" ? "Draft" : "Approved"}</span>
      </header>}
      {social ? (
        <ul className="-mt-3 divide-y divide-input/60">
          {posts.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => setPost(p)} className="grid w-full gap-1.5 py-3 text-left outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
                <span className="flex flex-wrap items-center gap-3"><PlatformTag platform={p.platform} /><PostStatus status={p.status} />{p.scheduled_at && <span className="text-xs text-muted-foreground">{when(p.scheduled_at)}</span>}</span>
                <span lang={langOf(p.caption)} className="line-clamp-2 text-sm">{p.caption} <span className="text-cyan-ink">{p.hashtags.join(" ")}</span></span>
              </button>
            </li>
          ))}
          {posts.length === 0 && <li className="py-3 text-sm text-muted-foreground">{item.body}</li>}
        </ul>
      ) : editing ? (
        <form className="mt-4 grid gap-3" onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          change({ action: "save", title: form.get("title"), body: form.get("body") }, "Saved as a draft");
        }}>
          <Input name="title" aria-label={item.type === "email" ? "Subject" : "Title"} defaultValue={item.title} maxLength={200} required />
          <Textarea name="body" aria-label="Text" defaultValue={item.body} rows={item.type === "blog" ? 16 : 7} required />
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setEditing(false)}>Back</Button><Button type="submit" disabled={pending}>Save text</Button></div>
        </form>
      ) : (
        <div className="mt-4 max-w-prose text-sm">
          <div lang={langOf(item.body)} className={long && !open ? "line-clamp-5" : "grid gap-3"}>
            {item.body.split(/\n+/).filter(Boolean).map((line, i) => line.startsWith("## ") ? <h4 key={i} className="pt-1 text-base font-semibold">{line.slice(3)}</h4> : <p key={i}>{line}</p>)}
          </div>
          {long && <button type="button" onClick={() => setOpen(!open)} className="mt-2 font-medium text-primary hover:underline">{open ? "Show less" : "Read all"}</button>}
        </div>
      )}
      {!editing && (
        <footer className="-mb-2 -ml-3 mt-2 flex flex-wrap gap-1">
          {!social && <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>Edit</Button>}
          {!social && item.status === "draft" && <Button variant="ghost" size="sm" disabled={pending} onClick={() => change({ action: "approve" }, "Approved")}>Approve</Button>}
          <CopyButtons title={item.title} text={social ? posts.map((p) => `${label(p.platform)}\n${[p.caption, p.hashtags.join(" ")].filter(Boolean).join("\n\n")}`).join("\n\n---\n\n") || item.body : `${item.type === "email" ? "Subject: " : ""}${item.title}\n\n${item.body}`} />
          <DeleteButton label="Delete" variant="ghost" size="sm" question={social ? "Delete this idea and its posts that haven't gone out?" : "Delete this text for good?"} pending={pending} onDelete={() => change({ action: "delete" }, "Deleted")} />
        </footer>
      )}
      </div>
      <PostEditor post={post} name={name} onClose={() => setPost(null)} />
    </article>
  );
}
