import { createHash } from "crypto";
import { promises as dns } from "node:dns";
import { isIndividualPublicIp, resolveClientIp } from "@/lib/client-ip";
import {
  appendIncidentTimeline,
  applyIncidentHit,
  incidentId,
  incidentReportDue,
  incidentTarget,
  INCIDENT_SEVERITY_LABEL,
  renderIncidentReportText,
  type IncidentTimelineEntry,
  type SecurityIncident,
} from "@/lib/security-incident";
import { analyzeNetwork, describeNetwork, type WafHit } from "@/lib/security-waf";
import { COSMOS_CONTAINERS, getContainer, isCosmosConfigured } from "@/lib/server/cosmos";
import { generateWithGemini, isGeminiConfigured, stripJsonFence } from "@/lib/server/gemini";
import { sendNotifyEmail } from "@/lib/server/notify-email";
import { resolveSystemNotifyEmails } from "@/lib/server/notify-recipients";
import {
  getSecurityAiModelState,
  securityAiModelOrder,
  SECURITY_AI_THINKING_LEVEL,
} from "@/lib/server/security-ai-model";
import { recordSecurityEvent } from "@/lib/server/security-event";
import { jstDateString } from "@/lib/server/soluna-system-config";

const INCIDENT_BUCKET = "incidents";
const MAX_WRITE_RETRIES = 4;
const DNS_TIMEOUT_MS = 1_500;
const AI_TIMEOUT_MS = 15_000;
const RECORD_BUDGET_MS = 8_000;
const REPORT_BUDGET_MS = 30_000;
const RETRY_BUDGET_MS = 25_000;

/** 検索ロボットの正規ホスト（逆引き→正引きで一致すれば本物） */
const VERIFIED_BOT_DOMAINS: Record<string, string[]> = {
  Googlebot: [".googlebot.com", ".google.com", ".googleusercontent.com"],
  Bingbot: [".search.msn.com"],
  YandexBot: [".yandex.ru", ".yandex.net", ".yandex.com"],
  Baiduspider: [".baidu.com", ".baidu.jp"],
  DuckDuckBot: [".duckduckgo.com"],
  Applebot: [".applebot.apple.com"],
};

function container() {
  return getContainer(COSMOS_CONTAINERS.securityEvents);
}

