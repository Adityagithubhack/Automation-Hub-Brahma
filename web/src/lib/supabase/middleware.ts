import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  CAPABILITY_LABELS,
  missingRequiredCapabilities,
  type ProviderCapability,
} from "@/lib/ai-providers/routing-core";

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
  // Cron routes have no user session either: they authenticate themselves
  // with CRON_SECRET inside the route (fail closed when it is unset), so
  // they must reach the route instead of dying here with a session 401.
  // Desktop render-worker device calls likewise carry a device credential
  // the route verifies against its stored hash; only those token calls are
  // exempt — the session-based device list/pairing-code routes stay gated.
  const isRenderWorkerDeviceCall =
    (pathname === "/api/youtube/ai-studio/render-workers/pairing" &&
      request.method === "PUT") ||
    (pathname === "/api/youtube/ai-studio/render-workers/devices" &&
      request.method === "POST") ||
    pathname === "/api/youtube/ai-studio/render-workers/jobs" ||
    pathname === "/api/youtube/ai-studio/render-workers/media";
  if (
    pathname === "/api/auth/forgot-password" ||
    pathname === "/api/auth/verify-recovery-otp" ||
    pathname === "/api/youtube/ai-studio/learning-cron" ||
    pathname === "/api/cron/media-cleanup" ||
    isRenderWorkerDeviceCall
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


  // Provider gate: only actions that actually spend provider quota are
  // gated, and coverage follows the same rule the UI shows — one
  // connected + switched-on provider per required capability, where an
  // alternative (Gemini for text, Pixabay for footage, ...) counts and a
  // switched-off provider does not. Reading existing projects, videos and
  // render status is never gated, so disconnecting a provider cannot lock
  // a user out of work they already made.
  const generationPaths = new Set([
    "/api/youtube/ai-studio/generate",
    "/api/youtube/ai-studio/generate-script",
    "/api/youtube/ai-studio/generate-metadata",
    "/api/youtube/ai-studio/generate-thumbnail",
    "/api/youtube/ai-studio/generate-voiceover",
    "/api/youtube/ai-studio/generate-bgm",
    "/api/youtube/ai-studio/scene-plan",
    "/api/youtube/ai-studio/resolve-visuals",
    "/api/youtube/ai-studio/thumbnail",
  ]);
  const needsFullCoverage =
    request.method === "POST" && generationPaths.has(pathname);
  const needsTextCoverage =
    pathname === "/api/youtube/growth" ||
    pathname.startsWith("/api/youtube/trends");

  if (needsFullCoverage || needsTextCoverage) {
    const {
      data: providerCredentials,
      error: providerError,
    } = await supabase
      .from("ai_provider_credentials")
      .select("provider, status, expires_at, is_enabled")
      .eq("user_id", user.id);

    if (providerError) {
      console.error(
        "Provider access check failed:",
        providerError
      );

      return NextResponse.json(
        {
          error:
            "We could not check your AI provider connections. Please try again.",
          code: "PROVIDER_CHECK_FAILED",
        },
        { status: 503 }
      );
    }

    const states = (providerCredentials ?? []).map((item) => ({
      provider: item.provider as string,
      connected:
        item.status === "connected" &&
        !(
          item.expires_at &&
          new Date(item.expires_at as string).getTime() <= Date.now()
        ),
      isEnabled: item.is_enabled !== false,
    }));

    const needed: ProviderCapability[] = needsFullCoverage
      ? ["text", "image", "footage"]
      : ["text"];
    const missing = missingRequiredCapabilities(states).filter(
      (capability) => needed.includes(capability)
    );

    if (missing.length > 0) {
      const labels = missing
        .map((capability) => CAPABILITY_LABELS[capability])
        .join(", ");
      return NextResponse.json(
        {
          error: `Connect and turn on a provider for ${labels} in AI Providers to use this feature.`,
          code: "CORE_PROVIDERS_REQUIRED",
          missing,
        },
        { status: 423 }
      );
    }
  }
  return response;
}
