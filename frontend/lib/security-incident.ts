/**
 * 攻撃インシデントの束ね・重大度判定（純粋関数）。
 * 送信元を替えてくる攻撃でも「同じ日・同じ手口・同じ標的」を1件として扱い、
 * 重大度はルールで即時に決める（AI は要約だけ。AI が落ちても判定と報告は止めない）。
 */
import type { WafHit, WafTechnique } from "@/lib/security-waf";

export type IncidentSeverity = "low" | "medium" | "high" | "critical";

export const INCIDENT_SEVERITY_LABEL: Record<IncidentSeverity, string> = {
  low: "低（探索）",
  medium: "中（攻撃の試行）",
  high: "高（侵入を狙う攻撃）",
  critical: "重大（データ改ざん狙い・組織的）",
};

const SEVERITY_RANK: Record<IncidentSeverity, number> = { low: 0, medium: 1, high: 2, critical: 3 };

/** 即時報告（メール）する最低重大度 */
export const INCIDENT_REPORT_MIN: IncidentSeverity = "high";
export const INCIDENT_MAX_SOURCES = 20;
export const INCIDENT_MAX_SOURCE_KEYS = 200;
export const INCIDENT_MAX_SAMPLES = 10;
export const INCIDENT_MAX_TIMELINE = 40;
/** 送信元を替える攻撃とみなす別送信元数 */
export const INCIDENT_ROTATION_SOURCES = 3;

export type IncidentTimelineKind =
  | "detected"
  | "escalated"
  | "new_source"
  | "source_blocked"
  | "reported"
  | "report_failed"
  | "ai_summary"
  | "ai_failed";

export interface IncidentTimelineEntry {
  at: string;
  kind: IncidentTimelineKind;
  text: string;
}

export interface IncidentSource {
  /** 攻撃と確定した要求の送信元だけ保存する（一般利用者の IP は保存しない） */
  ip: string;
  country: string | null;
  network: string;
  userAgent: string;
  firstSeenAt: string;
  lastSeenAt: string;
  hits: number;
  /** 逆引きホスト名（相手の確認用）。未調査は undefined、引けないときは null */
  ptr?: string | null;
  /** 検索ロボットを名乗る場合の正引き照合結果 */
  botVerified?: boolean | null;
}

export interface IncidentSample {
  at: string;
  method: string;
  path: string;
  location: string;
  evidence: string;
}

export interface IncidentReportState {
  /** 最後に報告に成功した重大度 */
  notifiedSeverity: IncidentSeverity | null;
  lastAttemptAt: string | null;
  /** 最後に報告を試みた重大度（失敗中の連打防止に使う） */
  lastAttemptSeverity?: IncidentSeverity | null;
  lastError: string | null;
  attempts: number;
}

export const INCIDENT_REPORT_RETRY_MS = 5 * 60 * 1000;

export interface SecurityIncident {
  id: string;
  bucket: "incidents";
  docType: "incident";
  dateJst: string;
  technique: WafTechnique;
  techniqueLabel: string;
  target: string;
  severity: IncidentSeverity;
  /** 入口で遮断済み（処理本体には到達していない） */
  status: "auto_contained";
  firstSeenAt: string;
  lastSeenAt: string;
  hitCount: number;
  writeAttempts: number;
  distinctSources: number;
  sourceKeys: string[];
  sources: IncidentSource[];
  countries: string[];
  samples: IncidentSample[];
  timeline: IncidentTimelineEntry[];
  report: IncidentReportState;
  ai: {
    status: "pending" | "ok" | "failed" | "skipped";
    headline: string | null;
    summary: string | null;
    actions: string[];
    model: string | null;
    at: string | null;
    error: string | null;
  };
}

export interface IncidentHitContext {
  at: string;
  dateJst: string;
  method: string;
  path: string;
  /** 送信元の識別子（ハッシュ）。別送信元の数え上げに使う */
  sourceKey: string;
  ip: string;
  country: string | null;
  network: string;
  userAgent: string;
}

export function incidentSeverityRank(severity: IncidentSeverity): number {
  return SEVERITY_RANK[severity];
}

/** 攻撃の標的（先頭 3 階層）。ID などの末尾差分で別件に割れないようにする */
export function incidentTarget(pathname: string): string {
  const segments = pathname.split("/").filter(Boolean).slice(0, 3);
  return `/${segments.join("/")}`.slice(0, 120);
}

