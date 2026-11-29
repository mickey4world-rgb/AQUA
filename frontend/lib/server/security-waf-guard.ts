import { inspectRequest } from "@/lib/security-waf";
import { isWafExemptRequest } from "@/lib/waf-exempt";
import { handleAttackSignature } from "@/lib/server/security-incident";

/** API 側の二重防御（middleware を通らない経路でも手口で遮断する） */
export async function rejectIfAttackSignature(request: Request): Promise<Response | null> {
  if (isWafExemptRequest(request.headers)) return null;
  const url = new URL(request.url);
  const hit = inspectRequest({
    method: request.method,
    pathname: url.pathname,
    search: url.search,
    userAgent: request.headers.get("user-agent"),
    host: request.headers.get("x-forwarded-host") ?? request.headers.get("host"),
  });
  if (!hit) return null;
  return handleAttackSignature(request, hit, { pathname: url.pathname, method: request.method });
}
