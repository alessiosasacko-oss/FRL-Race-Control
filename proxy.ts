import { NextResponse, type NextRequest } from "next/server";

const publicRoutes = new Set([
  "/",
  "/login",
  "/datenschutz",
  "/impressum",
  "/offline",
  "/start",
  "/manifest.webmanifest",
  "/sw.js",
]);
const sessionCookieNames = [
  "authjs.session-token",
  "__Secure-authjs.session-token",
] as const;

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (
    pathname === "/fia" ||
    pathname.startsWith("/fia/") ||
    pathname === "/attendance" ||
    pathname.startsWith("/attendance/") ||
    pathname.startsWith("/api/fia/") ||
    pathname === "/api/mobile/v1/attendance" ||
    pathname.startsWith("/api/mobile/v1/attendance/")
  ) {
    return new NextResponse("Not Found", { status: 404 });
  }

  const hasSessionCookie = sessionCookieNames.some((cookieName) =>
    request.cookies.has(cookieName),
  );

  // Already signed in (session lasts 30 days): show the instant splash, which opens the dashboard.
  if (pathname === "/" && hasSessionCookie) {
    return NextResponse.rewrite(new URL("/start", request.url));
  }

  if (
    publicRoutes.has(pathname) ||
    // Password reset and e-mail confirmation links from mails.
    pathname.startsWith("/login/") ||
    pathname.startsWith("/api/auth") ||
    pathname.startsWith("/api/mobile/v1/") ||
    pathname.startsWith("/api/internal/") ||
    // Vercel Cron: the routes check `Authorization: Bearer <CRON_SECRET>` themselves.
    pathname.startsWith("/api/cron/") ||
    pathname === "/api/notifications/email"
  ) {
    return NextResponse.next();
  }

  if (!hasSessionCookie) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("callbackUrl", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|images/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
