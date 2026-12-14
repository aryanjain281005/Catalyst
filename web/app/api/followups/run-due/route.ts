import { route } from "@/lib/api";
import { runDue } from "@/lib/services/followups";

/** Mock-sends every approved message whose time has come. */
export const POST = route(({ db }) => runDue(db));
