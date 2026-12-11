import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { inspectStudentDomain } from "@/lib/verify-student-domain";
import { OnboardingForm } from "@/components/onboarding/OnboardingForm";

export default async function OnboardingPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !user.email) {
    redirect("/");
  }

  const { data: existingProfile } = await supabase
    .from("profiles")
    .select("id, is_verified")
    .eq("id", user.id)
    .maybeSingle();

  if (existingProfile?.is_verified) {
    redirect("/lobby");
  }

  if (existingProfile && !existingProfile.is_verified) {
    redirect("/pending-verification");
  }

  const domainDetails = inspectStudentDomain(user.email);

  return (
    <OnboardingForm
      userId={user.id}
      email={user.email}
      detectedUniversityName={domainDetails.universityName}
      detectedDomain={domainDetails.domain}
      isGenericDomain={domainDetails.isGenericMatch}
      countryHint={domainDetails.countryHint}
    />
  );
}
