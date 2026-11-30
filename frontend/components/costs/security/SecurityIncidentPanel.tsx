"use client";

import { useCallback, useEffect, useState } from "react";
import { formatJst, glassPanel } from "@/components/costs/security/SecurityVisuals";
import { countryNameJa } from "@/lib/security-attack-insights";
import {
  INCIDENT_SEVERITY_LABEL,
  type IncidentSeverity,
  type SecurityIncident,
} from "@/lib/security-incident";

type ClientIncident = Omit<SecurityIncident, "sourceKeys">;

type IncidentResponse = {
  fetchedAt: string;
  report: { emailConfigured: boolean; recipients: number };
  incidents: ClientIncident[];
};

const POLL_MS = 30_000;

const SEVERITY_STYLE: Record<IncidentSeverity, string> = {
  critical: "border-rose-400/60 bg-rose-500/25 text-rose-50",
  high: "border-orange-400/50 bg-orange-500/20 text-orange-50",
  medium: "border-amber-400/40 bg-amber-500/15 text-amber-50",
  low: "border-white/15 bg-white/[0.05] text-slate-200",
};

const TIMELINE_DOT: Record<string, string> = {
  detected: "bg-sky-400",
  escalated: "bg-rose-400",
  new_source: "bg-amber-300",
  source_blocked: "bg-rose-500",
  reported: "bg-emerald-400",
  report_failed: "bg-rose-300",
  ai_summary: "bg-violet-400",
  ai_failed: "bg-slate-400",
};

function reportBadge(incident: ClientIncident): { text: string; tone: string } {
  if (incident.severity === "low" || incident.severity === "medium") {
    return { text: "画面報告のみ（メール対象外）", tone: "text-slate-400" };
  }
  const notified = incident.report.notifiedSeverity;
  if (notified === incident.severity) {
    return { text: `即時報告済み ${incident.report.lastAttemptAt ? formatJst(incident.report.lastAttemptAt) : ""}`, tone: "text-emerald-300" };
  }
  return {
    text: `報告未達${incident.report.lastError ? `：${incident.report.lastError}` : "（送信待ち）"}`,
    tone: "text-rose-300",
  };
}

