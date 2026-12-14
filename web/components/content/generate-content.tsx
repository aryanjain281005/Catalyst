"use client";

import { Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { usePlayback } from "@/components/app/recorded";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { api, messageOf } from "@/lib/client-api";
import { LANGUAGES, PLATFORMS, type Language } from "@/lib/data/types";
import { label } from "@/lib/format";
import { CONTENT_EXAMPLES } from "@/lib/llm/examples";

const TYPES = { social: "Social posts", email: "Email", blog: "Blog post", ad: "Ad" } as const;

export function GenerateContent({ campaigns, language: usual }: { campaigns: { id: string; name: string }[]; language: Language }) {
  const router = useRouter();
  const [type, setType] = useState<keyof typeof TYPES>("social");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const [topic, setTopic] = useState("");
  const [platforms, setPlatforms] = useState<string[]>(["instagram"]);
  const [language, setLanguage] = useState<Language>(usual);
  const { sample, keyless } = usePlayback();
  return (
    <form className="grid h-fit gap-4 sheet p-5" onSubmit={(e) => {
      e.preventDefault();
      const form = new FormData(e.currentTarget);
      setError("");
      start(async () => {
        try {
          const item = await api<{ id: string }>("/api/content/generate", "POST", { type, topic: form.get("topic"), platforms: form.getAll("platform"), campaign_id: form.get("campaign") || null, language });
          // The posts are saved by now. A brief that fails can be written later from the post.
          if (type === "social") await api("/api/posts/briefs", "POST", { content_item_id: item.id }).catch(() => null);
          toast.success("Draft ready");
          router.push("/content");
          router.refresh();
        } catch (e) {
          setError(messageOf(e));
        }
      });
    }}>
      <h2>Write something new</h2>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Type</legend>
        <div className="grid grid-cols-2 gap-1.5">
          {(Object.keys(TYPES) as (keyof typeof TYPES)[]).map((t) => (
            <label key={t} className="flex h-11 cursor-pointer items-center justify-center rounded-md bg-card text-sm font-semibold transition-colors hover:bg-accent has-checked:bg-key has-checked:text-white has-focus-visible:ring-2 has-focus-visible:ring-ring">
              <input type="radio" name="type" value={t} checked={type === t} onChange={() => setType(t)} className="sr-only" />{TYPES[t]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-2">
        <Label htmlFor="topic">What is it about?</Label>
        <Textarea id="topic" name="topic" value={topic} onChange={(e) => setTopic(e.target.value)} rows={3} required minLength={3} maxLength={400} placeholder="Making a small hostel room feel like yours" />
        {sample && (
          <div className="text-sm">
            <p className="text-muted-foreground">{keyless ? "Topics with a recorded answer:" : "Or start with one of these:"}</p>
            <ul className="mt-1 grid gap-1">{CONTENT_EXAMPLES.filter((x) => x.type === type).map((x) => <li key={x.topic}><button type="button" onClick={() => { setTopic(x.topic); setPlatforms([...x.platforms]); setLanguage("language" in x ? x.language : "english"); }} className="text-left font-semibold text-primary underline-offset-4 hover:underline">{x.topic}</button></li>)}</ul>
          </div>
        )}
      </div>
      <div className="grid gap-2">
        <Label htmlFor="language">Language</Label>
        <NativeSelect id="language" name="language" value={language} onChange={(e) => setLanguage(e.target.value as Language)}>{LANGUAGES.map((l) => <option key={l} value={l}>{label(l)}</option>)}</NativeSelect>
      </div>
      {type === "social" && (
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Platforms</legend>
          <div className="grid grid-cols-2 gap-2">
            {PLATFORMS.map((p) => <label key={p} className="flex items-center gap-2 text-sm"><input type="checkbox" name="platform" value={p} checked={platforms.includes(p)} onChange={(e) => setPlatforms(e.target.checked ? [...platforms, p] : platforms.filter((x) => x !== p))} className="size-4 accent-primary" />{label(p)}</label>)}
          </div>
        </fieldset>
      )}
      {campaigns.length > 0 && (
        <div className="grid gap-2">
          <Label htmlFor="campaign">Campaign</Label>
          <NativeSelect id="campaign" name="campaign" defaultValue=""><option value="">None</option>{campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</NativeSelect>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" size="lg" disabled={pending}><Sparkles /> {pending ? "Writing…" : "Write draft"}</Button>
    </form>
  );
}
