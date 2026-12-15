import type { Metadata } from "next";
import { FormLink } from "@/components/app/form-link";
import { FitLearning } from "@/components/app/fit-learning";
import { ProfileForm } from "@/components/app/profile-form";
import { SavedAnswers } from "@/components/app/saved-answers";
import { requireContext } from "@/lib/context";
import { formsOpen } from "@/lib/public-shop";
import { answerBook } from "@/lib/services/business-facts";
import { fitOverview } from "@/lib/services/fit-model";
import { siteUrl } from "@/lib/site";

export const metadata: Metadata = { title: "Business profile" };

export default async function ProfilePage() {
  const { db, business } = await requireContext();
  const [overview, book] = await Promise.all([fitOverview(db), answerBook(db)]);
  return (
    <div className="max-w-3xl">
      <h1>Business profile</h1>
      <p className="mt-2 mb-8 text-muted-foreground">Everything the AI writes for you starts from these answers.</p>
      <ProfileForm business={business} submitLabel="Save changes" />
      <SavedAnswers {...book} />
      <section aria-labelledby="form" className="mt-16">
        <h2 id="form" className="text-3xl">Your enquiry form</h2>
        <p className="mt-2 max-w-prose text-muted-foreground">Anyone with this link can ask you for a quote. They land in Leads with a score. Each campaign has its own link, so you can see where people came from.</p>
        <FormLink url={`${await siteUrl()}/f/${business.public_slug}`} name={business.public_slug} open={formsOpen()} />
      </section>
      <div className="mt-16"><FitLearning overview={overview} sample={business.is_demo} /></div>
    </div>
  );
}
