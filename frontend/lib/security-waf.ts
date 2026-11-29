/**
 * 手口で判定するアプリ層 WAF（純関数・Edge/Node 両対応）。
 * 送信元 IP は替えられるため、要求の中身（手口）で遮断する。
 * すり抜け対策として、判定前に多重デコード・大文字小文字・全角・SQL コメント・エンティティを正規化する。
 */

export type WafTechnique =
  | "sqli"
  | "nosqli"
  | "cmd_injection"
  | "template_injection"
  | "path_traversal"
  | "xss"
  | "open_redirect"
  | "proto_pollution"
  | "config_probe"
  | "scanner_ua"
  | "public_strict";

export type WafSeverity = "low" | "medium" | "high";

export type WafHit = {
  technique: WafTechnique;
  label: string;
  severity: WafSeverity;
  /** どの部分で一致したか（path / query:<name> / user-agent） */
  location: string;
  /** 一致した断片（最大 120 文字・保存用） */
  evidence: string;
  /** SQL の書き込み系命令（DROP / DELETE / INSERT / UPDATE …）を含む */
  writeAttempt: boolean;
};

export type WafRequestInput = {
  method: string;
  pathname: string;
  search: string;
  userAgent: string | null;
  host: string | null;
};

export const WAF_TECHNIQUE_LABEL: Record<WafTechnique, string> = {
  sqli: "SQLインジェクション",
  nosqli: "NoSQLインジェクション",
  cmd_injection: "コマンド注入",
  template_injection: "テンプレート／JNDI注入",
  path_traversal: "パス書き換え（ディレクトリ探索）",
  xss: "スクリプト注入（XSS）",
  open_redirect: "不正な転送先の指定",
  proto_pollution: "プロトタイプ汚染",
  config_probe: "設定ファイル・管理画面の探索",
  scanner_ua: "脆弱性スキャナ",
  public_strict: "公開APIの許可外入力",
};

const TECHNIQUE_SEVERITY: Record<WafTechnique, WafSeverity> = {
  sqli: "high",
  nosqli: "high",
  cmd_injection: "high",
  template_injection: "high",
  path_traversal: "medium",
  xss: "medium",
  open_redirect: "medium",
  proto_pollution: "medium",
  config_probe: "low",
  scanner_ua: "medium",
  public_strict: "low",
};

const MAX_DECODE_PASSES = 4;
const MAX_INSPECT_CHARS = 4000;

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value.replace(/%([0-9a-f]{2})/gi, (_, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16)),
    );
  }
}

