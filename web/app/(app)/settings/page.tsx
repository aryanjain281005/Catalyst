import type { Metadata } from "next";
import { Groups } from "@/components/settings/groups";
import { PointsForm } from "@/components/settings/points-form";
import { requireContext } from "@/lib/context";
import { listSegments } from "@/lib/services/campaigns";
import { leadMix, listRules } from "@/lib/services/settings";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const { db, business } = await requireContext();
  const [rules, segments, { mix, products }] = await Promise.all([listRules(db), listSegments(db), leadMix(db, business)]);
  return (
    <div className="grid max-w-4xl grid-cols-1 gap-16">
      <h1>Settings</h1>
      <section aria-labelledby="points">
        <h2 id="points" className="text-3xl">Engagement points</h2>
        <p className="mt-2 max-w-prose text-muted-foreground">Every lead earns points for what they do, up to 100. Points fade, so last week counts for more than last month. Engagement is 40% of a lead&rsquo;s priority.</p>
        <PointsForm key={JSON.stringify(rules)} rules={rules} />
      </section>
      <section aria-labelledby="groups">
        <h2 id="groups" className="text-3xl">Groups of leads</h2>
        <p className="mt-2 max-w-prose text-muted-foreground">Campaigns are written for one group. A group is a rule, not a fixed list, so new leads join by themselves.</p>
        <Groups segments={segments} mix={mix} products={products} />
      </section>
    </div>
  );
}
