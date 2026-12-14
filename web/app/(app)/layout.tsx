import { signOut } from "@/app/auth/actions";
import { Logo } from "@/components/app/logo";
import { Nav } from "@/components/app/nav";
import { RecordedProvider } from "@/components/app/recorded";
import { requireContext } from "@/lib/context";
import { isRecordedMode } from "@/lib/llm/recorded";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const { mode, user, business } = await requireContext();
  const recorded = isRecordedMode();
  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <aside className="flex flex-col gap-4 bg-sidebar p-4 text-sidebar-foreground md:sticky md:top-0 md:h-dvh md:w-60 md:shrink-0 md:gap-8 md:py-6">
        <Logo className="px-2 text-white" />
        <Nav />
        <div className="hidden px-3 text-sm md:mt-auto md:block">
          <p className="font-medium text-white">{business.name}</p>
          <p className="truncate">{user.name}</p>
          {mode === "live" && (
            <form action={signOut}>
              <button className="mt-3 underline underline-offset-4 hover:text-white">Sign out</button>
            </form>
          )}
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        {business.is_demo && (
          <p className="border-b border-yellow/50 bg-yellow/20 px-6 py-2 text-sm">
            <strong>Demo data.</strong> {business.name}&rsquo;s leads, orders and results are invented. Messages are never really sent.
            {mode === "demo" && " Changes reset when the app restarts."}
            {recorded && " No AI key is set, so AI text is played back from recorded runs and marked as recorded output."}
          </p>
        )}
        <main className="mx-auto max-w-7xl p-6 lg:p-10"><RecordedProvider value={recorded}>{children}</RecordedProvider></main>
      </div>
    </div>
  );
}