/** 攻撃者がすり抜けに使う変形を元に戻す */
export function normalizeForWaf(raw: string): string {
  let value = raw.slice(0, MAX_INSPECT_CHARS).replace(/\+/g, " ");
  for (let i = 0; i < MAX_DECODE_PASSES; i += 1) {
    const next = safeDecode(value);
    if (next === value) break;
    value = next;
  }
  value = value
    .replace(/\\u([0-9a-f]{4})/gi, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)))
    .replace(/\\x([0-9a-f]{2})/gi, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)))
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);?/g, (_, dec: string) => String.fromCharCode(Number(dec)))
    .replace(/&(quot|apos|lt|gt|amp);/gi, (m: string) => {
      const map: Record<string, string> = {
        "&quot;": '"',
        "&apos;": "'",
        "&lt;": "<",
        "&gt;": ">",
        "&amp;": "&",
      };
      return map[m.toLowerCase()] ?? m;
    });
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\u0000/g, "")
    .replace(/\/\*!\d*([^*]*)\*\//g, " $1 ")
    .replace(/\/\*.*?\*\//g, " ")
    .replace(/[\t\r\n\v\f]+/g, " ")
    .replace(/ {2,}/g, " ");
}

type Rule = { technique: WafTechnique; pattern: RegExp; write?: boolean };

const SQLI_RULES: Rule[] = [
  { technique: "sqli", pattern: /\bunion\b[\s(]+(all\s+|distinct\s+)?select\b/ },
  {
    technique: "sqli",
    pattern: /\bselect\b.{0,200}\bfrom\b.{0,80}\b(information_schema|pg_catalog|pg_user|pg_shadow|pg_tables|sqlite_master|sysobjects|mysql\.user)\b/,
  },
  { technique: "sqli", pattern: /\b(pg_sleep|benchmark|dbms_pipe\.receive_message|sleep)\s*\(\s*\d/ },
  { technique: "sqli", pattern: /\bwaitfor\s+delay\b/ },
  { technique: "sqli", pattern: /['"`)]\s*(or|and|\|\||&&)\s*\(?\s*['"]?\d+['"]?\s*(=|<|>|like)\s*['"]?\d+/ },
  { technique: "sqli", pattern: /['"`]\s*(or|and)\s+['"][^'"]{0,20}['"]\s*=\s*['"]/ },
  {
    technique: "sqli",
    pattern: /;\s*(drop|delete|insert|update|alter|create|truncate|grant)\s+(table|from|into|database|schema|user|role|\w+\s+set)\b/,
    write: true,
  },
  { technique: "sqli", pattern: /\b(cast|convert)\s*\(.{0,200}\bas\s+(int|integer|numeric|bigint)\b/ },
  { technique: "sqli", pattern: /\(\s*select\b.{0,200}\)\s*::\s*(int|integer|numeric|text)\b/ },
  { technique: "sqli", pattern: /\bselect\b.{0,80}\b(version|current_database|current_user|session_user)\s*\(\s*\)/ },
  { technique: "sqli", pattern: /\b(extractvalue|updatexml|string_agg|query_to_xml|xmlagg|array_to_string|load_file)\s*\(/ },
  { technique: "sqli", pattern: /\bchr\s*\(\s*\d+\s*\)\s*(\|\||\+)/ },
  { technique: "sqli", pattern: /['`]\s*\)?\s*;?\s*(--|#)(\s|$)/ },
  { technique: "sqli", pattern: /\b(insert\s+into|delete\s+from|drop\s+table|update\s+\w+\s+set)\b/, write: true },
  { technique: "sqli", pattern: /\bcreate\s+(temp|temporary)\s+table\b/, write: true },
];

const GENERIC_RULES: Rule[] = [
  { technique: "nosqli", pattern: /\[\s*\$(ne|gt|gte|lt|lte|regex|where|exists|in|nin|expr)\s*\]/ },
  { technique: "nosqli", pattern: /["']\$(where|ne|regex|expr|function)["']\s*:/ },
  { technique: "cmd_injection", pattern: /(;|\||`|\$\(|&&)\s*(cat|id|whoami|uname|curl|wget|nc|ncat|bash|sh|zsh|powershell|cmd(\.exe)?|python\d?|perl|ping)(\s|$|[;|&)`<>])/ },
  { technique: "cmd_injection", pattern: /\$\(\s*[a-z]+[^)]*\)|`\s*[a-z]+\s[^`]*`/ },
  { technique: "template_injection", pattern: /\$\{\s*(jndi|env|sys|java|lower|upper|date)\s*:/ },
  { technique: "template_injection", pattern: /\{\{\s*\d+\s*\*\s*\d+\s*\}\}|\$\{\s*\d+\s*\*\s*\d+\s*\}|<%=?\s*\d+\s*\*\s*\d+/ },
  { technique: "template_injection", pattern: /\{\{.{0,40}(__class__|config|self\.|request\.application|constructor)/ },
  { technique: "path_traversal", pattern: /(\.\.\/|\.\.\\){1,}/ },
  { technique: "path_traversal", pattern: /\/etc\/(passwd|shadow|hosts|group)\b|\/proc\/self\/|c:\\windows\\|boot\.ini|win\.ini/ },
  { technique: "xss", pattern: /<\s*script\b|<\s*\/\s*script\s*>/ },
  { technique: "xss", pattern: /javascript\s*:|vbscript\s*:|data\s*:\s*text\/html/ },
  { technique: "xss", pattern: /<\s*(img|svg|iframe|body|video|audio|details|object|embed)\b[^>]*\bon[a-z]+\s*=/ },
  { technique: "xss", pattern: /["'`]\s*on(error|load|mouseover|focus|click)\s*=/ },
  { technique: "proto_pollution", pattern: /__proto__|constructor\s*[.[]\s*['"]?prototype/ },
];

const CONFIG_PROBE_PATH = [
  /\/\.(env|git|svn|hg|aws|ssh|docker|vscode|idea|npmrc|htaccess|htpasswd|ds_store)(\/|$|\.|[a-z_-]*$)/,
  /\/(wp-admin|wp-login|wp-config|wp-content|wp-includes|xmlrpc\.php|wordpress)\b/,
  /\/(phpmyadmin|pma|phpinfo|adminer|cgi-bin|server-status|server-info)\b/,
  /\.(php\d?|asp|aspx|jsp|cgi|pl)$/,
  /\/(actuator|_profiler|telescope|console|jmx-console|manager\/html|solr|jenkins)\b/,
  /\/(swagger(-ui)?(\.html|\.json|\/)?|api-docs|openapi\.(json|ya?ml)|v[23]\/api-docs)\b/,
  /\/(web\.config|config\.(json|ya?ml|php)|settings\.py|database\.yml|credentials|id_rsa)\b/,
  /\.(bak|old|orig|swp|sql|sqlite|db|tar|tgz|7z|rar)$/,
];

const SCANNER_UA =
  /(sqlmap|nikto|nmap|masscan|zgrab|acunetix|nessus|openvas|qualys|wpscan|dirbuster|dirb\b|gobuster|feroxbuster|ffuf|nuclei|havij|w3af|arachni|burp|owasp zap|zaproxy|jaeles|xray\/|wfuzz|commix)/;

const REDIRECT_PARAM = /^(redirect|redirect_uri|redirect_url|return|return_to|returnurl|next|url|target|dest|destination|goto|continue|callback|forward|rurl|r)$/;

/** 公開 API の許可文字（日本語・英数・日付・一般的な区切りのみ）。これ以外は手口不明でも拒否 */
const PUBLIC_DISALLOWED = /['"`;<>\\{}$|]|--|\/\*|\*\//;
const PUBLIC_MAX_VALUE = 300;

function clip(text: string): string {
  return text.length > 120 ? `${text.slice(0, 117)}…` : text;
}

function matchRules(value: string, rules: Rule[]): { rule: Rule; match: string } | null {
  for (const rule of rules) {
    const m = rule.pattern.exec(value);
    if (m) return { rule, match: m[0] };
  }
  return null;
}

function hit(
  technique: WafTechnique,
  location: string,
  evidence: string,
  writeAttempt = false,
): WafHit {
  return {
    technique,
    label: WAF_TECHNIQUE_LABEL[technique],
    severity: TECHNIQUE_SEVERITY[technique],
    location,
    evidence: clip(evidence),
    writeAttempt,
  };
}

function isExternalRedirect(value: string, host: string | null): boolean {
  const v = value.trim();
  if (/^(\/\/|\\\\|\/\\|\\\/)/.test(v)) return true;
  const m = /^https?:\/\/([^/?#]+)/.exec(v);
  if (!m) return false;
  if (!host) return true;
  return m[1] !== host.toLowerCase();
}

export function parseQueryPairs(search: string): Array<[string, string]> {
  const text = search.startsWith("?") ? search.slice(1) : search;
  if (!text) return [];
  return text
    .split("&")
    .filter(Boolean)
    .slice(0, 64)
    .map((pair) => {
      const idx = pair.indexOf("=");
      return idx < 0 ? [pair, ""] : [pair.slice(0, idx), pair.slice(idx + 1)];
    });
}

/** 要求を検査して最初に一致した手口を返す（一致なしは null） */
export function inspectRequest(input: WafRequestInput): WafHit | null {
  const path = normalizeForWaf(input.pathname);

  for (const pattern of CONFIG_PROBE_PATH) {
    const m = pattern.exec(path);
    if (m) return hit("config_probe", "path", m[0]);
  }
  const pathGeneric = matchRules(path, [...SQLI_RULES, ...GENERIC_RULES]);
  if (pathGeneric) {
    return hit(pathGeneric.rule.technique, "path", pathGeneric.match, Boolean(pathGeneric.rule.write));
  }

  const ua = (input.userAgent ?? "").toLowerCase();
  const scanner = SCANNER_UA.exec(ua);
  if (scanner) return hit("scanner_ua", "user-agent", scanner[0]);
  const uaGeneric = matchRules(normalizeForWaf(ua), [...SQLI_RULES, ...GENERIC_RULES.filter((r) => r.technique !== "cmd_injection")]);
  if (uaGeneric) {
    return hit(uaGeneric.rule.technique, "user-agent", uaGeneric.match, Boolean(uaGeneric.rule.write));
  }

  const isPublicApi = input.pathname.startsWith("/api/public/");
  for (const [rawKey, rawValue] of parseQueryPairs(input.search)) {
    const key = normalizeForWaf(rawKey);
    const value = normalizeForWaf(rawValue);
    const location = `query:${key.slice(0, 40)}`;

    const keyHit = matchRules(key, GENERIC_RULES.filter((r) => r.technique === "nosqli" || r.technique === "proto_pollution"));
    if (keyHit) return hit(keyHit.rule.technique, location, key);

    const sql = matchRules(value, SQLI_RULES);
    if (sql) return hit("sqli", location, sql.match, Boolean(sql.rule.write));
    const generic = matchRules(value, GENERIC_RULES);
    if (generic) return hit(generic.rule.technique, location, generic.match);

    if (REDIRECT_PARAM.test(key) && isExternalRedirect(value, input.host)) {
      return hit("open_redirect", location, value);
    }

    if (isPublicApi) {
      if (value.length > PUBLIC_MAX_VALUE) return hit("public_strict", location, `値が長すぎる（${value.length}文字）`);
      const bad = PUBLIC_DISALLOWED.exec(value) ?? PUBLIC_DISALLOWED.exec(key);
      if (bad) return hit("public_strict", location, `許可外の文字「${bad[0]}」: ${value}`);
    }
  }
  return null;
}

export type NetworkHints = {
  /** 中継サービス経由の兆候 */
  relay: "translate" | "archive" | "validator" | "proxy-chain" | null;
  /** 検索ロボット等を名乗っている（未検証） */
  claimedBot: string | null;
  /** 名乗りと手口が矛盾＝偽装の可能性が高い */
  likelySpoofedBot: boolean;
  forwardedHops: number;
};

const CLAIMED_BOTS: Array<[RegExp, string]> = [
  [/googlebot|google-inspectiontool|adsbot-google/, "Googlebot"],
  [/bingbot|msnbot/, "Bingbot"],
  [/yandexbot/, "YandexBot"],
  [/baiduspider/, "Baiduspider"],
  [/duckduckbot/, "DuckDuckBot"],
  [/applebot/, "Applebot"],
  [/uptimerobot|pingdom|statuscake|site24x7|datadog/, "監視サービス"],
];

/** 相手の経路の手がかり（送信元を替える攻撃者の特定に使う） */
export function analyzeNetwork(
  headers: { get(name: string): string | null },
  attacked: boolean,
): NetworkHints {
  const ua = (headers.get("user-agent") ?? "").toLowerCase();
  const via = headers.get("via") ?? "";
  const xff = headers.get("x-forwarded-for") ?? "";
  const forwardedHops = xff ? xff.split(",").filter((s) => s.trim()).length : 0;

  let relay: NetworkHints["relay"] = null;
  if (/google-translate|translate\.goog|googletranslate/.test(ua) || /translate\.goog/.test(headers.get("x-forwarded-host") ?? "")) {
    relay = "translate";
  } else if (/archive\.org_bot|ia_archiver|wayback|archive\.org/.test(ua)) {
    relay = "archive";
  } else if (/w3c_validator|validator\.w3\.org|w3c-checklink/.test(ua)) {
    relay = "validator";
  } else if (via || forwardedHops >= 3) {
    relay = "proxy-chain";
  }

  const bot = CLAIMED_BOTS.find(([re]) => re.test(ua));
  return {
    relay,
    claimedBot: bot ? bot[1] : null,
    likelySpoofedBot: Boolean(bot && attacked),
    forwardedHops,
  };
}

export function describeNetwork(hints: NetworkHints): string {
  const parts: string[] = [];
  if (hints.relay === "translate") parts.push("翻訳サービス経由");
  if (hints.relay === "archive") parts.push("Webアーカイブ経由");
  if (hints.relay === "validator") parts.push("変換・検証サービス経由");
  if (hints.relay === "proxy-chain") parts.push(`中継あり（転送 ${hints.forwardedHops} 段）`);
  if (hints.claimedBot) {
    parts.push(hints.likelySpoofedBot ? `${hints.claimedBot}を名乗る偽装の疑い` : `${hints.claimedBot}を名乗る`);
  }
  return parts.length > 0 ? parts.join("・") : "直接";
}
