import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { renderSVG } from "uqr";
import { QuoteAnswer } from "@/components/public/quote-answer";
import { isDemoMode } from "@/lib/env";
import { money } from "@/lib/format";
import { allowQuoteView } from "@/lib/limits";
import { viewQuote } from "@/lib/public-quote";
import type { PublicQuote } from "@/lib/quote-view";
import { upiLink } from "@/lib/upi";

export const metadata: Metadata = { title: { absolute: "Your quote" }, robots: { index: false, follow: false } };

const date = (d: string, hindi: boolean) => new Intl.DateTimeFormat(hindi ? "hi-IN" : "en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(d));

/** Labels for customers who read Hindi, and for everyone else. Hinglish readers get English. */
const WORDS = {
  en: {
    title: (n: string) => `Your quote, ${n}`, item: "Item", qty: "Qty", amount: "Amount", discount: "Discount", total: "Total",
    valid: (d: string) => `Valid until ${d}.`, needed: (d: string) => `Ready for ${d}.`, advance: (pct: number, a: string) => `Pay ${a} (${pct}%) in advance to start.`,
    pay: (a: string) => `Pay ${a} by UPI`, scan: "Or scan with any UPI app", upi: "UPI ID", after: (s: string) => `After paying, send the screenshot to ${s} on WhatsApp. They confirm every payment themselves.`,
    card: "Pay by card or UPI", yes: "Accept the quote", no: "Not now", sure: "Yes, decline it", error: "Your answer wasn't saved. Please try again.",
    accepted: (s: string) => `You accepted this quote. ${s} starts once the advance is in.`, declined: (s: string) => `You declined this quote. Write to ${s} if you change your mind.`,
    expired: (s: string) => `This quote has expired. Ask ${s} for a new one.`, paid: (p: string, t: string) => `${p} of ${t} paid.`, sample: "This is a sample shop. The UPI ID isn't real, so nothing can be paid.",
  },
  hi: {
    title: (n: string) => `${n} जी, आपका कोटेशन`, item: "सामान", qty: "संख्या", amount: "रकम", discount: "छूट", total: "कुल",
    valid: (d: string) => `${d} तक मान्य।`, needed: (d: string) => `${d} तक तैयार।`, advance: (pct: number, a: string) => `शुरू करने के लिए ${a} (${pct}%) एडवांस दीजिए।`,
    pay: (a: string) => `UPI से ${a} भेजें`, scan: "या किसी भी UPI ऐप से स्कैन करें", upi: "UPI ID", after: (s: string) => `भुगतान के बाद स्क्रीनशॉट WhatsApp पर ${s} को भेजें। वे हर भुगतान खुद पक्का करते हैं।`,
    card: "कार्ड या UPI से भुगतान", yes: "कोटेशन मंज़ूर करें", no: "अभी नहीं", sure: "हाँ, मना करें", error: "आपका जवाब सेव नहीं हुआ। फिर से कोशिश करें।",
    accepted: (s: string) => `आपने यह कोटेशन मंज़ूर किया। एडवांस मिलते ही ${s} काम शुरू करेंगे।`, declined: (s: string) => `आपने यह कोटेशन मना किया। मन बदले तो ${s} को लिखें।`,
    expired: (s: string) => `यह कोटेशन पुराना हो गया है। ${s} से नया मांगें।`, paid: (p: string, t: string) => `${t} में से ${p} दिए जा चुके हैं।`, sample: "यह एक नमूना दुकान है। UPI ID असली नहीं है, इसलिए भुगतान नहीं होगा।",
  },
};

function Payment({ q, w, hindi }: { q: PublicQuote; w: (typeof WORDS)["en"]; hindi: boolean }) {
  const due = q.paid === 0 ? q.advance : 0;
  const link = q.upi_id ? upiLink({ vpa: q.upi_id, name: q.shop, amount: due, note: `Quote ${q.short_id}` }) : null;
  if (!link && !q.payment_link_url) return null;
  const qr = link && `data:image/svg+xml,${encodeURIComponent(renderSVG(link, { border: 2, blackColor: "#15103d", whiteColor: "#ffffff" }))}`;
  return (
    <section aria-label={w.pay(money(due))} className="grid gap-4 rounded-xl bg-yellow p-5 text-key sm:p-6">
      <p className="text-lg font-semibold">{w.advance(q.advance_pct, money(q.advance))}</p>
      {link && (
        <div className="flex flex-wrap items-center gap-5">
          <div className="grid gap-3">
            <a href={link} className="inline-flex h-12 items-center justify-center rounded-lg bg-key px-5 text-lg font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-key focus-visible:ring-offset-2">{w.pay(money(due))}</a>
            <p className="text-sm">{w.upi}: <span className="font-semibold" lang="en">{q.upi_id}</span></p>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element -- made here, so there is nothing to optimise */}
          <img src={qr!} alt={w.scan} className="size-36 rounded-lg bg-white" />
        </div>
      )}
      {q.payment_link_url && <a href={q.payment_link_url} className="font-semibold underline underline-offset-4" lang={hindi ? "en" : undefined}>{w.card}</a>}
      <p className="text-sm">{w.after(q.shop)}</p>
    </section>
  );
}

