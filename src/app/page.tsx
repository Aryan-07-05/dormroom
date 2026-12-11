import { createClient } from "@/lib/supabase/server";
import { LandingGate } from "@/components/auth/LandingGate";

interface HomePageProps {
  searchParams: Promise<{ error?: string }>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const params = await searchParams;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  let pendingProfileUniversity: string | null = null;

  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("university_name, is_verified, account_type")
      .eq("id", user.id)
      .maybeSingle();

    if (profile && !profile.is_verified && profile.account_type !== "OPEN_GUEST") {
      pendingProfileUniversity = profile.university_name;
    }
  }

  const initialError =
    params.error === "verification_failed"
      ? "The verification link was invalid or expired. Please request a fresh OTP."
      : null;

  return (
    <LandingGate
      initialError={initialError}
      pendingProfileUniversity={pendingProfileUniversity}
    />
  );
}
