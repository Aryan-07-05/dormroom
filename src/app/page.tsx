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
  let restrictedNotice: string | null = null;

  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("university_name, is_verified, account_type, is_banned, suspended_until")
      .eq("id", user.id)
      .maybeSingle();

    if (profile?.is_banned) {
      restrictedNotice = "This account has been permanently restricted by moderation.";
    } else if (
      profile?.suspended_until &&
      Date.parse(profile.suspended_until) > Date.now()
    ) {
      restrictedNotice = `This account is suspended until ${new Date(
        profile.suspended_until
      ).toLocaleString()}.`;
    } else if (
      profile &&
      !profile.is_verified &&
      profile.account_type !== "OPEN_GUEST"
    ) {
      pendingProfileUniversity = profile.university_name;
    }
  }

  const initialError =
    params.error === "verification_failed"
      ? "The verification link was invalid or expired. Please request a fresh OTP."
      : params.error === "account_restricted"
      ? "Access restricted: your account is currently banned or suspended."
      : null;

  return (
    <LandingGate
      initialError={initialError}
      pendingProfileUniversity={pendingProfileUniversity}
      restrictedNotice={restrictedNotice}
    />
  );
}
