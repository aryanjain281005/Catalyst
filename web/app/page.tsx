import Link from "next/link";
import { Logo } from "@/components/app/logo";
import { Poster } from "@/components/app/poster";
import { Mixer } from "@/components/landing/mixer";

const STEPS = [
  { name: "Capture", text: "Add a lead by hand or bring in a whole CSV. Duplicates and bad rows are caught.", ink: "bg-cyan text-key" },
  { name: "Score", text: "A trained model rates fit, recent activity rates engagement, and every score shows its reasons.", ink: "bg-[#2e6fd8] text-white" },
  { name: "Follow up", text: "AI drafts WhatsApp, email and LinkedIn messages from the lead’s own history. You approve.", ink: "bg-overprint text-white" },
  { name: "Campaign", text: "Five agents plan, research, write, review and brief the posters. The reviewer can send work back.", ink: "bg-[#8a1a94] text-white" },
  { name: "Content", text: "Posts, emails, blogs and ads in your brand voice, always as drafts first.", ink: "bg-magenta text-white" },
  { name: "Calendar", text: "Approved posts land on a calendar you can drag, at times your own results support.", ink: "bg-[#ff7a2f] text-key" },
  { name: "Learn", text: "The dashboard shows what earned money, and points at the next lead to call.", ink: "bg-yellow text-key" },
];
const ASKS = ["Who should I contact first today?", "Write follow-ups for my two hottest quiet leads", "Which campaign made the most money?"];
const solid = "inline-flex h-14 items-center rounded-lg bg-key px-7 text-lg font-bold text-white transition-colors outline-none hover:bg-overprint focus-visible:ring-3 focus-visible:ring-key focus-visible:ring-offset-3";

export default function Home() {
  return (
    <main>
      <section className="relative isolate overflow-hidden bg-yellow text-key">
        <span className="halftone absolute right-0 bottom-0 -z-10 aspect-square h-[70%] text-[#ffb800]" aria-hidden />
        <div className="mx-auto max-w-[90rem] px-4 pb-14 sm:px-8 lg:px-12 lg:pb-20">
          <header className="flex items-center justify-between gap-4 py-5">
            <Logo />
            <Link href="/dashboard" className="font-bold underline-offset-4 outline-none hover:underline focus-visible:underline">Open the app</Link>
          </header>
          <div className="mt-8 grid grid-cols-1 items-center gap-12 lg:mt-12 lg:grid-cols-[1.1fr_1fr] lg:gap-16">
            <div>
              <h1 className="text-[clamp(3.75rem,1.6rem+8.6vw,9.75rem)] leading-[0.82]">Know who to call first</h1>
              <p className="mt-8 max-w-lg text-xl leading-snug">Catalyst scores every lead, writes the follow-up, builds the campaign and shows what earned money. Made for small businesses without a marketing team.</p>
              <div className="mt-8"><Link href="/dashboard" className={solid}>Open the dashboard</Link></div>
            </div>
            <Mixer />
          </div>
        </div>
      </section>

      <section aria-labelledby="steps" className="mx-auto max-w-[90rem] px-4 py-20 sm:px-8 lg:px-12 lg:py-28">
        <h2 id="steps" className="max-w-4xl text-[clamp(2.75rem,1.8rem+4vw,6rem)] leading-[0.88]">One loop, from first hello to paid order</h2>
        <p className="mt-6 max-w-xl text-lg">A catalyst speeds up a reaction without taking it over. AI does the legwork at every step, and you make every decision.</p>
        <ol className="mt-12 grid grid-cols-1 overflow-hidden rounded-lg sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s) => (
            <li key={s.name} className={`flex flex-col justify-between gap-12 p-6 last:sm:max-lg:col-span-2 last:lg:col-span-2 lg:min-h-72 ${s.ink}`}>
              <h3 className="text-5xl leading-[0.9] xl:text-6xl">{s.name}</h3>
              <p className="max-w-sm text-pretty">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="copilot" className="mx-auto grid max-w-[90rem] grid-cols-1 gap-10 px-4 pb-20 sm:px-8 lg:grid-cols-[1fr_1.3fr] lg:gap-16 lg:px-12 lg:pb-28">
        <div>
          <h2 id="copilot" className="text-[clamp(2.75rem,1.8rem+3vw,5rem)] leading-[0.88]">Or just ask the Copilot</h2>
          <p className="mt-6 max-w-md text-lg">It looks things up in your own records, shows each step it took, and prepares drafts. It can&rsquo;t approve, send or launch anything. Only you can.</p>
        </div>
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {ASKS.map((ask, i) => (
            <li key={ask} className="first:sm:col-span-2">
              <Link href="/copilot" className="group block h-full rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-offset-2">
                <Poster seed={3 - i} className="h-full min-h-44 rounded-lg p-6 transition-transform duration-300 ease-(--ease) group-hover:-translate-y-1"><span className="block max-w-[85%] text-4xl leading-[0.95] font-extrabold [font-stretch:64%]">{ask}</span></Poster>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <footer className="bg-key text-white">
        <div className="mx-auto flex max-w-[90rem] flex-wrap items-center justify-between gap-6 px-4 py-10 sm:px-8 lg:px-12">
          <Logo />
          <p className="max-w-xl text-sm text-white/80">The sample shop, IMPOSTER, uses invented leads and results. Nothing is sent or posted unless you do it yourself.</p>
        </div>
      </footer>
    </main>
  );
}
