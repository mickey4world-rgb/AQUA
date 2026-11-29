import { NextResponse, type NextRequest } from "next/server";
import { isAllowedLogin } from "@/lib/allowed-users";
import {
  getEmailFromPrincipal,
  parseClientPrincipal,
} from "@/lib/client-principal";
import { inspectRequest } from "@/lib/security-waf";
import {
  isWafExemptRequest,
  WAF_BLOCK_PATH,
  WAF_ORIGINAL_METHOD_HEADER,
  WAF_ORIGINAL_URL_HEADER,
} from "@/lib/waf-exempt";

const PROTECTED_PREFIXES = [
  "/stocks",
  "/disney",
  "/theme-parks",
  "/costs",
  "/council",
  "/soluna",
  "/docs",
  "/works",
  "/space",
  "/settings",
];

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/** 手口（攻撃パターン）を検知したら、記録・インシデント化を担う Node ルートへ回して 403 にする */
function rewriteIfAttack(request: NextRequest): NextResponse | null {
  if (request.nextUrl.pathname === WAF_BLOCK_PATH) return null;
  if (isWafExemptRequest(request.headers)) return null;
  const hit = inspectRequest({
    method: request.method,
    pathname: request.nextUrl.pathname,
    search: request.nextUrl.search,
    userAgent: request.headers.get("user-agent"),
    host: request.headers.get("x-forwarded-host") ?? request.nextUrl.host,
  });
  if (!hit) return null;
  const headers = new Headers(request.headers);
  headers.set(WAF_ORIGINAL_URL_HEADER, `${request.nextUrl.pathname}${request.nextUrl.search}`);
  headers.set(WAF_ORIGINAL_METHOD_HEADER, request.method);
  return NextResponse.rewrite(new URL(WAF_BLOCK_PATH, request.url), { request: { headers } });
}

export function middleware(request: NextRequest) {
  const attack = rewriteIfAttack(request);
  if (attack) return applySecurityHeaders(attack, true);

  if (!isProtectedPath(request.nextUrl.pathname)) {
    return applySecurityHeaders(NextResponse.next());
  }

  const principal = parseClientPrincipal(
    request.headers.get("x-ms-client-principal"),
  );

  if (!principal) {
    return applySecurityHeaders(
      NextResponse.redirect(new URL("/login", request.url)),
      true,
    );
  }

  const email = getEmailFromPrincipal(principal);
  if (!isAllowedLogin(principal.userDetails, email)) {
    return applySecurityHeaders(
      NextResponse.redirect(new URL("/login", request.url)),
      true,
    );
  }

  return applySecurityHeaders(NextResponse.next(), true);
}

function applySecurityHeaders(
  response: NextResponse,
  noIndex = false,
): NextResponse {
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-Permitted-Cross-Domain-Policies", "none");
  response.headers.set("X-DNS-Prefetch-Control", "off");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set("Permissions-Policy", "camera=(), microphone=(self), geolocation=()");
  response.headers.set(
    "Strict-Transport-Security",
    "max-age=31536000; includeSubDomains",
  );
  response.headers.set("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
  if (noIndex) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  }
  response.headers.set(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net",
      "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net",
      "img-src 'self' data: blob: https:",
      "connect-src 'self' https:",
      "frame-src blob: https://www.youtube.com https://www.youtube-nocookie.com",
      "worker-src 'self' blob:",
      "font-src 'self' data: https://cdn.jsdelivr.net",
    ].join("; "),
  );
  return response;
}

export const config = {
  // 手口遮断のため API・存在しないパス（/.env や /wp-login.php の探索）も通す。静的アセットだけ除外
  matcher: [
    "/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:png|jpe?g|gif|webp|avif|svg|ico|css|js|mjs|woff2?|ttf|otf|map|glb|gltf|mp3|mp4|webm|wasm)$).*)",
  ],
};
