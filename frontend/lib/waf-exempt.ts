import { isAllowedLogin } from "@/lib/allowed-users";
import { getEmailFromPrincipal, parseClientPrincipal } from "@/lib/client-principal";

/**
 * 手口遮断の対象外（Edge/Node 両対応）。
 * 許可リストのログイン本人は検索語などで誤検知されても締め出さない（認証ヘッダーは SWA が付与し外部から偽装できない）。
 */
export function isWafExemptRequest(headers: Headers): boolean {
  const principal = parseClientPrincipal(headers.get("x-ms-client-principal"));
  if (!principal) return false;
  return isAllowedLogin(principal.userDetails, getEmailFromPrincipal(principal));
}

/** middleware から遮断ルートへ元の要求を渡すヘッダー（遮断ルート側で再検査するので偽装されても無害） */
export const WAF_ORIGINAL_URL_HEADER = "x-aqua-waf-original";
export const WAF_ORIGINAL_METHOD_HEADER = "x-aqua-waf-method";
export const WAF_BLOCK_PATH = "/api/security/waf-block";
