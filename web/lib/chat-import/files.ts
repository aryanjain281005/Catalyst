import { strFromU8, unzipSync } from "fflate";

export const MAX_UPLOAD = 10 * 1024 * 1024;
const MAX_ENTRIES = 5_000;
const MAX_CHATS = 50;
/** What the text inside a zip may grow to. */
const MAX_TEXT = 20 * 1024 * 1024;

/** One chat's text, with the name the contact was saved under when the file says so. */
export type ChatFile = { file: string; title: string | null; text: string; notes: string[] };
export type BadFile = { file: string; message: string };

const NAMED = /^WhatsApp Chat (?:with|-) (.+)$/i;
/** "WhatsApp Chat with Riya (1).txt" is Riya. Phones add the number when a file is there twice. */
export const titleOf = (file: string) => {
  const name = file.split(/[\\/]/).at(-1)!.normalize("NFC").replace(/\.(txt|zip)$/i, "").replace(/\s*\(\d{1,3}\)$/, "").trim();
  return NAMED.exec(name)?.[1].trim() || null;
};

const text = (bytes: Uint8Array) => new TextDecoder("utf-8").decode(bytes);
const base = (path: string) => path.split("/").at(-1)!;

/** Reads a .txt export, or the chats inside a .zip. Photos and other files in a zip are never unpacked. */
export function readChatFile(file: string, bytes: Uint8Array): ChatFile[] | BadFile {
  if (bytes.length === 0) return { file, message: "This file is empty." };
  if (bytes.length > MAX_UPLOAD) return { file, message: "This file is over 10 MB. Export the chat again and choose Without media." };
  const zipped = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (!zipped) {
    if (!/\.txt$/i.test(file)) return { file, message: "Choose the .txt or .zip file that WhatsApp makes when you export a chat." };
    if (bytes.subarray(0, 1000).includes(0)) return { file, message: "This isn't a text file. Export the chat from WhatsApp again." };
    return [{ file, title: titleOf(file), text: text(bytes), notes: [] }];
  }
  let count = 0, size = 0, media = 0;
  const problem = (message: string) => { throw new Error(message, { cause: "ours" }); };
  try {
    const found = unzipSync(bytes, {
      filter: ({ name, originalSize }) => {
        if (++count > MAX_ENTRIES) problem("This zip has too many files in it. Export the chat again and choose Without media.");
        if (name.endsWith("/") || name.startsWith("__MACOSX/")) return false;
        if (!/\.txt$/i.test(name)) { media++; return false; }
        if ((size += originalSize) > MAX_TEXT) problem("The chats in this zip are too large. Import fewer at a time.");
        return true;
      },
    });
    const names = Object.keys(found);
    if (names.length === 0) return { file, message: media ? "This zip has only photos or other files, and no chat. Export the chat again and choose Without media." : "There is no chat in this zip." };
    // A customer may have sent a text file too. The chat itself has one of two names.
    const chats = names.filter((n) => /^_chat\.txt$/i.test(base(n)) || NAMED.test(base(n)));
    const use = chats.length ? chats : names;
    if (use.length > MAX_CHATS) return { file, message: `This zip has ${use.length} chats. Import up to ${MAX_CHATS} at a time.` };
    const left = media + names.length - use.length;
    const notes = left ? [`${left} ${left === 1 ? "photo or other file was" : "photos and other files were"} left out. Only the text is imported.`] : [];
    return use.map((name) => ({ file: use.length > 1 ? `${file}: ${base(name)}` : file, title: titleOf(base(name)) ?? titleOf(file), text: strFromU8(found[name]), notes }));
  } catch (error) {
    return { file, message: error instanceof Error && error.cause === "ours" ? error.message : "This zip can't be opened. It may be damaged, so export the chat again." };
  }
}
