// Starts the app on sample data, ignoring any Supabase settings. Works on every OS.
import { spawn } from "node:child_process";

spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", ...process.argv.slice(2)], {
  stdio: "inherit",
  env: { ...process.env, APP_MODE: "demo" },
}).on("exit", (code) => process.exit(code ?? 0));
