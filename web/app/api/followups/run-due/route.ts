import { route } from "@/lib/api";
import { runDue } from "@/lib/services/followups";

/** Sends every approved message whose time has come. */
export const POST = route(({ db, business }) => runDue(db, business));
