import { inspectRequest } from "@/lib/security-waf";
import { rejectIfSourceBlocked } from "@/lib/server/security-blocklist";
import { handleAttackSignature } from "@/lib/server/security-incident";
import { WAF_ORIGINAL_METHOD_HEADER, WAF_ORIGINAL_URL_HEADER } from "@/lib/waf-exempt";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * middleware が手口を検知した要求の行き先。
 * ヘッダーの判定結果は信用せず、元の URL をここで再検査する（直接叩かれても攻撃文字列がなければ 404）。
 */
async function handle(request: Request): Promise<Response> {
  const blocked = await rejectIfSourceBlocked(request);
  if (blocked) return blocked;

  const raw = request.headers.get(WAF_ORIGINAL_URL_HEADER);
  const method = (request.headers.get(WAF_ORIGINAL_METHOD_HEADER) ?? request.method).slice(0, 12);
  let original: URL | null = null;
  try {
    original = raw ? new URL(raw, "https://placeholder.invalid") : null;
  } catch {
    original = null;
  }
  if (!original) return new Response("Not Found", { status: 404 });

  const hit = inspectRequest({
    method,
    pathname: original.pathname,
    search: original.search,
    userAgent: request.headers.get("user-agent"),
    host: request.headers.get("x-forwarded-host") ?? request.headers.get("host"),
  });
  if (!hit) return new Response("Not Found", { status: 404 });
  return handleAttackSignature(request, hit, { pathname: original.pathname, method });
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
export const HEAD = handle;
export const OPTIONS = handle;
