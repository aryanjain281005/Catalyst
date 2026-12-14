import type { Metadata } from "next";
import { FitLearning } from "@/components/app/fit-learning";
import { ProfileForm } from "@/components/app/profile-form";
import { requireContext } from "@/lib/context";
import { fitOverview } from "@/lib/services/fit-model";

export const metadata: Metadata = { title: "Business profile" };

export default async function ProfilePage() {
  const { db, business } = await requireContext();
  const overview = await fitOverview(db);
  return (
    <div className="max-w-3xl">
      <h1>Business profile</h1>
      <p className="mt-2 mb-8 text-muted-foreground">Everything the AI writes for you starts from these answers.</p>
      <ProfileForm business={business} submitLabel="Save changes" />
      <div className="mt-16"><FitLearning overview={overview} sample={business.is_demo} /></div>
    </div>
  );
}
