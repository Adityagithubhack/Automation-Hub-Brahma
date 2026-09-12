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

  return response;
}