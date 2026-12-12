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
  const isLobbyRoute =
    pathname.startsWith("/lobby") ||
    pathname.startsWith("/lounges") ||
    pathname.startsWith("/chat") ||
    pathname.startsWith("/events") ||
    pathname.startsWith("/profile");
  const isOnboardingRoute = pathname.startsWith("/onboarding");
  const isAdminRoute = pathname.startsWith("/admin");

  const redirectWithCookies = (targetPath: string, errorCode?: string) => {
    const url = request.nextUrl.clone();
    url.pathname = targetPath;
    url.search = errorCode ? `?error=${encodeURIComponent(errorCode)}` : "";
    const redirectResponse = NextResponse.redirect(url);
    supabaseResponse.cookies.getAll().forEach((cookie) => {
      redirectResponse.cookies.set(cookie.name, cookie.value, cookie);
    });
    return redirectResponse;
  };

  if (!user) {
    if (isLobbyRoute || isOnboardingRoute || isAdminRoute) {
      return redirectWithCookies("/");
    }
    return supabaseResponse;
  }

  // Fetch verification, onboarding & moderation status for authenticated users on guarded routes.
  if (isLobbyRoute || isOnboardingRoute || isAdminRoute || pathname === "/") {
    const { data: profile } = await supabase
      .from("profiles")
      .select("id, is_verified, account_type, role, is_banned, suspended_until")
      .eq("id", user.id)
      .maybeSingle();

    const isRestricted = Boolean(
      profile?.is_banned ||
        (profile?.suspended_until &&
          Date.parse(profile.suspended_until) > Date.now())
    );

    if (isRestricted) {
      if (isLobbyRoute || isOnboardingRoute || isAdminRoute) {
        return redirectWithCookies("/", "account_restricted");
      }
      return supabaseResponse;
    }

    const hasLobbyAccess = Boolean(
      profile && (profile.is_verified || profile.account_type === "OPEN_GUEST")
    );

    if (isAdminRoute) {
      if (!profile || profile.role !== "ADMIN") {
        return redirectWithCookies("/lobby");
      }
      return supabaseResponse;
    }

    if (isLobbyRoute) {
      if (!profile) {
        return redirectWithCookies("/onboarding");
      }
      if (!hasLobbyAccess) {
        return redirectWithCookies("/");
      }
      return supabaseResponse;
    }

    if (isOnboardingRoute) {
      if (hasLobbyAccess) {
        return redirectWithCookies("/lobby");
      }
      if (profile && !hasLobbyAccess) {
        return redirectWithCookies("/pending-verification");
      }
      return supabaseResponse;
    }

    if (pathname === "/") {
      if (!profile) {
        return redirectWithCookies("/onboarding");
      }
      if (hasLobbyAccess) {
        return redirectWithCookies("/lobby");
      }
    }
  }

  return supabaseResponse;
}
