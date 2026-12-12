/**
 * コスト画面セキュリティ報告向けチャット。
 * 内情（診断・攻撃集計・考察）を正本にし、必要なら Google 検索で最新の業界情報を足して答える。
 */
import {
  generateWithGemini,
  isGeminiConfigured,
} from "@/lib/server/gemini";
import { generateWithGoogleSearch } from "@/lib/server/gemini-grounding";
import { buildSecurityAnalyticsReport } from "@/lib/server/security-analytics";
import { recordTokenUsage } from "@/lib/server/token-usage";
import { isWorldBuzzIssue, worldIssueOpenUrl } from "@/lib/security-world-issues";
import type { SecurityAnalyticsReport } from "@/lib/types/analytics";

const MAX_MESSAGE = 1200;
const MAX_HISTORY = 8;
/** 途切れ対策: 以前は 1200 字で切っており回答が中途半端になっていた */
const MAX_REPLY = 6000;
const WEB_TIMEOUT_MS = 12_000;
const WEB_HARD_CAP_MS = 14_000;

export type SecurityChatTurn = { role: "user" | "assistant"; content: string };

function currentMonthJst(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
  }).format(now);
}

function clip(s: string, max: number): string {
  const t = s.trim();
  return t.length <= max ? t : `${t.slice(0, max)}…`;
}

/** 最新のウェブ情報が欲しい質問か（セキュリティ文脈は広く取る） */
export function needsSecurityWebContext(message: string): boolean {
  const t = message.trim();
  if (!t) return false;
  if (
    /最新|いま|今|世間|ニュース|情勢|業界|CVE|ゼロデイ|zeroday|攻撃キャンペーン|ランサム|KEV|CISA|傾向|なぜ多い|カモフラ|帰属|attribution|どの国|攻撃者/i.test(
      t,
    )
  ) {
    return true;
  }
  // 「危険ですか」「対策は」など状況判断も、短く業界文脈を足すと質が上がる
  if (/危険|対策|大丈夫|問題|脆弱|スキャン|ボット|VPN|Tor|中継/i.test(t)) return true;
  return false;
}

async function fetchSecurityWebBrief(userMessage: string): Promise<string | null> {
  if (!needsSecurityWebContext(userMessage)) return null;

  const searchPromise = generateWithGoogleSearch({
    system: [
      "あなたはサイバーセキュリティの最新情報リサーチャーです。",
      "ウェブの公式・大手報道・CISA/NVD/ベンダー advisory を優先し、日本語で簡潔にまとめてください。",
      "推測は「未確認」と書く。ソース名と日付（分かれば）を付ける。",
      "特定の個人・組織への断定的な帰属はしない。",
      "前置き不要。要点だけ。",
    ].join("\n"),
    userPrompt: `次のセキュリティ状況の質問に役立つ、直近の業界・攻撃キャンペーン・脆弱性の事実を調べてください。

質問: ${userMessage}

出力:
## 最新のセキュリティ／攻撃情勢（調査時刻: JST）
- ウェブ: 要点（出典・日付）
- 補足: 未確認点があれば1行

合計500字以内。`,
    timeoutMs: WEB_TIMEOUT_MS,
    preferFast: true,
    raceOnly: true,
    maxOutputTokens: 1024,
  });

  const timed = await Promise.race([
    searchPromise.then((value) => ({ ok: true as const, value })),
    new Promise<{ ok: false }>((resolve) => {
      setTimeout(() => resolve({ ok: false }), WEB_HARD_CAP_MS);
    }),
  ]);

  if (!timed.ok) {
    console.warn("[security-status-chat] web brief hard-capped");
    return null;
  }
  if (!timed.value.ok) {
    console.warn("[security-status-chat] web brief failed", timed.value.reason);
    return null;
  }
  return timed.value.text;
}

