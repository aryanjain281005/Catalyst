import { route } from "@/lib/api";
import { getAnalytics } from "@/lib/services/analytics";

export const GET = route(({ db }) => getAnalytics(db));
