import { NextRequest, NextResponse } from "next/server";
import { verifyToken } from "@/lib/auth/jwt-edge";
import { getApiRouteKey, getPageRouteKey } from "@/lib/auth/routePermissions";
import { PERMISSIONS, hasAnyPermission, parsePermissionMask } from "@/lib/auth/permissions";
import { DEVICE_SESSION_COOKIE, safeEqual, sha256Hex } from "@/lib/auth/device-crypto";
const BIGINT_ZERO = BigInt(0);

const COARSE_ROUTE_PERMISSIONS: Record<string, bigint> = {
  requestLeave: PERMISSIONS.AccessLeave | PERMISSIONS.AllAccess,
  requestAttendanceChange: PERMISSIONS.AccessAttendanceChange | PERMISSIONS.AllAccess,
  requestOvertime: PERMISSIONS.AccessOvertime | PERMISSIONS.AllAccess,
  requestUndertime: PERMISSIONS.AccessUndertime | PERMISSIONS.AllAccess,
  requestScheduleChange: PERMISSIONS.AccessScheduleAdjustment | PERMISSIONS.AllAccess,
  requestLoan: PERMISSIONS.AccessLoan | PERMISSIONS.AllAccess,
  adminRolesPermissions:
    PERMISSIONS.AdministrationRolesAndPermissions | PERMISSIONS.AllAccess,
  apiLeave: PERMISSIONS.AccessLeave | PERMISSIONS.AllAccess,
  apiAttendanceChange: PERMISSIONS.AccessAttendanceChange | PERMISSIONS.AllAccess,
  apiOvertime: PERMISSIONS.AccessOvertime | PERMISSIONS.AllAccess,
  apiUndertime: PERMISSIONS.AccessUndertime | PERMISSIONS.AllAccess,
  apiScheduleChange: PERMISSIONS.AccessScheduleAdjustment | PERMISSIONS.AllAccess,
  apiLoan: PERMISSIONS.AccessLoan | PERMISSIONS.AllAccess,
  scheduleManagement: PERMISSIONS.AccessEmployee | PERMISSIONS.AllAccess,
  apiScheduleManagement: PERMISSIONS.AccessEmployee | PERMISSIONS.AllAccess,
  apiApproverTransfer: PERMISSIONS.EditEmployee | PERMISSIONS.AllAccess,
  apiPayrollAdjustments: PERMISSIONS.AccessPayroll | PERMISSIONS.AllAccess,
  apiPayrollReview: PERMISSIONS.AccessPayroll | PERMISSIONS.AllAccess,
  // Reads are open to any authenticated user (mirrors C# `[Authorize]` defaults).
  // Mutation handlers enforce `AdministrationRolesAndPermissions | AllAccess`
  // via `authorizeApiRequest("apiRolesPermissionsWrite")`.
  apiRolesPermissionsRead: BIGINT_ZERO,
  reportAttendance: PERMISSIONS.AccessReports | PERMISSIONS.AllAccess,
  reportLeave: PERMISSIONS.AccessReports | PERMISSIONS.AllAccess,
  reportOvertime: PERMISSIONS.AccessReports | PERMISSIONS.AllAccess,
  reportPayroll: PERMISSIONS.PayrollReport | PERMISSIONS.AllAccess,
  reportDailylog: PERMISSIONS.AccessReports | PERMISSIONS.AllAccess,
  apiAttendanceReport: PERMISSIONS.AccessReports | PERMISSIONS.AllAccess,
  apiLeaveReport: PERMISSIONS.AccessReports | PERMISSIONS.AllAccess,
  apiOvertimeReport: PERMISSIONS.AccessReports | PERMISSIONS.AllAccess,
  apiPayrollReport: PERMISSIONS.PayrollReport | PERMISSIONS.AllAccess,
  apiDailylogReport: PERMISSIONS.AccessReports | PERMISSIONS.AllAccess,
  reportUndertime: PERMISSIONS.AccessReports | PERMISSIONS.AllAccess,
  reportScheduleChange: PERMISSIONS.AccessReports | PERMISSIONS.AllAccess,
  reportCoa: PERMISSIONS.AccessReports | PERMISSIONS.AllAccess,
  reportBiolog: PERMISSIONS.AccessBiolog | PERMISSIONS.AllAccess,
  apiUndertimeReport: PERMISSIONS.AccessReports | PERMISSIONS.AllAccess,
  apiScheduleChangeReport: PERMISSIONS.AccessReports | PERMISSIONS.AllAccess,
  apiCoaReport: PERMISSIONS.AccessReports | PERMISSIONS.AllAccess,
  apiBiologReport: PERMISSIONS.AccessBiolog | PERMISSIONS.AllAccess,
  contributionSss: PERMISSIONS.SSSContribution | PERMISSIONS.AllAccess,
  contributionHdmf: PERMISSIONS.HDMFContribution | PERMISSIONS.AllAccess,
  contributionPhic: PERMISSIONS.PHICContribution | PERMISSIONS.AllAccess,
  apiContributionSss: PERMISSIONS.SSSContribution | PERMISSIONS.AllAccess,
  apiContributionHdmf: PERMISSIONS.HDMFContribution | PERMISSIONS.AllAccess,
  apiContributionPhic: PERMISSIONS.PHICContribution | PERMISSIONS.AllAccess,
};

/**
 * Middleware for route protection
 * Uses edge-compatible JWT verification for Cloudflare
 */
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Public routes that don't require authentication
  const publicRoutes = [
    "/login",
    "/unauthorized",
    "/api/auth/login",
    "/api/auth/login-qr",
    "/api/auth/device/",
  ];
  if (publicRoutes.some((route) => pathname.startsWith(route))) {
    return NextResponse.next();
  }

  // Get token from Authorization header (for API routes) or cookie (for page routes)
  const authHeader = request.headers.get("authorization");
  const tokenFromHeader = authHeader?.startsWith("Bearer ")
    ? authHeader.substring(7)
    : null;
  const tokenFromCookie = request.cookies.get("auth_token")?.value || null;
  const token = tokenFromHeader || tokenFromCookie;

  if (!token) {
    // For API routes, return 401
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    // For pages, redirect to login
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirect", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Verify token
  try {
    const payload = await verifyToken(token);

    // A session started on an approved device only works alongside that
    // device's httpOnly cookie, so a token copied off the device is useless.
    if (payload.dvh) {
      const deviceCookie = request.cookies.get(DEVICE_SESSION_COOKIE)?.value;
      if (!deviceCookie || !safeEqual(await sha256Hex(deviceCookie), payload.dvh)) {
        throw new Error("Device session mismatch");
      }
    }

    const routeKey = pathname.startsWith("/api/")
      ? getApiRouteKey(pathname)
      : getPageRouteKey(pathname);
    if (routeKey) {
      const requiredMask = COARSE_ROUTE_PERMISSIONS[routeKey] ?? BIGINT_ZERO;
      const userMask = parsePermissionMask(payload.permissions);
      if (!hasAnyPermission(userMask, requiredMask)) {
        if (pathname.startsWith("/api/")) {
          return NextResponse.json({ message: "Forbidden" }, { status: 403 });
        }
        return NextResponse.redirect(new URL("/unauthorized", request.url));
      }
    }
    return NextResponse.next();
  } catch {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ message: "Invalid token" }, { status: 401 });
    }
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirect", pathname);
    return NextResponse.redirect(loginUrl);
  }
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public folder
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
