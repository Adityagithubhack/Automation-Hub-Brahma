import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({
    request,
  });

  // Without Supabase env vars there is no session to refresh or protect;
  // let public pages render instead of crashing (fresh clone / CI).
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  ) {
    return response;
  }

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

  // Password recovery must return JSON to logged-out users, not redirect to /login.
  // The learning cron has no user session either: it authenticates itself
  // with CRON_SECRET inside the route, so it must reach the route.
  if (
    pathname === "/api/auth/forgot-password" ||
    pathname === "/api/auth/verify-recovery-otp" ||
    pathname === "/api/youtube/ai-studio/learning-cron"
  ) {
    return response;
  }

  const isApiPath = pathname.startsWith("/api/");
  // OAuth connect/callback endpoints are browser navigations, so the page
  // redirects below are the right UX there; every other API route must
  // answer JSON, never an HTML redirect a fetch() caller cannot parse.
  const isApiNavigation = pathname.startsWith("/api/connect/");

  const isLoginPage = pathname === "/login";
  const isOnboardingPage = pathname === "/onboarding";
  const isPasswordRecoveryPage = pathname === "/account/update-password";
  const isPublicAuthPath =
    pathname === "/" ||
    pathname === "/auth/callback" ||
    pathname === "/api/auth/sign-in" ||
    pathname === "/forgot-password" ||
    pathname === "/privacy" ||
    pathname === "/terms";

  // User is not logged in
  if (!user) {
    if (isApiPath && !isApiNavigation && !isPublicAuthPath) {
      return NextResponse.json(
        { error: "Authentication required.", code: "UNAUTHENTICATED" },
        { status: 401 }
      );
    }
    if (!isLoginPage && !isPublicAuthPath) {
      return NextResponse.redirect(new URL("/login", request.url));
    }

    return response;
  }

  // User is already logged in
  if (isLoginPage) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  // A completion marker is not enough on its own. Older accounts may have
  // been backfilled before Brahma required a name, username and age. Validate
  // the actual profile so every incomplete account is repaired exactly once.
  const [{ data: onboardingState }, { data: profile }] = await Promise.all([
    supabase
      .from("brahma_account_onboarding")
      .select("completed_at")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("full_name,username,age")
      .eq("id", user.id)
      .maybeSingle(),
  ]);

  const fullName =
    typeof profile?.full_name === "string"
      ? profile.full_name.trim()
      : "";
  const username =
    typeof profile?.username === "string"
      ? profile.username.trim().toLowerCase()
      : "";
  const age = Number(profile?.age);

  const requiredProfileFieldsComplete =
    fullName.length >= 2 &&
    /^[a-z0-9_]{3,30}$/.test(username) &&
    Number.isInteger(age) &&
    age >= 13 &&
    age <= 120;

  const profileComplete = Boolean(
    onboardingState?.completed_at && requiredProfileFieldsComplete
  );

  // Logged-in user with incomplete profile
  if (
    !profileComplete &&
    !isOnboardingPage &&
    !isPasswordRecoveryPage
  ) {
    if (isApiPath && !isApiNavigation) {
      return NextResponse.json(
        {
          error: "Complete onboarding to use this feature.",
          code: "ONBOARDING_REQUIRED",
        },
        { status: 403 }
      );
    }
    return NextResponse.redirect(new URL("/onboarding", request.url));
  }

  // Logged-in user with complete profile shouldn't stay on onboarding
  if (profileComplete && (isOnboardingPage || pathname === "/")) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }


  const protectsRequiredProviders =
    pathname === "/api/youtube/growth" ||
    pathname.startsWith("/api/youtube/trends") ||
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
      .in("provider", ["groq", "pollinations", "pexels"]);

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

    const pexels =
      providerCredentials?.find(
        (item) => item.provider === "pexels"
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

    const pexelsConnected =
      pexels?.credential_type === "api_key" &&
      pexels.status === "connected";

    if (
      !groqConnected ||
      !pollinationsConnected ||
      !pexelsConnected
    ) {
      const missing: string[] = [];

      if (!groqConnected) {
        missing.push("groq");
      }

      if (!pollinationsConnected) {
        missing.push("pollinations");
      }

      if (!pexelsConnected) {
        missing.push("pexels");
      }

      return NextResponse.json(
        {
          error:
            "Connect your personal Groq key, Pollinations account and Pexels key in AI Providers to use this feature.",
          code: "CORE_PROVIDERS_REQUIRED",
          missing,
        },
        { status: 423 }
      );
    }
  }
  return response;
}
