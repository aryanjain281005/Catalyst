import type { Metadata } from "next";
import Link from "next/link";
import { ContentCard } from "@/components/content/content-card";
import { GenerateContent } from "@/components/content/generate-content";
import { requireContext } from "@/lib/context";
import { CONTENT_TYPES, listContent } from "@/lib/services/content";

export const metadata: Metadata = { title: "Content" };

const NAMES: Record<string, string> = { all: "All", social: "Social", email: "Emails", blog: "Blog posts", ad: "Ads" };
const SHOWN = 12;

export default async function ContentPage({ searchParams }: PageProps<"/content">) {
  const { db, business } = await requireContext();
  const { items, campaigns } = await listContent(db);
  const { type: asked, all } = await searchParams;
  const type = CONTENT_TYPES.find((t) => t === asked) ?? "all";
  const matching = items.filter((i) => type === "all" || i.type === type);
  const shown = all ? matching : matching.slice(0, SHOWN);
  return (
    <div className="grid grid-cols-1 gap-8">
      <header>
        <h1>Content</h1>
        <p className="mt-2 max-w-prose text-muted-foreground">Posts, emails, blogs and ads in your brand voice. Everything starts as a draft for you to check.</p>
      </header>
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[20rem_minmax(0,1fr)] lg:gap-10">
        <div className="lg:sticky lg:top-8 lg:h-fit"><GenerateContent campaigns={campaigns} language={business.language} /></div>
        <section aria-label="Saved content" className="grid grid-cols-1 content-start gap-4">
          <nav aria-label="Content type" className="flex gap-6 overflow-x-auto border-b-2">
            {["all", ...CONTENT_TYPES].map((t) => (
              <Link key={t} href={t === "all" ? "/content" : `/content?type=${t}`} aria-current={t === type ? "page" : undefined}
                className="-mb-0.5 shrink-0 border-b-[3px] border-transparent pb-2.5 font-semibold text-muted-foreground hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:text-foreground">
                {NAMES[t]} <span className="tabular-nums">{t === "all" ? items.length : items.filter((i) => i.type === t).length}</span>
              </Link>
            ))}
          </nav>
          <div className="xl:columns-2 xl:gap-4">{shown.map((i) => <ContentCard key={i.id} item={i} posts={i.posts} campaign={i.campaign} name={business.name} seed={items.length - items.indexOf(i)} />)}</div>
          {shown.length === 0 && <p className="py-8 text-muted-foreground">Nothing here yet. Describe a topic and AI will write the first draft.</p>}
          {shown.length < matching.length && <Link href={`/content?all=1${type === "all" ? "" : `&type=${type}`}`} className="py-2 text-center text-sm font-medium text-primary hover:underline">Show all {matching.length}</Link>}
        </section>
      </div>
    </div>
  );
}
