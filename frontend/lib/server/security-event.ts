import { createHash, randomUUID } from "crypto";
import { extractGeoFromHeaders, parseUserAgent } from "@/lib/client-hints";
import { resolveClientIp } from "@/lib/client-ip";
import { resolveIpCountry } from "@/lib/server/ip-country";
import { noteSecurityEventForAutoBlock } from "@/lib/server/security-blocklist";
import {
  COSMOS_CONTAINERS,
  getContainer,
  isCosmosConfigured,
} from "@/lib/server/cosmos";
import type {
  RecordSecurityEventInput,
  SecurityEvent,
} from "@/lib/types/security-event";

function securityEventsContainer() {
  return getContainer(COSMOS_CONTAINERS.securityEvents);
}

function monthBucket(date: Date): string {
  return date.toISOString().slice(0, 7);
}

function sourceFingerprint(request: Request, date: Date): string {
  const ip = resolveClientIp(request.headers);
  const userAgent = request.headers.get("user-agent") ?? "unknown";
  const rotatingInput = `${date.toISOString().slice(0, 10)}:${ip}:${userAgent.slice(0, 256)}`;
  return `src-${createHash("sha256").update(rotatingInput).digest("hex").slice(0, 24)}`;
}

function buildEvent(
  input: RecordSecurityEventInput,
  now: Date,
  resolvedCountry: string | null = null,
): SecurityEvent {
  const geo = extractGeoFromHeaders(input.request.headers);
  const agent = parseUserAgent(input.request.headers.get("user-agent"));
  return {
    id: randomUUID(),
    bucket: monthBucket(now),
    eventType: input.eventType,
    severity: input.severity,
    action: "blocked",
    method: input.request.method.slice(0, 12),
    path: new URL(input.request.url).pathname.slice(0, 256),
    statusCode: input.statusCode,
    sourceHash: sourceFingerprint(input.request, now),
    country: (geo.country ?? resolvedCountry)?.slice(0, 8) ?? null,
    region: geo.region?.slice(0, 64) ?? null,
    browser: agent.browser,
    deviceType: agent.deviceType,
    attackLabel: input.attackLabel.slice(0, 120),
    reason: input.reason.slice(0, 240),
    mitigation: input.mitigation.slice(0, 240),
    createdAt: now.toISOString(),
    ...(input.technique ? { technique: input.technique.slice(0, 40) } : {}),
    ...(input.evidence ? { evidence: input.evidence.slice(0, 160) } : {}),
    ...(input.network ? { network: input.network.slice(0, 120) } : {}),
    ...(input.incidentId ? { incidentId: input.incidentId.slice(0, 80) } : {}),
  };
}

async function writeEvent(event: SecurityEvent): Promise<void> {
  try {
    await securityEventsContainer().items.create(event);
  } catch (error) {
    console.warn("[security-event] write failed", error instanceof Error ? error.message : error);
  }
}

export type RecordSecurityEventResult = {
  autoBlockedHours: number | null;
  country: string | null;
};

const RECORD_TIMEOUT_MS = 6_000;

/**
 * 遮断の記録。Cosmos 障害時に SDK の再試行で応答（401/403/429）を数分止めないよう上限時間で打ち切る。
 */
export async function recordSecurityEvent(
  input: RecordSecurityEventInput,
): Promise<RecordSecurityEventResult> {
  const skipped: RecordSecurityEventResult = { autoBlockedHours: null, country: null };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<RecordSecurityEventResult>((resolve) => {
    timer = setTimeout(() => {
      console.warn("[security-event] record exceeded budget", input.eventType);
      resolve(skipped);
    }, RECORD_TIMEOUT_MS);
  });
  try {
    return await Promise.race([recordSecurityEventInner(input), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function recordSecurityEventInner(
  input: RecordSecurityEventInput,
): Promise<RecordSecurityEventResult> {
  if (!isCosmosConfigured()) return { autoBlockedHours: null, country: null };

  // SWA は国ヘッダーを付けないため、同梱の IP→国 表で引く（IP 自体は保存しない）
  const country = extractGeoFromHeaders(input.request.headers).country
    ? null
    : await resolveIpCountry(resolveClientIp(input.request.headers));
  const event = buildEvent(input, new Date(), country);
  await writeEvent(event);

  try {
    const decision = await noteSecurityEventForAutoBlock({
      request: input.request,
      eventType: input.eventType,
      severity: input.severity,
      statusCode: input.statusCode,
      path: event.path,
      attackLabel: event.attackLabel,
      country: event.country,
    });
    if (decision.block) {
      const hours = Math.round(decision.durationMs / 3_600_000);
      await writeEvent(
        buildEvent(
          {
            request: input.request,
            eventType: "auto_blocked",
            severity: "high",
            statusCode: 403,
            attackLabel: decision.repeat ? "繰り返し攻撃（再発）" : "繰り返し攻撃",
            reason: `10分間の防御スコア ${Math.round(decision.score)} が閾値を超過（直前: ${event.attackLabel}）`,
            mitigation: `送信元を全APIで${hours}時間自動ブロック`,
            incidentId: input.incidentId,
          },
          new Date(),
          country,
        ),
      );
      return { autoBlockedHours: hours, country: event.country };
    }
  } catch (error) {
    console.warn("[security-event] autoblock failed", error instanceof Error ? error.message : error);
  }
  return { autoBlockedHours: null, country: event.country };
}

/** 月をまたぐ直近期間（AI 診断用）。読み取り失敗は 0 件と区別するため throw する */
export async function listSecurityEventsSince(sinceIso: string): Promise<SecurityEvent[]> {
  if (!isCosmosConfigured()) throw new Error("Cosmos DB が未設定です");
  const since = new Date(sinceIso);
  const months = [...new Set([monthBucket(since), monthBucket(new Date())])];
  const lists = await Promise.all(
    months.map(async (month) => {
      const { resources } = await securityEventsContainer()
        .items.query<SecurityEvent>({
          query:
            "SELECT * FROM c WHERE c.bucket = @bucket AND c.createdAt >= @since ORDER BY c.createdAt DESC OFFSET 0 LIMIT 5000",
          parameters: [
            { name: "@bucket", value: month },
            { name: "@since", value: sinceIso },
          ],
        })
        .fetchAll();
      return resources;
    }),
  );
  return lists.flat().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function listSecurityEvents(
  month: string,
  limit = 5000,
): Promise<SecurityEvent[]> {
  if (!isCosmosConfigured()) return [];

  try {
    const { resources } = await securityEventsContainer()
      .items.query<SecurityEvent>({
        query:
          "SELECT * FROM c WHERE c.bucket = @bucket ORDER BY c.createdAt DESC OFFSET 0 LIMIT @limit",
        parameters: [
          { name: "@bucket", value: month },
          { name: "@limit", value: limit },
        ],
      })
      .fetchAll();
    return resources;
  } catch (error) {
    console.warn("[security-event] read failed", error instanceof Error ? error.message : error);
    return [];
  }
}
