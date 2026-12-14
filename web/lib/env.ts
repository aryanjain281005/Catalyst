/** Demo mode is always chosen on purpose, so a missing setting can never show sample data on a real site. */
export const isDemoMode = () => process.env.APP_MODE === "demo";

const MISSING =
  "Catalyst needs SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY. Add them to web/.env.local, or to your host's settings. To try the app on sample data instead, run `npm run demo`.";

export function supabaseEnv() {
  const { SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: key } = process.env;
  if (!url || !key) throw new Error(MISSING);
  return { url, key };
}

/** Run once when the server starts, so a wrong setup is plain at once and not on someone's first click. */
export function checkEnv() {
  if (!isDemoMode()) supabaseEnv();
}
