import { route } from "@/lib/api";
import { MAX_UPLOAD } from "@/lib/chat-import/files";
import { Refused } from "@/lib/errors";
import { importChats, importOptions, listImports } from "@/lib/services/conversations";

export const maxDuration = 60;

const MAX_FILES = 50;

export const GET = route(({ db }) => listImports(db));

/** Takes the files and the choices as a form. "preview" changes nothing. */
export const POST = route(async ({ db, business }, request) => {
  const tooBig = "These files are over 10 MB together. Export chats without media, or import fewer at a time.";
  if (Number(request.headers.get("content-length") ?? 0) > MAX_UPLOAD * 1.05) throw new Refused(tooBig);
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw new Refused("The files didn't arrive. Choose them again.");
  }
  const files = form.getAll("files").filter((f): f is File => typeof f !== "string");
  if (files.length === 0) throw new Refused("Choose at least one chat file.");
  if (files.length > MAX_FILES) throw new Refused(`Import up to ${MAX_FILES} files at a time.`);
  if (files.reduce((sum, f) => sum + f.size, 0) > MAX_UPLOAD) throw new Refused(tooBig);
  const options = importOptions.parse(JSON.parse(String(form.get("options") ?? "{}")));
  return importChats(db, business, await Promise.all(files.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }))), options);
});
