"use client";

import { useState } from "react";
import { RecordedTag } from "@/components/app/recorded";
import { useAction } from "@/components/app/use-action";
import { PlatformTag, PostStatus } from "@/components/calendar/platform";
import { PostEditor } from "@/components/calendar/post-editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/client-api";
import type { ContentItem, SocialPost } from "@/lib/data/types";
import { when } from "@/lib/format";

const KIND: Record<ContentItem["type"], string> = { social: "Social", email: "Email", blog: "Blog post", ad: "Ad" };

type Props = { item: ContentItem; posts: SocialPost[]; campaign?: string | null; name: string };

export function ContentCard({ item, posts, campaign, name }: Props) {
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
    <article className="rounded-lg border bg-card p-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg">{item.title}</h3>
          <p className="text-sm text-muted-foreground">{KIND[item.type]}{campaign && ` for ${campaign}`}</p>
          {item.created_by === "ai" && <RecordedTag className="mt-1.5" />}
        </div>
        {!social && <span className={`rounded-sm px-2 py-0.5 text-xs font-medium ${item.status === "draft" ? "bg-yellow/35" : "bg-accent text-accent-foreground"}`}>{item.status === "draft" ? "Draft" : "Approved"}</span>}
      </header>
      {social ? (
        <ul className="mt-4 divide-y border-y">
          {posts.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => setPost(p)} className="grid w-full gap-1.5 py-3 text-left outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring">
                <span className="flex flex-wrap items-center gap-3"><PlatformTag platform={p.platform} /><PostStatus status={p.status} />{p.scheduled_at && <span className="text-xs text-muted-foreground">{when(p.scheduled_at)}</span>}</span>
                <span className="line-clamp-2 text-sm">{p.caption} <span className="text-cyan">{p.hashtags.join(" ")}</span></span>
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
          <div className={long && !open ? "line-clamp-5" : "grid gap-3"}>
            {item.body.split(/\n+/).filter(Boolean).map((line, i) => line.startsWith("## ") ? <h4 key={i} className="pt-1 text-base font-semibold">{line.slice(3)}</h4> : <p key={i}>{line}</p>)}
          </div>
          {long && <button type="button" onClick={() => setOpen(!open)} className="mt-2 font-medium text-primary hover:underline">{open ? "Show less" : "Read all"}</button>}
        </div>
      )}
      {!editing && (
        <footer className="mt-4 -ml-2 flex flex-wrap gap-1">
          {!social && <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>Edit</Button>}
          {!social && item.status === "draft" && <Button variant="ghost" size="sm" disabled={pending} onClick={() => change({ action: "approve" }, "Approved")}>Approve</Button>}
          <Button variant="ghost" size="sm" disabled={pending} onClick={() => {
            if (window.confirm(social ? "Delete this idea and its posts that haven't gone out?" : "Delete this draft? This can't be undone.")) change({ action: "delete" }, "Deleted");
          }}>Delete</Button>
        </footer>
      )}
      <PostEditor post={post} name={name} onClose={() => setPost(null)} />
    </article>
  );
}