/** チャット用の最新状況テキスト（モデルに渡す正本） */
export function buildSecurityChatContext(
  report: SecurityAnalyticsReport,
  askedAtIso: string,
): string {
  const t = report.latestTriage;
  const buzz = report.worldIssues.filter((i) => isWorldBuzzIssue(i)).slice(0, 8);
  const affected = report.worldIssues.filter((i) => i.judgment === "affected").slice(0, 6);
  const stackLines = report.architectureLayers.flatMap((layer) =>
    layer.components.map(
      (c) =>
        `- [${layer.id}] ${c.name}${c.version ? ` ${c.version}` : ""} · ${c.kindLabel} · ${c.inUse ? "使用中" : "未使用/間接"} · ${c.role}`,
    ),
  );
  const recent = report.recentEvents.slice(0, 12).map(
    (e) =>
      `- ${e.createdAt} ${e.attackLabel} ${e.method} ${e.path} (${e.country})`,
  );
  const insights = report.attackInsights;
  const commentaries = (insights.countryCommentaries ?? []).slice(0, 6).map(
    (c) =>
      `- ${c.country} ${c.count}件 / なぜ: ${c.whyLikely} / 情勢: ${c.profileNote} / 観測: ${c.observedNote}`,
  );
  const origin = insights.originAnalysis;

  return [
    `質問受付時刻（ISO）: ${askedAtIso}`,
    `集計月: ${report.monthLabel}`,
    `部品要約: ${report.stackInventory.summary}`,
    ...report.stackInventory.clarifications.map((c) => `補足: ${c}`),
    "",
    "## 守りの層と部品",
    ...stackLines,
    "",
    "## 日次診断",
    t
      ? [
          `レベル: ${t.level}`,
          `実施: ${t.generatedAt}（${t.ageHours}時間前）`,
          `見出し: ${t.headline}`,
          `要約: ${t.summary}`,
          `未解決: 重大 ${t.counts.critical} / 高 ${t.counts.high} / 中 ${t.counts.medium}`,
          `AI: ${t.aiStatus}${t.aiModel ? ` (${t.aiModel})` : ""}`,
        ].join("\n")
      : "日次診断データなし",
    "",
    "## 世界の重要問題（この環境の該当）",
    report.worldIssuesSummary.text,
    affected.length
      ? affected
          .map((i) => {
            const url = worldIssueOpenUrl(i);
            return `- 問題あり: ${i.title} (${i.id}) ${url ?? ""}`;
          })
          .join("\n")
      : "- 問題あり: 0件",
    "",
    "## 世界で注目（悪用確認・重大・ランサム）",
    buzz.length
      ? buzz
          .map((i) => {
            const url = worldIssueOpenUrl(i);
            return `- ${i.title} [${i.judgmentLabel}] ${url ?? ""}`;
          })
          .join("\n")
      : "- なし",
    "",
    `## 今月の防御（アプリ記録）`,
    `遮断 ${report.summary.blockedEvents} 回 / 高重要度 ${report.summary.highSeverityEvents} / 送信元 ${report.summary.uniqueSources}`,
    report.coverageNote,
    ...(insights.narrative ?? []),
    recent.length ? recent.join("\n") : "- 防御記録なし",
    "",
    "## 攻撃元（出口の国）の考察",
    commentaries.length ? commentaries.join("\n") : "- まだ国別考察なし",
    "",
    "## カモフラージュ・大元推定",
    ...(origin?.summary ?? ["- 分析なし"]),
    origin?.originLimit ? `限界: ${origin.originLimit}` : "",
    ...(origin?.findings ?? []).slice(0, 6).map((f) => `- ${f.label}: ${f.detail} (${f.count})`),
    "",
    `自動ブロック中: ${report.activeAutoBlocks?.length ?? 0} 件`,
  ]
    .filter((line) => line !== "")
    .join("\n");
}

const SYSTEM = `あなたは AQUA のセキュリティ状況アシスタントです。
ユーザーはプロダクトマネージャーです。専門用語は必要最小限にし、日本語で分かりやすく、しかし薄くならない質で答えてください。

## 根拠の優先順位
1. 「最新スナップショット」（内情・実測）を第一の根拠にする
2. 「最新ウェブ調査」がある場合は、業界・情勢の補足として組み合わせる（スナップショットと矛盾したらスナップショットを優先し、矛盾点を書く）
3. どちらにも無い事実は「このデータにはありません」と言う

## 絶対ルール
- 推測で「侵入された」「安全」「○○国の国家攻撃」と言い切らない
- IP の国は出口であり攻撃者の国籍ではない、と必要なら明記する
- 大本の国の確定はできない、と限界を隠さない
- Next.js / Hono / Express の有無はスナップショットの部品欄に従う
- URL がスナップショットやウェブ調査にあれば、必要なものだけ添える
- 見出し記号 # は使わず、短い段落と「-」箇条書き
- 目安 800〜1800字。途中で切れないよう、結論→根拠→次の一手の順で完結させる`;