function shortHash(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export function incidentId(dateJst: string, technique: WafTechnique, target: string): string {
  return `inc-${dateJst}-${technique}-${shortHash(target)}`;
}

export function decideIncidentSeverity(input: {
  hitSeverity: WafHit["severity"];
  writeAttempts: number;
  distinctSources: number;
  hitCount: number;
}): IncidentSeverity {
  if (input.writeAttempts > 0) return "critical";
  if (input.hitSeverity === "high") {
    return input.distinctSources >= INCIDENT_ROTATION_SOURCES || input.hitCount >= 20 ? "critical" : "high";
  }
  if (input.hitSeverity === "medium") {
    return input.distinctSources >= INCIDENT_ROTATION_SOURCES || input.hitCount >= 30 ? "high" : "medium";
  }
  return input.hitCount >= 50 || input.distinctSources >= 10 ? "medium" : "low";
}

function maxSeverity(a: IncidentSeverity, b: IncidentSeverity): IncidentSeverity {
  return SEVERITY_RANK[a] >= SEVERITY_RANK[b] ? a : b;
}

function pushCapped<T>(list: T[], item: T, cap: number): T[] {
  const next = [...list, item];
  return next.length > cap ? next.slice(next.length - cap) : next;
}

/** 報告が必要か（報告済みより重大度が上がった、または前回失敗のまま） */
export function incidentNeedsReport(incident: Pick<SecurityIncident, "severity" | "report">): boolean {
  if (SEVERITY_RANK[incident.severity] < SEVERITY_RANK[INCIDENT_REPORT_MIN]) return false;
  const notified = incident.report.notifiedSeverity;
  return notified == null || SEVERITY_RANK[incident.severity] > SEVERITY_RANK[notified];
}

/**
 * 今この要求で報告を試みてよいか。攻撃の連打中に報告（AI＋メール）を毎回走らせないよう、
 * 重大度が上がったとき以外は前回の試行から一定時間あける。
 */
export function incidentReportDue(
  incident: Pick<SecurityIncident, "severity" | "report">,
  nowMs: number,
): boolean {
  if (!incidentNeedsReport(incident)) return false;
  const { lastAttemptAt, lastAttemptSeverity } = incident.report;
  if (!lastAttemptAt) return true;
  if (lastAttemptSeverity == null || SEVERITY_RANK[incident.severity] > SEVERITY_RANK[lastAttemptSeverity]) {
    return true;
  }
  return nowMs - Date.parse(lastAttemptAt) > INCIDENT_REPORT_RETRY_MS;
}

export function applyIncidentHit(
  prev: SecurityIncident | null,
  hit: WafHit,
  ctx: IncidentHitContext,
): { incident: SecurityIncident; escalated: boolean; newSource: boolean } {
  const target = incidentTarget(ctx.path);
  const base: SecurityIncident = prev ?? {
    id: incidentId(ctx.dateJst, hit.technique, target),
    bucket: "incidents",
    docType: "incident",
    dateJst: ctx.dateJst,
    technique: hit.technique,
    techniqueLabel: hit.label,
    target,
    severity: "low",
    status: "auto_contained",
    firstSeenAt: ctx.at,
    lastSeenAt: ctx.at,
    hitCount: 0,
    writeAttempts: 0,
    distinctSources: 0,
    sourceKeys: [],
    sources: [],
    countries: [],
    samples: [],
    timeline: [],
    report: { notifiedSeverity: null, lastAttemptAt: null, lastError: null, attempts: 0 },
    ai: { status: "pending", headline: null, summary: null, actions: [], model: null, at: null, error: null },
  };

  const newSource = !base.sourceKeys.includes(ctx.sourceKey);
  const sourceKeys = newSource
    ? pushCapped(base.sourceKeys, ctx.sourceKey, INCIDENT_MAX_SOURCE_KEYS)
    : base.sourceKeys;
  const distinctSources = base.distinctSources + (newSource ? 1 : 0);
  const hitCount = base.hitCount + 1;
  const writeAttempts = base.writeAttempts + (hit.writeAttempt ? 1 : 0);

  let sources = base.sources;
  const existing = sources.find((s) => s.ip === ctx.ip);
  if (existing) {
    sources = sources.map((s) =>
      s.ip === ctx.ip ? { ...s, hits: s.hits + 1, lastSeenAt: ctx.at, network: ctx.network } : s,
    );
  } else if (sources.length < INCIDENT_MAX_SOURCES) {
    sources = [
      ...sources,
      {
        ip: ctx.ip,
        country: ctx.country,
        network: ctx.network,
        userAgent: ctx.userAgent.slice(0, 200),
        firstSeenAt: ctx.at,
        lastSeenAt: ctx.at,
        hits: 1,
      },
    ];
  }

  const countries =
    ctx.country && !base.countries.includes(ctx.country)
      ? [...base.countries, ctx.country].slice(0, 30)
      : base.countries;

  const severity = maxSeverity(
    base.severity,
    decideIncidentSeverity({ hitSeverity: hit.severity, writeAttempts, distinctSources, hitCount }),
  );
  const escalated = prev != null && SEVERITY_RANK[severity] > SEVERITY_RANK[base.severity];

  let timeline = base.timeline;
  if (!prev) {
    timeline = pushCapped(
      timeline,
      {
        at: ctx.at,
        kind: "detected",
        text: `${hit.label}を検知し入口で遮断（${hit.location}: ${hit.evidence}）`,
      },
      INCIDENT_MAX_TIMELINE,
    );
  } else if (newSource) {
    timeline = pushCapped(
      timeline,
      {
        at: ctx.at,
        kind: "new_source",
        text: `別の送信元から同じ手口（${distinctSources}件目・${ctx.country ?? "国不明"}・${ctx.network}）`,
      },
      INCIDENT_MAX_TIMELINE,
    );
  }
  if (escalated || (!prev && severity !== "low")) {
    timeline = pushCapped(
      timeline,
      {
        at: ctx.at,
        kind: "escalated",
        text: `重大度を「${INCIDENT_SEVERITY_LABEL[severity]}」と判定（${hitCount}回・送信元${distinctSources}・改ざん狙い${writeAttempts}回）`,
      },
      INCIDENT_MAX_TIMELINE,
    );
  }

  const samples =
    base.samples.length < INCIDENT_MAX_SAMPLES || hit.writeAttempt
      ? pushCapped(
          base.samples,
          { at: ctx.at, method: ctx.method, path: ctx.path.slice(0, 200), location: hit.location, evidence: hit.evidence },
          INCIDENT_MAX_SAMPLES,
        )
      : base.samples;

  return {
    incident: {
      ...base,
      severity,
      lastSeenAt: ctx.at,
      hitCount,
      writeAttempts,
      distinctSources,
      sourceKeys,
      sources,
      countries,
      samples,
      timeline,
    },
    escalated,
    newSource,
  };
}

export function appendIncidentTimeline(
  incident: SecurityIncident,
  entry: IncidentTimelineEntry,
): SecurityIncident {
  return { ...incident, timeline: pushCapped(incident.timeline, entry, INCIDENT_MAX_TIMELINE) };
}

/** AI が使えないときもこれだけで状況が分かる報告文（ルールのみ） */
export function renderIncidentReportText(incident: SecurityIncident): string {
  const lines = [
    `重大度: ${INCIDENT_SEVERITY_LABEL[incident.severity]}`,
    `手口: ${incident.techniqueLabel}`,
    `標的: ${incident.target}`,
    `状態: 入口で自動遮断済み（処理本体には到達していません）`,
    `期間: ${incident.firstSeenAt} 〜 ${incident.lastSeenAt}`,
    `回数: ${incident.hitCount}回 / 送信元: ${incident.distinctSources}件 / 改ざん狙い: ${incident.writeAttempts}回`,
    `国: ${incident.countries.join(", ") || "不明"}`,
  ];
  if (incident.ai.status === "ok" && incident.ai.summary) {
    lines.push("", `AI要約: ${incident.ai.headline ?? ""}`, incident.ai.summary);
    if (incident.ai.actions.length > 0) {
      lines.push("推奨対応:", ...incident.ai.actions.map((a) => `- ${a}`));
    }
  }
  lines.push("", "送信元（最大5件）:");
  for (const s of incident.sources.slice(0, 5)) {
    lines.push(
      `- ${s.ip}（${s.country ?? "国不明"}・${s.network}・${s.hits}回${s.ptr ? `・${s.ptr}` : ""}${s.botVerified === false ? "・ロボット名乗り偽装" : ""}）`,
    );
  }
  lines.push("", "検知例:");
  for (const s of incident.samples.slice(0, 3)) {
    lines.push(`- ${s.at} ${s.method} ${s.path} [${s.location}] ${s.evidence}`);
  }
  lines.push("", "コスト画面 › セキュリティ › 攻撃インシデント で詳細とタイムラインを確認できます。");
  return lines.join("\n");
}
