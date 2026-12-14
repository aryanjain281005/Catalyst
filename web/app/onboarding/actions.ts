"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/context";
import { businessSchema, createSampleBusiness, saveBusiness, type BusinessForm } from "@/lib/services/business";

export type SaveResult = { ok: true } | { ok: false; errors: Record<string, string> };

async function session() {
  return (await getSession()) ?? redirect("/login");
}

export async function saveProfile(input: BusinessForm): Promise<SaveResult> {
  const { store } = await session();
  const parsed = businessSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, errors: Object.fromEntries(parsed.error.issues.map((i) => [i.path.join("."), i.message]).reverse()) };
  }
  await saveBusiness(store, parsed.data);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function loadSample(): Promise<{ error: string } | void> {
  const { store } = await session();
  try {
    await createSampleBusiness(store);
  } catch (error) {
    console.error("Loading the sample business failed", error);
    return { error: "The sample business could not be loaded. Nothing was saved, so you can try again." };
  }
  redirect("/dashboard");
}
