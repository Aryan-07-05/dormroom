import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseEnv } from "./env";

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const { supabaseUrl, supabaseAnonKey } = getSupabaseEnv();

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(
        cookiesToSet: { name: string; value: string; options?: CookieOptions }[]
      ) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;
  const isLobbyRoute = pathname.startsWith("/lobby");
  const isOnboardingRoute = pathname.startsWith("/onboarding");

  const redirectWithCookies = (targetPath: string) => {
    const url = request.nextUrl.clone();
    url.pathname = targetPath;
    url.search = "";
    const redirectResponse = NextResponse.redirect(url);
    supabaseResponse.cookies.getAll().forEach((cookie) => {
      redirectResponse.cookies.set(cookie.name, cookie.value, cookie);
    });
    return redirectResponse;
  };

  if (!user) {
    if (isLobbyRoute || isOnboardingRoute) {
      return redirectWithCookies("/");
    }
    return supabaseResponse;
  }

  // Fetch verification & onboarding status for authenticated users on guarded routes or landing page.
  if (isLobbyRoute || isOnboardingRoute || pathname === "/") {
    const { data: profile } = await supabase
      .from("profiles")
      .select("id, is_verified")
      .eq("id", user.id)
      .maybeSingle();

    if (isLobbyRoute) {
      if (!profile) {
        return redirectWithCookies("/onboarding");
      }
      if (!profile.is_verified) {
        return redirectWithCookies("/");
      }
      return supabaseResponse;
    }

    if (isOnboardingRoute) {
      if (profile?.is_verified) {
        return redirectWithCookies("/lobby");
      }
      if (profile && !profile.is_verified) {
        return redirectWithCookies("/pending-verification");
      }
      return supabaseResponse;
    }

    if (pathname === "/") {
      if (!profile) {
        return redirectWithCookies("/onboarding");
      }
      if (profile.is_verified) {
        return redirectWithCookies("/lobby");
      }
    }
  }

  return supabaseResponse;
}
