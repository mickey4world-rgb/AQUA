"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import AppSummaryGrid from "@/components/costs/AppSummaryGrid";
import AzureInfraCostPanel from "@/components/costs/AzureInfraCostPanel";
import CostsPageShell from "@/components/costs/CostsPageShell";
import DailyUsageChart from "@/components/costs/DailyUsageChart";
import FeatureBreakdownTable from "@/components/costs/FeatureBreakdownTable";
import QuotaCard from "@/components/costs/QuotaCard";
import SolunaOpsAnalyticsPanels from "@/components/costs/SolunaOpsAnalyticsPanels";
import StockBrokerPanel from "@/components/stocks/StockBrokerPanel";
import StockWatchForm from "@/components/stocks/StockWatchForm";
import UsageHistory from "@/components/costs/UsageHistory";
import {
  costsAzureCacheKey,
  costsDashboardCacheKey,
  costsSolunaOpsCacheKey,
  readCostsClientCache,
  writeCostsClientCache,
} from "@/lib/costs-client-cache";
import type {
  AzureInfraCostSummary,
  CostDashboard,
  SolunaOpsAnalyticsReport,
} from "@/lib/types/analytics";
import { PAGE_MAIN_CLASS } from "@/lib/mobile-utils";

type CostsTab = "ai" | "assets-crypto" | "assets-stocks" | "note-boinc";

