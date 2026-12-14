/** Demo mode is chosen explicitly, or used when Supabase is not configured. */
export const isDemoMode = () =>
  process.env.APP_MODE === "demo" || !process.env.SUPABASE_URL || !process.env.SUPABASE_PUBLISHABLE_KEY;
