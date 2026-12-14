import Link from "next/link";
import { ViewTransition } from "react";
import { signOut } from "@/app/auth/actions";
import { Logo } from "@/components/app/logo";
import { Rail, TabBar } from "@/components/app/nav";
import { PlaybackProvider } from "@/components/app/recorded";
import { requireContext } from "@/lib/context";
import { mailer } from "@/lib/email";
import { isKeyless } from "@/lib/llm/recorded";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const { mode, user, business } = await requireContext();
  const keyless = isKeyless();
  const signOutForm = mode === "live" && <form action={signOut}><button className="mt-2 underline underline-offset-4">Sign out</button></form>;
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[4.5rem_minmax(0,1fr)] lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="flex items-center justify-between gap-6 bg-sidebar px-4 py-3 text-sidebar-foreground md:sticky md:top-0 md:h-dvh md:flex-col md:items-stretch md:justify-start md:py-6 md:pr-0 md:pl-3 lg:pl-4">
        <Link href="/" aria-label="Catalyst front page" className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-key md:pl-1"><Logo mark /></Link>
        <div className="hidden md:block"><Rail /></div>
        <div className="truncate pr-1 text-right text-sm font-medium md:hidden">{business.name}</div>
        <div className="mt-auto hidden pl-3.5 text-sm lg:block">
          <p className="font-bold">{business.name}</p>
          <p className="truncate pr-3">{user.name}</p>
          {signOutForm}
        </div>
      </aside>
      <div className="min-w-0 pb-20 md:pb-0">
        {business.is_demo && (
          <aside aria-label="About this data" className="bg-tint px-4 py-2 text-sm text-muted-foreground sm:px-6 lg:px-10">
            <strong className="text-foreground">Demo data.</strong> {business.name}&rsquo;s leads, orders and results are invented, and nothing goes out unless you send it yourself.
            {keyless && " AI text is played back from recorded runs, because no AI key is set."}
            {mode === "demo" && <span className="max-sm:hidden"> Changes reset when the app restarts.</span>}
          </aside>
        )}
        <main className="mx-auto max-w-[84rem] px-4 py-8 sm:px-6 lg:px-10 lg:py-12">
          <PlaybackProvider value={{ sample: business.is_demo, keyless, email: !business.is_demo && mailer() !== null }}>
            <ViewTransition update={{ page: "page", default: "none" }} default="none"><div>{children}</div></ViewTransition>
          </PlaybackProvider>
        </main>
      </div>
      <TabBar footer={mode === "live" && <div className="mt-4 text-sm">{user.name}{signOutForm}</div>} />
    </div>
  );
}