/** What a customer sees from the quote link. It works without an account, on a phone first. */
export default async function QuotePage({ params }: PageProps<"/q/[token]">) {
  await connection();
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  if (!allowQuoteView(ip)) return <main className="mx-auto max-w-xl px-5 py-16"><h1 className="text-4xl">Please wait a few minutes</h1><p className="mt-3">This page was opened many times from your network.</p></main>;
  const { token } = await params;
  const q = await viewQuote(token);
  if (!q) notFound();
  const hindi = q.language === "hindi";
  const w = WORDS[hindi ? "hi" : "en"];
  const open = q.status === "sent" || q.status === "viewed";
  return (
    <main lang={hindi ? "hi" : "en"} className="mx-auto grid max-w-2xl gap-8 px-5 py-10 sm:px-8 sm:py-14">
      <header>
        <p className="text-xl font-bold" lang="en">{q.shop}</p>
        <h1 className="mt-3 text-[clamp(2.75rem,2rem+4vw,4.5rem)] leading-[0.9]">{w.title(q.customer)}</h1>
        <p className="mt-3 text-muted-foreground">{open && w.valid(date(q.valid_until, hindi))} {q.needed_by && w.needed(date(q.needed_by, hindi))} <span lang="en">#{q.short_id}</span></p>
      </header>
      {isDemoMode() && <p className="rounded-lg bg-accent px-4 py-3 text-sm text-accent-foreground">{w.sample}</p>}
      <div>
        <table className="w-full tabular-nums">
          <thead><tr className="border-b-2 text-left text-sm"><th className="py-2 font-semibold">{w.item}</th><th className="py-2 text-right font-semibold">{w.amount}</th></tr></thead>
          <tbody className="divide-y">
            {q.items.map((i, n) => (
              <tr key={n}><td className="py-3 pr-3"><span lang="en">{i.description}</span><span className="block text-sm text-muted-foreground">{w.qty} {i.qty} × {money(i.unit_price)}</span></td><td className="py-3 text-right align-top">{money(i.line_total)}</td></tr>
            ))}
          </tbody>
        </table>
        <dl className="grid grid-cols-[1fr_auto] gap-x-6 border-t-2 pt-3 tabular-nums">
          {q.discount > 0 && <><dt>{w.discount}</dt><dd className="text-right">&minus;{money(q.discount)}</dd></>}
          <dt className="self-baseline text-xl font-semibold">{w.total}</dt><dd className="text-right text-2xl font-bold">{money(q.total)}</dd>
        </dl>
      </div>
      {q.notes && <p className="whitespace-pre-line" lang="en">{q.notes}</p>}
      {q.status === "accepted" && <p className="text-lg font-semibold">{w.accepted(q.shop)} {q.paid > 0 && w.paid(money(q.paid), money(q.total))}</p>}
      {q.status === "declined" && <p className="text-lg">{w.declined(q.shop)}</p>}
      {q.status === "expired" && <p className="text-lg">{w.expired(q.shop)}</p>}
      {(open || (q.status === "accepted" && q.paid === 0)) && <Payment q={q} w={w} hindi={hindi} />}
      {open && <QuoteAnswer token={token} words={{ yes: w.yes, no: w.no, sure: w.sure, error: w.error }} />}
    </main>
  );
}
