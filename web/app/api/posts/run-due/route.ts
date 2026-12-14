import { route } from "@/lib/api";
import { postDue } from "@/lib/services/posts";

/** Mock-posts every approved post whose time has come. */
export const POST = route(({ db }) => postDue(db));
