import type { Metadata } from "next";
import { Groups } from "@/components/settings/groups";
import { PointsForm } from "@/components/settings/points-form";
import { requireContext } from "@/lib/context";
import { groupSummary } from "@/lib/services/after-sale";
import { listSegments } from "@/lib/services/campaigns";
import { money } from "@/lib/format";
import { leadMix, listRules } from "@/lib/services/settings";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const { db, business } = await requireContext();
  const [rules, segments, { mix, products }, customers] = await Promise.all([listRules(db), listSegments(db), leadMix(db, business), groupSummary(db)]);
  const total = customers.reduce((t, g) => t + g.count, 0);
  return (
    <div className="grid max-w-4xl grid-cols-1 gap-16">
      <h1>Settings</h1>
      <section aria-labelledby="points">
        <h2 id="points" className="text-3xl">Engagement points</h2>
        <p className="mt-2 max-w-prose text-muted-foreground">Every lead earns points for what they do, up to 100. Points fade, so last week counts for more than last month. Engagement is 40% of a lead&rsquo;s priority.</p>
        <PointsForm key={JSON.stringify(rules)} rules={rules} />
      </section>
      <section aria-labelledby="customers">
        <h2 id="customers" className="text-3xl">Customers by group</h2>
        <p className="mt-2 max-w-prose text-muted-foreground">
          Worked out from orders: how recently each customer ordered, how often, and how much compared with your middle customer.
          {total === 0 ? " Nobody has ordered yet." : ` ${total} ${total === 1 ? "customer" : "customers"} so far.`} Use a group in a campaign by ticking it below.
        </p>
        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[34rem] text-left text-sm">
            <caption className="sr-only">Customer groups with counts</caption>
            <thead className="border-b text-muted-foreground"><tr><th scope="col" className="py-2 pr-4 font-medium">Group</th><th scope="col" className="py-2 pr-4 text-right font-medium">Customers</th><th scope="col" className="py-2 pr-4 text-right font-medium">Spent</th><th scope="col" className="py-2 text-right font-medium">Can get reminders</th></tr></thead>
            <tbody className="divide-y">
              {customers.map((g) => (
                <tr key={g.group}>
                  <th scope="row" className="py-3 pr-4 font-normal"><span className="font-semibold">{g.name}</span><span className="block text-muted-foreground">{g.means}</span></th>
                  <td className="py-3 pr-4 text-right font-semibold tabular-nums">{g.count}</td>
                  <td className="py-3 pr-4 text-right tabular-nums">{g.count ? money(g.spend) : "–"}</td>
                  <td className="py-3 text-right tabular-nums">{g.count ? g.reachable : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 max-w-prose text-sm text-muted-foreground">Reorder and occasion reminders go only to customers who agreed to offers and reminders, and never to anyone who asked you to stop. Tick or untick it on the lead&rsquo;s page.</p>
      </section>
      <section aria-labelledby="groups">
        <h2 id="groups" className="text-3xl">Groups of leads</h2>
        <p className="mt-2 max-w-prose text-muted-foreground">Campaigns are written for one group. A group is a rule, not a fixed list, so new leads join by themselves.</p>
        <Groups segments={segments} mix={mix} products={products} />
      </section>
    </div>
  );
}
