import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isDemoMode, supabaseEnv } from "@/lib/env";

const PUBLIC = ["/login", "/auth", "/f/", "/q/", "/sw.js", "/manifest.webmanifest"];

/**
 * Refreshes the session cookie and sends signed-out visitors to the login page.
 * This is a convenience, not the security boundary: requireContext() checks the
 * user again, and the database enforces row level security.
 */
export async function proxy(request: NextRequest) {
  if (isDemoMode()) return NextResponse.next();

  // Supabase sends confirmation links to the site root unless the callback URL
  // is on the project's allow list. Pass the code on either way.
  const { pathname, searchParams } = request.nextUrl;
  if (pathname === "/" && searchParams.has("code")) {
    const callback = new URL("/auth/callback", request.url);
    callback.searchParams.set("code", searchParams.get("code")!);
    return NextResponse.redirect(callback);
  }

  let response = NextResponse.next({ request });
  const { url, key } = supabaseEnv();
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(list, headers) {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value));
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  if (!data && pathname !== "/" && !PUBLIC.some((p) => pathname.startsWith(p)) && !pathname.startsWith("/api/")) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|webp)$).*)"],
};
