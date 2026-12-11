import { createClient } from "@/lib/supabase/server";
import { PendingStatusCard } from "@/components/auth/PendingStatusCard";

export default async function PendingVerificationPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let serverProfile: {
    universityName: string;
    city: string;
    country: string;
    email: string | null;
  } | null = null;

  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("university_name, city, country, email")
      .eq("id", user.id)
      .maybeSingle();

    if (profile) {
      serverProfile = {
        universityName: profile.university_name,
        city: profile.city,
        country: profile.country,
        email: profile.email,
      };
    }
  }

  return <PendingStatusCard serverProfile={serverProfile} />;
}
