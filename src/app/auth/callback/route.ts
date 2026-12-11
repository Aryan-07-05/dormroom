import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const mode = searchParams.get("mode");

  const supabase = await createClient();

  let authError = false;

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      authError = true;
    }
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });
    if (error) {
      authError = true;
    }
  } else {
    authError = true;
  }

  if (authError) {
    return NextResponse.redirect(`${origin}/?error=verification_failed`);
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.redirect(`${origin}/`);
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, is_verified, account_type")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile) {
    const onboardingTarget =
      mode === "open_lounge"
        ? `${origin}/onboarding?mode=open_lounge`
        : `${origin}/onboarding`;
    return NextResponse.redirect(onboardingTarget);
  }

  if (profile.is_verified || profile.account_type === "OPEN_GUEST") {
    return NextResponse.redirect(`${origin}/lobby`);
  }

  return NextResponse.redirect(`${origin}/pending-verification`);
}