export async function answerSecurityStatusChat(input: {
  userId: string;
  message: string;
  history?: SecurityChatTurn[];
  month?: string;
}): Promise<
  | {
      ok: true;
      reply: string;
      model: string;
      askedAt: string;
      usedWeb: boolean;
      snapshot: {
        month: string;
        triageAgeHours: number | null;
        blockedEvents: number;
        stackSummary: string;
      };
    }
  | { ok: false; reason: string }
> {
  if (!isGeminiConfigured()) {
    return { ok: false, reason: "Gemini が未設定のため、セキュリティチャットを使えません。" };
  }

  const message = clip(input.message ?? "", MAX_MESSAGE);
  if (!message) return { ok: false, reason: "質問を入力してください。" };

  const askedAt = new Date().toISOString();
  const month = input.month && /^\d{4}-\d{2}$/.test(input.month)
    ? input.month
    : currentMonthJst();

  let report: SecurityAnalyticsReport;
  try {
    report = await buildSecurityAnalyticsReport(month);
  } catch (error) {
    return {
      ok: false,
      reason:
        error instanceof Error
          ? `最新のセキュリティ状況を読めませんでした: ${error.message}`
          : "最新のセキュリティ状況を読めませんでした。",
    };
  }

  const context = buildSecurityChatContext(report, askedAt);
  const webBrief = await fetchSecurityWebBrief(message);
  const history = (input.history ?? [])
    .filter((h) => h.role === "user" || h.role === "assistant")
    .slice(-MAX_HISTORY)
    .map((h) => `${h.role === "user" ? "ユーザー" : "助手"}: ${clip(h.content, 800)}`)
    .join("\n");

  const prompt = [
    "## 最新スナップショット（内情・これ以外の内部事実は根拠にしない）",
    context,
    webBrief
      ? `\n## 最新ウェブ調査（業界・情勢の補足。内部の件数より優先しない）\n${webBrief}`
      : "\n## 最新ウェブ調査\n今回は取得なし（質問が内情中心、または検索タイムアウト）",
    history ? `\n## 直前の会話\n${history}` : "",
    `\n## 今回の質問\n${message}`,
    "\nスナップショットを主根拠に、ウェブ調査があれば組み合わせて、途切れない完結した回答を書いてください。",
  ].join("\n");

  const result = await generateWithGemini(
    {
      system: SYSTEM,
      messages: [{ role: "user", content: prompt }],
      // 途切れの主因だった上限を上げる（思考モデルでも余裕を残す）
      maxOutputTokens: 4096,
      temperature: 0.25,
    },
    { timeoutMs: 55_000, maxAttempts: 2 },
  );

  if (!result.ok) {
    return { ok: false, reason: result.reason };
  }

  let reply = result.text.replace(/\r/g, "").trim();
  if (result.finishReason === "MAX_TOKENS") {
    reply = `${reply}\n\n（注: 生成が長さ上限に達したため、続きが切れている可能性があります。質問を半分に分けて送ると完結しやすくなります。）`;
  }
  reply = clip(reply, MAX_REPLY);
  if (!reply) {
    return { ok: false, reason: "モデルから空の応答が返りました。" };
  }

  await recordTokenUsage({
    userId: input.userId,
    feature: "security-status-chat",
    model: result.model,
    promptTokens: result.promptTokens,
    completionTokens: result.completionTokens,
  }).catch(() => undefined);

  return {
    ok: true,
    reply,
    model: result.model,
    askedAt,
    usedWeb: Boolean(webBrief),
    snapshot: {
      month: report.month,
      triageAgeHours: report.latestTriage?.ageHours ?? null,
      blockedEvents: report.summary.blockedEvents,
      stackSummary: report.stackInventory.summary,
    },
  };
}
