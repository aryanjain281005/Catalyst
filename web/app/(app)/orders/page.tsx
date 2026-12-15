import type { Metadata } from "next";
import Link from "next/link";
import { OrderControls } from "@/components/quotes/quote-card";
import { ORDER_LABEL } from "@/lib/quote-view";
import { requireContext } from "@/lib/context";
import { day, money } from "@/lib/format";
import { ordersBoard } from "@/lib/services/quotes";

export const metadata: Metadata = { title: "Orders" };

/** Every order by stage. Late ones and ones due within two days stand out. */
export default async function OrdersPage() {
  const { db } = await requireContext();
  const { columns, toCollect } = await ordersBoard(db);
  const open = columns.filter((c) => c.status !== "delivered" && c.status !== "cancelled").flatMap((c) => c.orders);
  const late = open.filter((o) => o.late).length;
  const all = columns.flatMap((c) => c.orders);
  return (
    <div className="grid grid-cols-1 gap-8">
      <header>
        <h1>{open.length === 0 ? "No orders in progress" : `${open.length} order${open.length === 1 ? "" : "s"} in progress`}</h1>
        <p className="mt-2 max-w-prose text-muted-foreground">
          {all.length === 0 ? "An order starts when a customer accepts a quote, on its page or by telling you in the chat. Make a quote from any lead." : <>{money(toCollect)} still to collect.{late > 0 && <strong className="text-foreground"> {late} past {late === 1 ? "its" : "their"} due date.</strong>}</>}
        </p>
      </header>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 2xl:grid-cols-3">
        {columns.filter((c) => c.status !== "cancelled" || c.orders.length > 0).map((column) => (
          <section key={column.status} aria-labelledby={`col-${column.status}`} className="grid content-start gap-3">
            <h2 id={`col-${column.status}`} className="flex items-baseline justify-between border-b-2 pb-1 text-2xl">{ORDER_LABEL[column.status]}<span className="text-base font-normal text-muted-foreground">{column.orders.length}</span></h2>
            {column.orders.length === 0 && <p className="text-sm text-muted-foreground">None.</p>}
            {(column.status === "delivered" ? column.orders.slice(0, 6) : column.orders).map((o) => (
              <article key={o.id} className={`sheet grid gap-3 p-4 ${o.late ? "ring-2 ring-magenta" : o.due_soon ? "ring-2 ring-yellow" : ""}`} aria-label={`${o.lead.name}, ${money(o.total)}`}>
                <div className="flex items-baseline justify-between gap-3">
                  <Link href={`/leads/${o.lead.id}#quotes`} className="truncate font-semibold text-primary underline-offset-4 hover:underline">{o.lead.name}</Link>
                  <span className="figure text-2xl">{money(o.total)}</span>
                </div>
                {o.late && <p className="flex items-center gap-2 text-sm font-semibold"><span className="size-2.5 rounded-full bg-magenta" aria-hidden />Late: due {day(o.due_on!)}</p>}
                {o.due_soon && <p className="flex items-center gap-2 text-sm font-semibold"><span className="size-2.5 rounded-full bg-yellow ring-1 ring-key/30" aria-hidden />Due {day(o.due_on!)}</p>}
                <OrderControls order={o} advance={o.advance} showDue={!o.late && !o.due_soon} />
              </article>
            ))}
            {column.status === "delivered" && column.orders.length > 6 && <p className="text-sm text-muted-foreground">And {column.orders.length - 6} more delivered.</p>}
          </section>
        ))}
      </div>
    </div>
  );
}
