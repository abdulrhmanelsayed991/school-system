import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_PATHS = [
  "/app",
  "/madrasty",
  "/download",
  "/login",
  "/forgot-password",
  "/auth/callback",
  "/teacher/login",
  "/teacher/manifest.webmanifest",
  "/teacher/sw.js",
  "/teacher/logo.svg",
  "/teacher/icon-",
];

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // If Supabase env is not configured yet, allow /setup-required or /login to show helpful instructions
  if (!url || !anonKey) {
    return response;
  }

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(
        cookiesToSet: {
          name: string;
          value: string;
          options?: Parameters<typeof response.cookies.set>[2];
        }[]
      ) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;

  // The old teacher PWA is retired in favour of the جدولي app.
  if (pathname === "/teacher" || pathname.startsWith("/teacher/")) {
    const appUrl = request.nextUrl.clone();
    appUrl.pathname = "/app";
    return NextResponse.redirect(appUrl);
  }
  const isPublic = PUBLIC_PATHS.some((p) => pathname.startsWith(p));
  const isApi = pathname.startsWith("/api/");

  // The standalone teacher app (PWA / Android shell) does its own sign-in
  // against Supabase, so its files must never be redirected by the admin guard.
  const isStandaloneApp =
    pathname === "/app" || pathname.startsWith("/app/") ||
    pathname === "/madrasty" || pathname.startsWith("/madrasty/");
  if (isStandaloneApp) {
    return response;
  }

  if (!user && !isPublic && !isApi) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (user && !isApi) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("role, is_active")
      .eq("id", user.id)
      .maybeSingle();

    const isTeacherApp = pathname === "/teacher" || pathname.startsWith("/teacher/");
    const teacherOk = isTeacherApp && !!profile && profile.role === "teacher" && profile.is_active;
    if (teacherOk) {
      return response;
    }
    if (!profile || profile.role !== "admin" || !profile.is_active) {
      if (!pathname.startsWith("/unauthorized") && !isPublic) {
        const unauthUrl = request.nextUrl.clone();
        unauthUrl.pathname = "/unauthorized";
        return NextResponse.redirect(unauthUrl);
      }
    } else if (pathname === "/login") {
      const homeUrl = request.nextUrl.clone();
      homeUrl.pathname = "/";
      return NextResponse.redirect(homeUrl);
    }
  }

  return response;
}
