import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { EnquiryForm } from "@/components/public/enquiry-form";
import { publicShop } from "@/lib/public-shop";
import { REFERRAL_CODE } from "@/lib/services/after-sale";
import { FOUND, OTHER_PRODUCT } from "@/lib/services/enquiry";
import { indiaDay } from "@/lib/time";

const BUYERS = [
  { value: "individual", text: "Me or a friend" }, { value: "student_club", text: "A student club" },
  { value: "business", text: "A business" }, { value: "event_organiser", text: "An event" },
];

export async function generateMetadata({ params }: PageProps<"/f/[slug]">): Promise<Metadata> {
  await connection();
  const shop = await publicShop((await params).slug);
  return { title: { absolute: shop ? `${shop.business.name}: tell us what you need` : "Form not found" } };
}

/** The shop's public enquiry form. Anyone with the link can open it. */
export default async function FormPage({ params, searchParams }: PageProps<"/f/[slug]">) {
  await connection();
  const { slug } = await params;
  const { c, r } = await searchParams;
  const shop = await publicShop(slug);
  if (!shop) notFound();
  const { business } = shop;
  const code = typeof c === "string" && /^[a-z0-9]{2,12}$/i.test(c) ? c.toUpperCase() : undefined;
  const referral = typeof r === "string" && REFERRAL_CODE.test(r.toUpperCase()) ? r.toUpperCase() : undefined;
  return (
    <main className="min-h-dvh lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <header className="relative isolate overflow-hidden bg-yellow px-5 py-8 text-key sm:px-10 lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:justify-between lg:p-14">
        <span className="halftone absolute right-0 bottom-0 -z-10 aspect-square h-[85%] text-[#ffb800] lg:h-[60%]" aria-hidden />
        <p className="text-xl font-bold">{business.name}{business.city && <span className="font-normal">, {business.city}</span>}</p>
        <h1 className="mt-6 text-[clamp(3.25rem,2rem+6vw,8rem)] leading-[0.84]">Tell us what you need</h1>
        <p className="mt-5 max-w-sm text-lg leading-snug">It takes a minute. We&rsquo;ll get back to you ourselves.</p>
      </header>
      <div className="mx-auto w-full max-w-2xl px-5 py-10 sm:px-10 lg:py-14">
        {business.is_demo && <p className="mb-6 rounded-lg bg-accent px-4 py-3 text-sm text-accent-foreground"><strong>This is a sample shop.</strong> Please don&rsquo;t enter real contact details.</p>}
        <EnquiryForm slug={slug} code={code} referral={referral} shop={business.name} products={business.products} today={indiaDay(new Date())} found={FOUND} buyers={BUYERS} other={OTHER_PRODUCT} />
      </div>
    </main>
  );
}