function IncidentCard({ incident }: { incident: ClientIncident }) {
  const [open, setOpen] = useState(incident.severity === "critical" || incident.severity === "high");
  const badge = reportBadge(incident);
  return (
    <li className={`rounded-2xl border px-4 py-3 ${SEVERITY_STYLE[incident.severity]}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full flex-wrap items-center justify-between gap-2 text-left"
        aria-expanded={open}
      >
        <span className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-current/30 px-2 py-0.5 text-[10px] font-semibold">
            {INCIDENT_SEVERITY_LABEL[incident.severity]}
          </span>
          <span className="text-sm font-semibold text-white">{incident.techniqueLabel}</span>
          <span className="font-mono text-xs text-slate-300">{incident.target}</span>
        </span>
        <span className="text-xs text-slate-200">
          {incident.hitCount}回・送信元{incident.distinctSources}・{formatJst(incident.lastSeenAt)}
        </span>
      </button>
      <p className="mt-1 text-[11px] text-emerald-200">
        入口で自動遮断済み（処理本体には到達していません）
        {incident.writeAttempts > 0 && (
          <span className="ml-2 text-rose-200">データ改ざん狙い {incident.writeAttempts} 回</span>
        )}
        <span className={`ml-2 ${badge.tone}`}>{badge.text}</span>
      </p>

      {open && (
        <div className="mt-3 grid gap-4 lg:grid-cols-2">
          <div className="space-y-3">
            {incident.ai.status === "ok" && incident.ai.summary ? (
              <div className="rounded-xl border border-violet-400/30 bg-violet-500/10 p-3">
                <p className="text-[10px] uppercase tracking-widest text-violet-200">AI分析（{incident.ai.model}）</p>
                <p className="mt-1 text-sm font-semibold text-white">{incident.ai.headline}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-200">{incident.ai.summary}</p>
                {incident.ai.actions.length > 0 && (
                  <ul className="mt-2 list-disc space-y-0.5 pl-4 text-xs text-slate-200">
                    {incident.ai.actions.map((a) => (
                      <li key={a}>{a}</li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              <p className="text-[11px] text-slate-400">
                {incident.ai.status === "pending"
                  ? "AI分析は重大度「高」以上で即時実行します（それ未満はルール判定のみ）。"
                  : `AI分析なし（${incident.ai.error ?? incident.ai.status}）。重大度と遮断はルールで確定済みです。`}
              </p>
            )}

            <div>
              <p className="text-[11px] font-semibold text-slate-200">相手の確認（攻撃と確定した送信元のみ記録）</p>
              <ul className="mt-1 space-y-1">
                {incident.sources.map((s) => (
                  <li key={s.ip} className="rounded-lg bg-black/20 px-2 py-1.5 text-[11px] text-slate-200">
                    <span className="font-mono text-white">{s.ip}</span>
                    <span className="ml-2">{s.country ? countryNameJa(s.country) : "国不明"}</span>
                    <span className="ml-2 text-slate-400">{s.network}</span>
                    <span className="ml-2 font-mono">{s.hits}回</span>
                    {s.ptr && <span className="ml-2 font-mono text-sky-200">{s.ptr}</span>}
                    {s.botVerified === false && <span className="ml-2 text-rose-200">ロボット名乗り＝偽装</span>}
                    {s.botVerified === true && <span className="ml-2 text-emerald-200">正規ロボット確認済み</span>}
                    <span className="mt-0.5 block truncate text-slate-500">{s.userAgent || "（UAなし）"}</span>
                  </li>
                ))}
              </ul>
              {incident.distinctSources > incident.sources.length && (
                <p className="mt-1 text-[10px] text-slate-500">
                  ほか {incident.distinctSources - incident.sources.length} 件の送信元（件数のみ記録）
                </p>
              )}
            </div>

            <div>
              <p className="text-[11px] font-semibold text-slate-200">証拠（検知した要求の例）</p>
              <ul className="mt-1 space-y-1">
                {incident.samples.map((s) => (
                  <li key={`${s.at}-${s.evidence}`} className="break-all rounded-lg bg-black/20 px-2 py-1 font-mono text-[10px] text-slate-300">
                    {formatJst(s.at)} {s.method} {s.path} [{s.location}] <span className="text-amber-200">{s.evidence}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div>
            <p className="text-[11px] font-semibold text-slate-200">対応タイムライン</p>
            <ol className="mt-2 space-y-2 border-l border-white/10 pl-3">
              {[...incident.timeline].reverse().map((t) => (
                <li key={`${t.at}-${t.kind}-${t.text}`} className="relative text-[11px] text-slate-200">
                  <span className={`absolute -left-[17px] top-1 h-2 w-2 rounded-full ${TIMELINE_DOT[t.kind] ?? "bg-slate-400"}`} />
                  <span className="font-mono text-slate-400">{formatJst(t.at)}</span>
                  <span className="ml-2">{t.text}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </li>
  );
}

export default function SecurityIncidentPanel() {
  const [data, setData] = useState<IncidentResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/costs/security-incidents", { cache: "no-store" });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        throw new Error(body?.message ?? `HTTP ${res.status}`);
      }
      setData((await res.json()) as IncidentResponse);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "取得に失敗しました");
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load]);

  const incidents = data?.incidents ?? [];
  const dayAgo = data ? new Date(Date.parse(data.fetchedAt) - 24 * 3600_000).toISOString() : "";
  const today = incidents.filter((i) => i.lastSeenAt >= dayAgo);
  const serious = incidents.filter((i) => i.severity === "critical" || i.severity === "high");
  const unreported = serious.filter((i) => i.report.notifiedSeverity !== i.severity);
  const reportReady = data ? data.report.emailConfigured && data.report.recipients > 0 : null;

  return (
    <div className={`${glassPanel} p-6`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.32em] text-rose-300/80">Live Incidents</p>
          <h3 className="mt-1 text-lg font-semibold text-white">攻撃インシデント（自動検知・自動遮断・即時報告）</h3>
          <p className="mt-1 max-w-3xl text-xs text-slate-400">
            送信元ではなく<strong className="text-slate-200">手口</strong>（SQLインジェクション・パス書き換え・設定ファイル探索など）で入口遮断し、
            送信元を替えた同じ攻撃も1件に束ねます。重大度はルールで即時判定し、「高」以上はAI分析付きでメール報告。30秒ごとに更新。
          </p>
        </div>
        <span className="text-[11px] text-slate-500">
          {data ? `更新 ${formatJst(data.fetchedAt)}` : "読み込み中…"}
        </span>
      </div>

      {error && <p className="mt-3 text-xs text-rose-300">インシデントを取得できませんでした：{error}</p>}
      {reportReady === false && (
        <p className="mt-3 rounded-lg border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-100">
          即時報告メールの送信先または送信手段が未設定です（{data?.report.emailConfigured ? "通知先メール 0 件" : "NOTIFY_EMAIL_* 未設定"}）。
          遮断と記録は動いていますが、メール報告は届きません。
        </p>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
          <p className="text-[11px] text-slate-400">直近24時間のインシデント</p>
          <p className="mt-1 font-mono text-2xl text-white">{data ? today.length : "—"}</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
          <p className="text-[11px] text-slate-400">重大・高（7日）</p>
          <p className={`mt-1 font-mono text-2xl ${serious.length > 0 ? "text-rose-200" : "text-emerald-200"}`}>
            {data ? serious.length : "—"}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
          <p className="text-[11px] text-slate-400">報告未達</p>
          <p className={`mt-1 font-mono text-2xl ${unreported.length > 0 ? "text-rose-200" : "text-emerald-200"}`}>
            {data ? unreported.length : "—"}
          </p>
        </div>
      </div>

      {data && incidents.length === 0 && (
        <p className="mt-4 text-xs text-slate-500">直近7日、手口で遮断した攻撃はありません。</p>
      )}
      {incidents.length > 0 && (
        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between text-[11px] text-slate-400">
            <span>検知したインシデント一覧（新しい順）</span>
            <span className="font-mono">
              {incidents.length > 30 ? `最新 30 / ${incidents.length} 件` : `${incidents.length} 件`}
            </span>
          </div>
          <ul className="max-h-[30rem] space-y-2 overflow-y-auto pr-1">
            {incidents.slice(0, 30).map((incident) => (
              <IncidentCard key={incident.id} incident={incident} />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