function statusOf(error: unknown): number | null {
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code: unknown }).code;
    return typeof code === "number" ? code : Number(code) || null;
  }
  return null;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([
    promise.catch(() => null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

/** 相手の確認: 逆引きホスト名と、ロボットを名乗る場合の正引き照合 */
async function identifySource(
  ip: string,
  claimedBot: string | null,
): Promise<{ ptr: string | null; botVerified: boolean | null }> {
  if (!isIndividualPublicIp(ip)) return { ptr: null, botVerified: claimedBot ? false : null };
  const names = await withTimeout(dns.reverse(ip), DNS_TIMEOUT_MS);
  const ptr = names?.[0]?.toLowerCase() ?? null;
  if (!claimedBot) return { ptr, botVerified: null };
  const domains = VERIFIED_BOT_DOMAINS[claimedBot];
  if (!domains) return { ptr, botVerified: null };
  if (!ptr || !domains.some((d) => ptr.endsWith(d))) return { ptr, botVerified: false };
  const forward = await withTimeout(
    ip.includes(":") ? dns.resolve6(ptr) : dns.resolve4(ptr),
    DNS_TIMEOUT_MS,
  );
  return { ptr, botVerified: Boolean(forward?.includes(ip)) };
}

function sourceKeyFor(ip: string, userAgent: string): string {
  const salt =
    process.env.SECURITY_HASH_SALT?.trim() || process.env.SOLUNA_CRON_SECRET?.trim() || "aqua";
  return createHash("sha256")
    .update(`incident:${salt}:${isIndividualPublicIp(ip) ? ip : `ua:${userAgent.slice(0, 200)}`}`)
    .digest("hex")
    .slice(0, 24);
}

async function readIncident(id: string): Promise<{ doc: SecurityIncident; etag: string } | null> {
  try {
    const { resource, etag } = await container().item(id, INCIDENT_BUCKET).read<SecurityIncident>();
    if (!resource) return null;
    return { doc: resource, etag: etag ?? (resource as { _etag?: string })._etag ?? "" };
  } catch (error) {
    if (statusOf(error) === 404) return null;
    throw error;
  }
}

/** 複数インスタンスから同時に書いても数え漏れないよう、ETag で楽観ロックして再試行する */
async function mutateIncident(
  id: string,
  mutate: (prev: SecurityIncident | null) => SecurityIncident | null,
): Promise<SecurityIncident | null> {
  for (let attempt = 0; attempt < MAX_WRITE_RETRIES; attempt += 1) {
    const current = await readIncident(id);
    const next = mutate(current?.doc ?? null);
    if (!next) return current?.doc ?? null;
    try {
      if (!current) {
        await container().items.create(next);
      } else {
        await container()
          .item(id, INCIDENT_BUCKET)
          .replace(next, { accessCondition: { type: "IfMatch", condition: current.etag } });
      }
      return next;
    } catch (error) {
      const status = statusOf(error);
      if (status === 409 || status === 412) continue;
      throw error;
    }
  }
  throw new Error(`incident ${id} の更新が競合で ${MAX_WRITE_RETRIES} 回失敗`);
}

function stripDbFields(doc: SecurityIncident): SecurityIncident {
  const { _rid, _self, _etag, _attachments, _ts, ...rest } = doc as SecurityIncident & Record<string, unknown>;
  void _rid; void _self; void _etag; void _attachments; void _ts;
  return rest as SecurityIncident;
}

type AiIncidentSummary = { headline: string; summary: string; actions: string[] };

function parseAiSummary(text: string): AiIncidentSummary | null {
  try {
    const value = JSON.parse(stripJsonFence(text)) as Partial<AiIncidentSummary>;
    if (typeof value.headline !== "string" || typeof value.summary !== "string") return null;
    return {
      headline: value.headline.slice(0, 80),
      summary: value.summary.slice(0, 600),
      actions: Array.isArray(value.actions)
        ? value.actions.filter((a): a is string => typeof a === "string").slice(0, 5).map((a) => a.slice(0, 160))
        : [],
    };
  } catch {
    return null;
  }
}

async function summarizeIncidentWithAi(
  incident: SecurityIncident,
): Promise<{ ok: true; value: AiIncidentSummary; model: string } | { ok: false; reason: string }> {
  if (!isGeminiConfigured()) return { ok: false, reason: "Gemini 未設定" };
  const models = securityAiModelOrder(await getSecurityAiModelState().catch(() => null));
  const system = [
    "あなたは個人開発 Web サービス（Next.js on Azure Static Web Apps、Cosmos DB。SQL データベースは使っていない）のセキュリティ担当です。",
    "与えられた攻撃インシデントのデータだけを根拠に、日本語で状況・攻撃者の狙い・推定ツール・追加で取るべき対応を書いてください。",
    "要求はすべて入口で遮断済みで処理本体には到達していない。重大度はルールで確定済みなので変更しないこと。データにない事実を作らないこと。",
    "hitCount が多い設定ファイル・管理画面の探索は防御成功です。SWA / Cosmos のアクセス制御を「確認せよ」と未防御のように書かないこと。actions は「遮断済み・監視継続」か送信元の自動ブロック確認など実作業のみ。",
    "攻撃者の特定につながる手がかり（国・逆引きホスト・中継・ロボット偽装・送信元の入れ替え）があれば明記すること。",
    '出力は JSON のみ: {"headline": "40字以内", "summary": "300字以内", "actions": ["60字以内", "..."]}',
  ].join("\n");
  const user = JSON.stringify({
    severity: INCIDENT_SEVERITY_LABEL[incident.severity],
    technique: incident.techniqueLabel,
    target: incident.target,
    firstSeenAt: incident.firstSeenAt,
    lastSeenAt: incident.lastSeenAt,
    hitCount: incident.hitCount,
    distinctSources: incident.distinctSources,
    writeAttempts: incident.writeAttempts,
    countries: incident.countries,
    sources: incident.sources.slice(0, 8).map((s) => ({
      country: s.country,
      network: s.network,
      ptr: s.ptr ?? null,
      botVerified: s.botVerified ?? null,
      userAgent: s.userAgent.slice(0, 120),
      hits: s.hits,
    })),
    samples: incident.samples.slice(0, 5),
  });
  const result = await generateWithGemini(
    {
      system,
      messages: [{ role: "user", content: user }],
      maxOutputTokens: 3000,
      temperature: 0.2,
      responseMimeType: "application/json",
      thinkingLevel: SECURITY_AI_THINKING_LEVEL,
    },
    { timeoutMs: AI_TIMEOUT_MS, maxAttempts: 1, models: models.slice(0, 1) },
  );
  if (!result.ok) return { ok: false, reason: result.reason };
  const value = parseAiSummary(result.text);
  if (!value) return { ok: false, reason: "AI の応答が JSON 形式ではありませんでした" };
  return { ok: true, value, model: result.model };
}

/** 報告の権利を1インスタンスだけが取る（同時多発の攻撃で同じメールを何通も送らない） */
async function claimReport(id: string): Promise<SecurityIncident | null> {
  let claimed = false;
  const result = await mutateIncident(id, (prev) => {
    claimed = false;
    if (!prev || !incidentReportDue(prev, Date.now())) return null;
    claimed = true;
    return {
      ...stripDbFields(prev),
      report: {
        ...prev.report,
        lastAttemptAt: new Date().toISOString(),
        lastAttemptSeverity: prev.severity,
      },
    };
  });
  return claimed ? result : null;
}

/**
 * 即時報告: AI 要約（失敗してもルール文で送る）→ メール。
 * 結果はインシデントに記録し、未達なら画面に「報告未達」と出して次回閲覧時に再送する。
 */
async function reportIncident(incident: SecurityIncident): Promise<SecurityIncident> {
  const now = new Date().toISOString();
  const severityAtReport = incident.severity;
  let working = incident;
  let aiEntry: IncidentTimelineEntry | null = null;

  if (working.ai.status !== "ok" || working.report.notifiedSeverity != null) {
    const ai = await summarizeIncidentWithAi(working);
    if (ai.ok) {
      working = { ...working, ai: { status: "ok", ...ai.value, model: ai.model, at: now, error: null } };
      aiEntry = { at: now, kind: "ai_summary", text: `AI要約: ${ai.value.headline}（${ai.model}）` };
    } else {
      working = {
        ...working,
        ai: { ...working.ai, status: ai.reason === "Gemini 未設定" ? "skipped" : "failed", error: ai.reason.slice(0, 200), at: now },
      };
      aiEntry = { at: now, kind: "ai_failed", text: `AI要約に失敗（ルール判定のみで報告）: ${ai.reason.slice(0, 100)}` };
    }
  }

  const recipients = await resolveSystemNotifyEmails().catch(() => [] as string[]);
  const sent =
    recipients.length === 0
      ? ({ ok: false, reason: "通知先メールが未設定" } as const)
      : await sendNotifyEmail({
          to: recipients,
          subject: `【AQUA 攻撃検知・${INCIDENT_SEVERITY_LABEL[severityAtReport]}】${working.techniqueLabel} ${working.target}`,
          text: renderIncidentReportText(working),
          category: "security-incident",
        });

  const reportedAt = new Date().toISOString();
  const aiPatch = working.ai;
  const merged = await mutateIncident(working.id, (prev) => {
    const base = prev ? stripDbFields(prev) : working;
    const withAi: SecurityIncident = aiEntry ? appendIncidentTimeline({ ...base, ai: aiPatch }, aiEntry) : { ...base, ai: aiPatch };
    const updated: SecurityIncident = {
      ...withAi,
      report: {
        notifiedSeverity: sent.ok ? severityAtReport : base.report.notifiedSeverity,
        lastAttemptAt: reportedAt,
        lastAttemptSeverity: severityAtReport,
        lastError: sent.ok ? null : sent.reason.slice(0, 200),
        attempts: base.report.attempts + 1,
      },
    };
    return appendIncidentTimeline(updated, {
      at: reportedAt,
      kind: sent.ok ? "reported" : "report_failed",
      text: sent.ok
        ? `${recipients.length}件の通知先へ即時報告（${sent.provider}）`
        : `即時報告に失敗: ${sent.reason.slice(0, 120)}（画面に未達表示・閲覧時に再送）`,
    });
  });
  return merged ?? working;
}

/**
 * 手口検知時の自動対応: 記録 → インシデントに束ねる → 相手の確認 → 必要なら即時報告 → 403。
 * 記録に失敗しても遮断は必ず返す。
 */
export async function handleAttackSignature(
  request: Request,
  hit: WafHit,
  original: { pathname: string; method: string },
): Promise<Response> {
  const blocked = Response.json(
    { error: "Forbidden", reason: "攻撃パターンを検知したため遮断しました" },
    { status: 403, headers: { "Cache-Control": "no-store" } },
  );
  if (!isCosmosConfigured()) return blocked;

  // Cosmos 障害時に SDK の再試行で関数を数分握られないよう、記録と報告に上限時間を設ける（遮断は常に即返す）
  const incident = await withTimeout(recordAndCorrelate(request, hit, original), RECORD_BUDGET_MS);
  if (incident === null) {
    console.warn("[security-incident] record skipped or exceeded budget", hit.technique, original.pathname);
    return blocked;
  }
  if (incidentReportDue(incident, Date.now())) {
    const reported = await withTimeout(
      (async () => {
        const claimed = await claimReport(incident.id);
        return claimed ? reportIncident(claimed) : incident;
      })(),
      REPORT_BUDGET_MS,
    );
    if (reported === null) {
      console.warn("[security-incident] report exceeded budget (閲覧時に再送)", incident.id);
    }
  }
  return blocked;
}

async function recordAndCorrelate(
  request: Request,
  hit: WafHit,
  original: { pathname: string; method: string },
): Promise<SecurityIncident | null> {
  try {
    const now = new Date();
    const at = now.toISOString();
    const dateJst = jstDateString(now);
    const ip = resolveClientIp(request.headers);
    const userAgent = request.headers.get("user-agent") ?? "";
    const hints = analyzeNetwork(request.headers, true);
    const network = describeNetwork(hints);
    const id = incidentId(dateJst, hit.technique, incidentTarget(original.pathname));

    const recorded = await recordSecurityEvent({
      request,
      eventType: "attack_signature",
      severity: hit.severity,
      statusCode: 403,
      attackLabel: hit.label,
      reason: `${hit.location}: ${hit.evidence}`,
      mitigation: "手口（攻撃パターン）を検知し入口で遮断",
      technique: hit.technique,
      evidence: hit.evidence,
      network,
      incidentId: id,
    });

    const sourceKey = sourceKeyFor(ip, userAgent);
    const existing = await readIncident(id).catch(() => null);
    const knownSource = existing?.doc.sourceKeys.includes(sourceKey) ?? false;
    const identity = knownSource ? null : await identifySource(ip, hints.claimedBot);

    return await mutateIncident(id, (prev) => {
      const step = applyIncidentHit(prev ? stripDbFields(prev) : null, hit, {
        at,
        dateJst,
        method: original.method,
        path: original.pathname,
        sourceKey,
        ip: isIndividualPublicIp(ip) ? ip : "不明",
        country: recorded.country,
        network,
        userAgent,
      });
      let next = step.incident;
      if (identity) {
        next = {
          ...next,
          sources: next.sources.map((s) =>
            s.ip === ip && s.ptr === undefined ? { ...s, ptr: identity.ptr, botVerified: identity.botVerified } : s,
          ),
        };
      }
      if (recorded.autoBlockedHours != null) {
        next = appendIncidentTimeline(next, {
          at,
          kind: "source_blocked",
          text: `送信元（${recorded.country ?? "国不明"}）を全APIで${recorded.autoBlockedHours}時間自動ブロック`,
        });
      }
      return next;
    });
  } catch (error) {
    console.warn("[security-incident] handle failed", error instanceof Error ? error.message : error);
    return null;
  }
}

/** 直近のインシデント（取得失敗は null で返し、0件と区別して画面に出す） */
export async function listRecentIncidents(days = 7): Promise<SecurityIncident[] | null> {
  if (!isCosmosConfigured()) return null;
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  try {
    const { resources } = await container()
      .items.query<SecurityIncident>({
        query:
          "SELECT * FROM c WHERE c.bucket = @bucket AND c.lastSeenAt >= @since ORDER BY c.lastSeenAt DESC OFFSET 0 LIMIT 100",
        parameters: [
          { name: "@bucket", value: INCIDENT_BUCKET },
          { name: "@since", value: since },
        ],
      })
      .fetchAll();
    return resources.map(stripDbFields);
  } catch (error) {
    console.warn("[security-incident] list failed", error instanceof Error ? error.message : error);
    return null;
  }
}

/** 報告未達のインシデントを再送する（閲覧時に最大 2 件） */
export async function retryPendingIncidentReports(
  incidents: SecurityIncident[],
): Promise<SecurityIncident[]> {
  const now = Date.now();
  const due = incidents.filter((i) => incidentReportDue(i, now)).slice(0, 2);
  if (due.length === 0) return incidents;
  const updated = new Map<string, SecurityIncident>();
  await withTimeout(
    (async () => {
      for (const incident of due) {
        try {
          const claimed = await claimReport(incident.id);
          if (claimed) updated.set(incident.id, await reportIncident(claimed));
        } catch (error) {
          console.warn("[security-incident] retry report failed", error instanceof Error ? error.message : error);
        }
      }
    })(),
    RETRY_BUDGET_MS,
  );
  return incidents.map((i) => updated.get(i.id) ?? i);
}
