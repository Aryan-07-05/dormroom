import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { inspectStudentDomain } from "@/lib/verify-student-domain";
import type { AccountType } from "@/types/database";
import { OnboardingForm } from "@/components/onboarding/OnboardingForm";

interface OnboardingPageProps {
  searchParams: Promise<{ mode?: string }>;
}

export default async function OnboardingPage({
  searchParams,
}: OnboardingPageProps) {
  const params = await searchParams;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !user.email) {
    redirect("/");
  }

  const { data: existingProfile } = await supabase
    .from("profiles")
    .select("id, is_verified, account_type")
    .eq("id", user.id)
    .maybeSingle();

  if (
    existingProfile &&
    (existingProfile.is_verified || existingProfile.account_type === "OPEN_GUEST")
  ) {
    redirect("/lobby");
  }

  if (existingProfile && !existingProfile.is_verified) {
    redirect("/pending-verification");
  }

  const domainDetails = inspectStudentDomain(user.email);
  const accountType: AccountType =
    params.mode === "open_lounge" || !domainDetails.isValid
      ? "OPEN_GUEST"
      : "STUDENT";

  return (
    <OnboardingForm
      userId={user.id}
      email={user.email}
      accountType={accountType}
      detectedUniversityName={domainDetails.universityName}
      detectedDomain={domainDetails.domain}
      isGenericDomain={domainDetails.isGenericMatch}
      countryHint={domainDetails.countryHint}
    />
  );
}
