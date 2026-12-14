import type { Metadata } from "next";
import { ProfileForm } from "@/components/app/profile-form";
import { requireContext } from "@/lib/context";

export const metadata: Metadata = { title: "Business profile" };

export default async function ProfilePage() {
  const { business } = await requireContext();
  return (
    <div className="max-w-3xl">
      <h1 className="text-4xl">Business profile</h1>
      <p className="mt-2 mb-8 text-muted-foreground">Everything the AI writes for you starts from these answers.</p>
      <ProfileForm business={business} submitLabel="Save changes" />
    </div>
  );
}
