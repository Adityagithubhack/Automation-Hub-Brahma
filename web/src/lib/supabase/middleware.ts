import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );

          response = NextResponse.next({
            request,
          });

          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;

  const isLoginPage = pathname === "/login";
  const isOnboardingPage = pathname === "/onboarding";

  // User is not logged in
  if (!user) {
    if (!isLoginPage) {
      return NextResponse.redirect(new URL("/login", request.url));
    }

    return response;
  }

  // User is already logged in
  if (isLoginPage) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  // Check whether the user's profile is complete
  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, username, age")
    .eq("id", user.id)
    .maybeSingle();

  const profileComplete =
    Boolean(profile?.full_name) &&
    Boolean(profile?.username) &&
    profile?.age !== null &&
    profile?.age !== undefined;

  // Logged-in user with incomplete profile
  if (!profileComplete && !isOnboardingPage) {
    return NextResponse.redirect(new URL("/onboarding", request.url));
  }

  // Logged-in user with complete profile shouldn't stay on onboarding
  if (profileComplete && isOnboardingPage) {
    return NextResponse.redirect(new URL("/", request.url));
  }


  const protectsRequiredProviders =
    pathname === "/api/youtube/growth" ||
    pathname.startsWith("/api/youtube/videos") ||
    (
      pathname.startsWith("/api/youtube/ai-studio/") &&
      pathname !==
        "/api/youtube/ai-studio/learning-cron"
    );

  if (protectsRequiredProviders) {
    const {
      data: providerCredentials,
      error: providerError,
    } = await supabase
      .from("ai_provider_credentials")
      .select(`
        provider,
        credential_type,
        status,
        expires_at
      `)
      .eq("user_id", user.id)
      .in("provider", ["groq", "pollinations"]);

    if (providerError) {
      console.error(
        "Provider access check failed:",
        providerError
      );

      return NextResponse.json(
        {
          error:
            "Unable to verify AI provider access.",
          code: "PROVIDER_CHECK_FAILED",
        },
        { status: 503 }
      );
    }

    const groq = providerCredentials?.find(
      (item) => item.provider === "groq"
    );

    const pollinations =
      providerCredentials?.find(
        (item) => item.provider === "pollinations"
      );

    const groqConnected =
      groq?.credential_type === "api_key" &&
      groq.status === "connected";

    const pollinationsExpired =
      Boolean(pollinations?.expires_at) &&
      new Date(
        pollinations?.expires_at as string
      ).getTime() <= Date.now();

    const pollinationsConnected =
      pollinations?.credential_type ===
        "oauth_token" &&
      pollinations.status === "connected" &&
      !pollinationsExpired;

    if (!groqConnected || !pollinationsConnected) {
      const missing: string[] = [];

      if (!groqConnected) {
        missing.push("groq");
      }

      if (!pollinationsConnected) {
        missing.push("pollinations");
      }

      return NextResponse.json(
        {
          error:
            "Connect your personal Groq key and Pollinations account to use this feature.",
          code: "CORE_PROVIDERS_REQUIRED",
          missing,
        },
        { status: 423 }
      );
    }
  }
  return response;
}