function currentMonthParam(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function shiftMonth(month: string, delta: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return currentMonthParam();
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1 + delta, 1),
  );
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export default function CostsPage() {
  const [tab, setTab] = useState<CostsTab>("ai");
  const [month, setMonth] = useState(currentMonthParam());
  const [dashboard, setDashboard] = useState<CostDashboard | null>(() =>
    readCostsClientCache<CostDashboard>(costsDashboardCacheKey(currentMonthParam()), {
      allowStale: true,
    }),
  );
  const [azureInfra, setAzureInfra] = useState<AzureInfraCostSummary | null>(() =>
    readCostsClientCache<AzureInfraCostSummary>(costsAzureCacheKey(currentMonthParam()), {
      allowStale: true,
    }),
  );
  const [solunaOps, setSolunaOps] = useState<SolunaOpsAnalyticsReport | null>(() =>
    readCostsClientCache<SolunaOpsAnalyticsReport>(
      costsSolunaOpsCacheKey(currentMonthParam()),
      { allowStale: true },
    ),
  );
  const [loadedMonth, setLoadedMonth] = useState<string | null>(() =>
    readCostsClientCache(costsDashboardCacheKey(currentMonthParam()), { allowStale: true })
      ? currentMonthParam()
      : null,
  );
  const [azureLoadedMonth, setAzureLoadedMonth] = useState<string | null>(() =>
    readCostsClientCache(costsAzureCacheKey(currentMonthParam()), { allowStale: true })
      ? currentMonthParam()
      : null,
  );
  const [solunaLoadedMonth, setSolunaLoadedMonth] = useState<string | null>(() =>
    readCostsClientCache(costsSolunaOpsCacheKey(currentMonthParam()), { allowStale: true })
      ? currentMonthParam()
      : null,
  );
  const [solunaError, setSolunaError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [jpWatchRefreshToken, setJpWatchRefreshToken] = useState(0);

  const loadingAi = tab === "ai" && loadedMonth !== month && !dashboard;
  const azureLoading = tab === "ai" && azureLoadedMonth !== month && !azureInfra;
  const needsSolunaOps = tab === "assets-crypto" || tab === "note-boinc";
  const loadingSoluna = needsSolunaOps && solunaLoadedMonth !== month && !solunaOps;
  const isCurrentMonth = useMemo(() => month === currentMonthParam(), [month]);

  useEffect(() => {
    if (tab !== "ai") return;
    let cancelled = false;

    const cacheKey = costsDashboardCacheKey(month);
    const cached = readCostsClientCache<CostDashboard>(cacheKey, { allowStale: true });
    if (cached) {
      setDashboard(cached);
      setLoadedMonth(month);
    }

    setRefreshing(true);
    fetch(`/api/costs/dashboard?month=${month}`)
      .then(async (res) =>
        res.ok ? ((await res.json()) as CostDashboard) : null,
      )
      .catch(() => null)
      .then((data) => {
        if (cancelled) return;
        if (data) {
          writeCostsClientCache(cacheKey, data);
          setDashboard(data);
        }
        setLoadedMonth(month);
      })
      .finally(() => {
        if (!cancelled) setRefreshing(false);
      });

    return () => {
      cancelled = true;
    };
  }, [month, tab]);

  useEffect(() => {
    if (tab !== "ai") return;
    let cancelled = false;

    const cacheKey = costsAzureCacheKey(month);
    const cached = readCostsClientCache<AzureInfraCostSummary>(cacheKey, {
      allowStale: true,
    });
    if (cached) {
      setAzureInfra(cached);
      setAzureLoadedMonth(month);
    }

    fetch(`/api/costs/azure-infra?month=${month}`)
      .then(async (res) =>
        res.ok ? ((await res.json()) as AzureInfraCostSummary | null) : null,
      )
      .catch(() => null)
      .then((data) => {
        if (cancelled) return;
        if (data) {
          writeCostsClientCache(cacheKey, data);
          setAzureInfra(data);
        }
        setAzureLoadedMonth(month);
      });

    return () => {
      cancelled = true;
    };
  }, [month, tab]);

  useEffect(() => {
    if (!needsSolunaOps) return;
    let cancelled = false;
    setSolunaError(null);

    const cacheKey = costsSolunaOpsCacheKey(month);
    const cached = readCostsClientCache<SolunaOpsAnalyticsReport>(cacheKey, {
      allowStale: true,
    });
    if (cached) {
      setSolunaOps(cached);
      setSolunaLoadedMonth(month);
    }

    setRefreshing(true);
    fetch(`/api/costs/soluna-ops?month=${month}`)
      .then(async (res) => {
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(body?.error ?? `HTTP ${res.status}`);
        }
        return (await res.json()) as SolunaOpsAnalyticsReport;
      })
      .then((data) => {
        if (cancelled) return;
        writeCostsClientCache(cacheKey, data);
        setSolunaOps(data);
        setSolunaLoadedMonth(month);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (!cached) {
          setSolunaError(err instanceof Error ? err.message : "読み込みに失敗しました");
        }
        setSolunaLoadedMonth(month);
      })
      .finally(() => {
        if (!cancelled) setRefreshing(false);
      });

    return () => {
      cancelled = true;
    };
  }, [month, needsSolunaOps]);

  const monthLabel =
    needsSolunaOps
      ? solunaOps?.monthLabel ?? month
      : dashboard?.monthLabel ?? month;

  return (
    <CostsPageShell>
      <main className={PAGE_MAIN_CLASS}>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.3em] text-amber-300/80">
              Usage Analytics
            </p>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              コスト・利用分析ダッシュボード
            </h1>
            <p className="mt-2 max-w-2xl text-slate-400">
              AI・Azure コスト、資産運用（仮想通貨／株式）、Soluna Note・BOINC
              を分けて確認できます。株式は最終同期スナップショットをブラウザだけで見られます。
              {refreshing ? " · 最新を確認中…" : ""}
            </p>
            <Link
              href="/costs/access"
              className="mt-4 inline-flex items-center gap-2 rounded-full border border-amber-400/25 bg-amber-500/10 px-4 py-2 text-sm text-amber-100 transition hover:border-amber-400/40 hover:bg-amber-500/15"
            >
              アクセス分析 — 公開 / 内部
              <span aria-hidden>→</span>
            </Link>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMonth((m) => shiftMonth(m, -1))}
              className="rounded-lg border border-white/10 px-3 py-2 text-sm text-slate-300 hover:bg-white/5"
            >
              ←
            </button>
            <span className="min-w-[8rem] text-center text-sm font-medium text-white">
              {monthLabel}
            </span>
            <button
              type="button"
              onClick={() => setMonth((m) => shiftMonth(m, 1))}
              disabled={isCurrentMonth}
              className="rounded-lg border border-white/10 px-3 py-2 text-sm text-slate-300 hover:bg-white/5 disabled:opacity-30"
            >
              →
            </button>
            {!isCurrentMonth && (
              <button
                type="button"
                onClick={() => setMonth(currentMonthParam())}
                className="rounded-full border border-white/10 bg-white/5 px-3 py-2 text-xs text-slate-300 hover:bg-white/10"
              >
                今月
              </button>
            )}
          </div>
        </div>

        <div className="mt-6 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab("ai")}
            className={`rounded-full px-4 py-2 text-sm transition ${
              tab === "ai"
                ? "bg-gradient-to-r from-amber-600 to-orange-600 text-white"
                : "border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
            }`}
          >
            AI・Azure コスト
          </button>
          <button
            type="button"
            onClick={() => setTab("assets-crypto")}
            className={`rounded-full px-4 py-2 text-sm transition ${
              tab === "assets-crypto"
                ? "bg-gradient-to-r from-amber-500 to-yellow-600 text-white"
                : "border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
            }`}
          >
            資産運用 · 仮想通貨
          </button>
          <button
            type="button"
            onClick={() => setTab("assets-stocks")}
            className={`rounded-full px-4 py-2 text-sm transition ${
              tab === "assets-stocks"
                ? "bg-gradient-to-r from-cyan-600 to-sky-600 text-white"
                : "border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
            }`}
          >
            資産運用 · 日本株
          </button>
          <button
            type="button"
            onClick={() => setTab("note-boinc")}
            className={`rounded-full px-4 py-2 text-sm transition ${
              tab === "note-boinc"
                ? "bg-gradient-to-r from-teal-600 to-emerald-600 text-white"
                : "border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
            }`}
          >
            Soluna Note・BOINC
          </button>
        </div>

        {tab === "ai" ? (
          loadingAi || !dashboard ? (
            <div className="mt-10 flex items-center gap-3 text-sm text-slate-400">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-amber-400/30 border-t-amber-300" />
              分析データを読み込み中...
            </div>
          ) : (
            <div className="mt-8 space-y-6">
              <QuotaCard quota={dashboard.quota} monthLabel={dashboard.monthLabel} />
              <AzureInfraCostPanel
                azure={azureInfra}
                quota={dashboard.quota}
                monthLabel={dashboard.monthLabel}
                loading={azureLoading}
              />
              <AppSummaryGrid apps={dashboard.byApp} />
              <DailyUsageChart points={dashboard.dailyUsage} />
              <FeatureBreakdownTable features={dashboard.byFeature} />
              <UsageHistory
                tokens={dashboard.recentTokens}
                access={dashboard.recentAccess}
              />
            </div>
          )
        ) : tab === "assets-stocks" ? (
          <div className="mt-8 space-y-4">
            <div>
              <h2 className="text-lg font-semibold text-white">
                日本株 · 自動資産運用（kabu）
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                仮想通貨（Soluna）および米国株の「保有株」ページとは別枠です。元本目安
                80万円・毎月の売り益目標は税引前の実現益です。2027年1月からは、先月末の元本に実現利益を足した金額の4%以上が目標です。週次の本隊に加え、少額売買専用枠（最大10件）を毎朝入れ替え、月次利確の進捗もここで確認できます。
              </p>
              <p className="mt-2">
                <a
                  href="/costs/kabu-check"
                  className="text-sm font-medium text-cyan-300 underline-offset-2 hover:underline"
                >
                  外出先・携帯向け: 株ステーション確認（PIN付き）
                </a>
              </p>
            </div>
            <StockBrokerPanel refreshToken={jpWatchRefreshToken} />
            <StockWatchForm
              fixedMarket="jp"
              onCreated={() => setJpWatchRefreshToken((n) => n + 1)}
            />
          </div>
        ) : loadingSoluna ? (
          <div className="mt-10 flex items-center gap-3 text-sm text-slate-400">
            <span
              className={`h-4 w-4 animate-spin rounded-full border-2 ${
                tab === "assets-crypto"
                  ? "border-amber-400/30 border-t-amber-300"
                  : "border-cyan-400/30 border-t-cyan-300"
              }`}
            />
            {tab === "assets-crypto"
              ? "仮想通貨の運用データを読み込み中..."
              : "Note・BOINC データを読み込み中..."}
          </div>
        ) : solunaError ? (
          <div className="mt-10 rounded-2xl border border-rose-400/25 bg-rose-500/10 px-5 py-4 text-sm text-rose-100">
            {solunaError}
          </div>
        ) : solunaOps ? (
          <div className="mt-8">
            <SolunaOpsAnalyticsPanels
              report={solunaOps}
              view={tab === "assets-crypto" ? "assets" : "note-boinc"}
            />
          </div>
        ) : null}
      </main>
    </CostsPageShell>
  );
}
