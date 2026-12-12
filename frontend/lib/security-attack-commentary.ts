import { countryNameJa } from "@/lib/security-attack-insights";
/**
 * 攻撃元（国）の素人向け考察。
 * IP→国は「出口の位置」であり、攻撃者の国籍・大本の国ではない。
 * ここに書くのは「なぜその国が多く見えるか」の業界的な見立てと、観測データからの推定。
 */

export type CountryProfile = {
  code: string;
  /** なぜ出口として多いのか（クラウド拠点・スキャン基盤など） */
  whyOftenSeen: string;
  /** 業界で語られる典型の手口・役割 */
  typicalRole: string;
  /** 世界情勢・セキュリティ業界の文脈（断定ではなく見立て） */
  geopoliticsNote: string;
  /** カモフラージュ／中継出口として使われやすいか */
  oftenProxyExit: boolean;
};

/** 頻出する攻撃出口向けの定型プロファイル（コードがない国は generic） */
export const COUNTRY_PROFILES: Record<string, CountryProfile> = {
  US: {
    code: "US",
    whyOftenSeen:
      "AWS・GCP・Azure・DigitalOcean など大規模クラウドの出口が多く、スキャナーやボットネットがここから出やすいためです。",
    typicalRole: "全世界向けの自動スキャン・クラウド踏み台の出口として最多クラス",
    geopoliticsNote:
      "米国企業のクラウド利用が世界標準のため「米国＝米国の攻撃者」ではありません。出口が米国内のデータセンターに置かれているだけ、という解釈が普通です。",
    oftenProxyExit: true,
  },
  SG: {
    code: "SG",
    whyOftenSeen:
      "アジア向けのクラウド・VPS・CDN のハブで、日本からも遅延が小さくスキャン出口に選ばれやすいです。",
    typicalRole: "アジア太平洋向けの探索・WordPress/管理画面スキャンの中継出口",
    geopoliticsNote:
      "シンガポールは金融・データセンター拠点として知られ、攻撃者コミュニティでもアジア出口としてよく使われます。国策攻撃ではなくインフラの都合である場合が多いです。",
    oftenProxyExit: true,
  },
  CN: {
    code: "CN",
    whyOftenSeen:
      "大量のインターネット接続と、公開されているスキャナ／ボットの出口が多く観測されるためです。",
    typicalRole: "広範囲のポート／管理画面探索、既知脆弱性の一斉試行",
    geopoliticsNote:
      "セキュリティ業界では中国発のスキャンが多いと報告されますが、IPの国だけでは国家関与は断定できません。個人・犯罪グループ・踏み台の可能性もあります。",
    oftenProxyExit: false,
  },
  NL: {
    code: "NL",
    whyOftenSeen:
      "ヨーロッパのホスティング・VPN・安価な VPS が集中し、匿名性の高い出口として使われやすいです。",
    typicalRole: "VPN／プロキシ経由の探索・侵入試行の出口",
    geopoliticsNote:
      "オランダはインターネット交換・ホスティングが強く、攻撃トラフィックの「見かけ上の国」になりやすいことで知られます。",
    oftenProxyExit: true,
  },
  DE: {
    code: "DE",
    whyOftenSeen: "ヨーロッパ向けクラウド・ホスティングの出口が多く、スキャン基盤が置かれやすいです。",
    typicalRole: "ヨーロッパ発の自動探索・脆弱性スキャン",
    geopoliticsNote: "ドイツ国内の攻撃者というより、EU 圏のサーバー出口として見えることが多いです。",
    oftenProxyExit: true,
  },
  RU: {
    code: "RU",
    whyOftenSeen: "ホスティング・ボットネット出口として国際的に多く観測される報告があります。",
    typicalRole: "スキャン・ブルートフォース・既知脆弱性の試行",
    geopoliticsNote:
      "業界レポートではロシア関連インフラからの攻撃が目立つ年もありますが、IP国＝実行主体の国籍ではありません。",
    oftenProxyExit: false,
  },
  KR: {
    code: "KR",
    whyOftenSeen: "東アジアのブロードバンド／クラウド出口から、近隣（日本含む）へのスキャンが見えやすいです。",
    typicalRole: "近隣向けの管理画面・公開 API 探索",
    geopoliticsNote: "地理的に近く遅延が小さいため、日本向け自動探索の出口になりやすいです。",
    oftenProxyExit: false,
  },
  HK: {
    code: "HK",
    whyOftenSeen: "アジアのホスティング・中継拠点としてスキャン出口に使われやすいです。",
    typicalRole: "アジア向けスキャン・中継出口",
    geopoliticsNote: "香港は国際的な接続ハブで、見かけ上の攻撃元として出やすいです。",
    oftenProxyExit: true,
  },
  JP: {
    code: "JP",
    whyOftenSeen:
      "国内クラウド・VPN・自宅回線からの探索、または本人誤操作・ヘルスチェックが混ざることがあります。",
    typicalRole: "国内出口・誤検知・監視サービスの可能性も含む",
    geopoliticsNote:
      "日本からの件数は「国内攻撃」とは限りません。VPN で日本出口を使っている海外攻撃者の可能性もあります。",
    oftenProxyExit: true,
  },
  GB: {
    code: "GB",
    whyOftenSeen: "欧州のクラウド・VPN 出口として使われやすいです。",
    typicalRole: "欧州向けスキャン出口",
    geopoliticsNote: "英国クラウド／VPN の出口として見えることが多いです。",
    oftenProxyExit: true,
  },
  FR: {
    code: "FR",
    whyOftenSeen: "欧州ホスティング出口としてスキャンに使われやすいです。",
    typicalRole: "欧州向け自動探索",
    geopoliticsNote: "フランス国内主体というより EU 圏出口の一形態です。",
    oftenProxyExit: true,
  },
  IN: {
    code: "IN",
    whyOftenSeen: "大規模なインターネット利用者と、クラウド／VPS 出口からの探索が増えている報告があります。",
    typicalRole: "広範囲スキャン・公開面の探索",
    geopoliticsNote: "成長市場のインフラが増え、出口として観測されやすくなっています。",
    oftenProxyExit: false,
  },
  BR: {
    code: "BR",
    whyOftenSeen: "南米のブロードバンド／ボット出口として国際スキャンに混ざることがあります。",
    typicalRole: "ボットネット出口・広範囲探索",
    geopoliticsNote: "ブラジル発のボット活動が国際観測に載ることがあります。",
    oftenProxyExit: false,
  },
  VN: {
    code: "VN",
    whyOftenSeen: "東南アジアの安価な VPS・ブロードバンド出口からの探索が報告されます。",
    typicalRole: "管理画面・CMS 探索",
    geopoliticsNote: "地理的にアジア向けスキャンの出口になりやすいです。",
    oftenProxyExit: false,
  },
  TW: {
    code: "TW",
    whyOftenSeen: "東アジアの接続出口として近隣向けスキャンに使われやすいです。",
    typicalRole: "近隣向け探索",
    geopoliticsNote: "日本・韓国と同様、東アジアの自動探索出口の一角です。",
    oftenProxyExit: false,
  },
};

export type CountryCommentary = {
  country: string;
  code: string | null;
  count: number;
  /** ヒートマップ隣に出す短い予想 */
  whyLikely: string;
  /** 国の特性・情勢コメント */
  profileNote: string;
  /** 観測された手口・場所からの補足 */
  observedNote: string;
  oftenProxyExit: boolean;
};

export type CamouflageSignal =
  | "relay_translate"
  | "relay_archive"
  | "relay_proxy"
  | "spoofed_bot"
  | "multi_country_same_technique"
  | "cloud_ptr"
  | "rotating_sources";

export type CamouflageFinding = {
  signal: CamouflageSignal;
  label: string;
  detail: string;
  count: number;
  countries: string[];
};

export type OriginAnalysisReport = {
  /** ユーザー向けの結論（断定しない） */
  summary: string[];
  findings: CamouflageFinding[];
  /** 大本の国は確定できない、という明示 */
  originLimit: string;
  /** 出口として多い国トップ */
  topExitCountries: Array<{ country: string; code: string | null; count: number; note: string }>;
};

type EventLike = {
  country?: string | null;
  path?: string | null;
  reason?: string | null;
  attackLabel?: string | null;
  technique?: string | null;
  network?: string | null;
  sourceHash?: string | null;
  count?: number | null;
};

type FlowLike = {
  country: string;
  targetLabel: string;
  pathSample: string;
  reasonSample: string;
  count: number;
};

function countryCode(raw: string | null | undefined): string | null {
  const c = (raw || "").trim().toUpperCase();
  if (!c || c === "?" || c === "UNKNOWN" || c === "不明") return null;
  if (/^[A-Z]{2}$/.test(c)) return c;
  return null;
}

/** 観測された攻撃ラベル／経路から一文を作る */
function observedFromFlows(
  country: string,
  flows: FlowLike[],
): string {
  const mine = flows.filter((f) => f.country === country).sort((a, b) => b.count - a.count);
  if (mine.length === 0) return "この国からの詳細な手口内訳はまだ少ないです。";
  const top = mine[0]!;
  const places = [...new Set(mine.map((f) => f.targetLabel))].slice(0, 3).join("・");
  const reason = top.reasonSample || top.pathSample;
  return `観測上は「${places}」への試行が多く、代表例は ${reason || top.pathSample}（${top.count}件）です。`;
}

export function buildCountryCommentaries(input: {
  byCountry: Array<{ country: string; code: string | null; count: number }>;
  flows: FlowLike[];
  limit?: number;
}): CountryCommentary[] {
  const limit = input.limit ?? 8;
  return input.byCountry.slice(0, limit).map((c) => {
    const code = c.code ?? countryCode(c.country);
    const profile = code ? COUNTRY_PROFILES[code] : undefined;
    return {
      country: c.country,
      code,
      count: c.count,
      whyLikely: profile?.whyOftenSeen
        ?? "クラウドや VPS、VPN の出口として世界のスキャナが使いやすい位置にある可能性があります。",
      profileNote: profile
        ? `${profile.typicalRole}。${profile.geopoliticsNote}`
        : "この国向けの定型プロファイルは未整備です。件数だけでは攻撃者の国籍は分かりません。",
      observedNote: observedFromFlows(c.country, input.flows),
      oftenProxyExit: profile?.oftenProxyExit ?? false,
    };
  });
}

function parseNetworkSignals(network: string | null | undefined): CamouflageSignal[] {
  const n = network ?? "";
  const out: CamouflageSignal[] = [];
  if (n.includes("翻訳")) out.push("relay_translate");
  if (n.includes("アーカイブ")) out.push("relay_archive");
  if (n.includes("中継") || n.includes("転送")) out.push("relay_proxy");
  if (n.includes("偽装")) out.push("spoofed_bot");
  return out;
}

const CLOUD_PTR =
  /(amazonaws|googleusercontent|google\.com|azure|microsoft|digitalocean|linode|vultr|ovh|hetzner|cloudflare|akamai)/i;

/**
 * カモフラージュ・大元推定。
 * できること: 中継・偽装・多国分散・クラウド出口の兆候。
 * できないこと: VPN/Tor の向こうの「本当の国籍」の確定。
 */
export function buildOriginAnalysis(input: {
  events: EventLike[];
  byCountry: Array<{ country: string; code: string | null; count: number }>;
  /** インシデント側の逆引きなど（任意） */
  ptrSamples?: Array<{ country: string | null; ptr: string | null; network: string }>;
}): OriginAnalysisReport {
  const findingsMap = new Map<CamouflageSignal, CamouflageFinding>();
  const bump = (
    signal: CamouflageSignal,
    label: string,
    detail: string,
    country: string,
    n = 1,
  ) => {
    const prev = findingsMap.get(signal);
    if (prev) {
      prev.count += n;
      if (country && !prev.countries.includes(country)) prev.countries.push(country);
    } else {
      findingsMap.set(signal, {
        signal,
        label,
        detail,
        count: n,
        countries: country ? [country] : [],
      });
    }
  };

  const techniqueCountries = new Map<string, Set<string>>();
  const sourceCountries = new Map<string, Set<string>>();

  for (const ev of input.events) {
    const country = countryNameJa(countryCode(ev.country) ?? (ev.country?.trim() || null));
    const n = Math.max(1, Number(ev.count) || 1);
    for (const signal of parseNetworkSignals(ev.network)) {
      const label =
        signal === "relay_translate"
          ? "翻訳サービス経由"
          : signal === "relay_archive"
            ? "Webアーカイブ経由"
            : signal === "relay_proxy"
              ? "多段中継の兆候"
              : "検索ロボット名乗りの偽装";
      bump(signal, label, "出口国の手前に中継や偽装がある可能性", country, n);
    }
    const tech = ev.technique || ev.attackLabel || "";
    if (tech) {
      const set = techniqueCountries.get(tech) ?? new Set<string>();
      if (country !== "不明") set.add(country);
      techniqueCountries.set(tech, set);
    }
    if (ev.sourceHash) {
      const set = sourceCountries.get(ev.sourceHash) ?? new Set<string>();
      if (country !== "不明") set.add(country);
      sourceCountries.set(ev.sourceHash, set);
    }
  }

  for (const [tech, countries] of techniqueCountries) {
    if (countries.size >= 3) {
      bump(
        "multi_country_same_technique",
        "同じ手口が複数国から",
        `「${tech}」が ${[...countries].slice(0, 6).join("・")} など ${countries.size} か国から観測。送信元を替えて同じ攻撃を続ける典型パターンです。`,
        [...countries][0] ?? "",
        countries.size,
      );
    }
  }

  let rotating = 0;
  for (const countries of sourceCountries.values()) {
    if (countries.size >= 2) rotating += 1;
  }
  if (rotating > 0) {
    bump(
      "rotating_sources",
      "同一系統の国またぎ",
      `送信元ハッシュ単位で国が切り替わった兆候が ${rotating} 件。VPNやプロキシ網の可能性。`,
      "",
      rotating,
    );
  }

  for (const sample of input.ptrSamples ?? []) {
    if (sample.ptr && CLOUD_PTR.test(sample.ptr)) {
      bump(
        "cloud_ptr",
        "クラウド／VPS 出口（逆引き）",
        `逆引きが ${sample.ptr} のようなホスティング名。実在の個人宅というよりレンタルサーバー出口の可能性が高いです。`,
        countryNameJa(countryCode(sample.country) ?? sample.country),
        1,
      );
    }
    for (const signal of parseNetworkSignals(sample.network)) {
      bump(signal, "インシデント上の中継兆候", sample.network, sample.country ?? "不明", 1);
    }
  }

  const findings = [...findingsMap.values()].sort((a, b) => b.count - a.count);
  const topExitCountries = input.byCountry.slice(0, 5).map((c) => {
    const code = c.code;
    const profile = code ? COUNTRY_PROFILES[code] : undefined;
    return {
      country: c.country,
      code,
      count: c.count,
      note: profile
        ? profile.oftenProxyExit
          ? "中継・クラウド出口として使われやすい国"
          : "出口として多く観測される国（中継とは限らない）"
        : "出口として観測",
    };
  });

  const summary: string[] = [];
  if (findings.length === 0) {
    summary.push(
      "この期間、翻訳サービス経由・ロボット偽装・多国にまたがる同一手口など、明確なカモフラージュ兆候は少ないです。",
    );
  } else {
    summary.push(
      `カモフラージュ／中継の兆候が ${findings.length} 種類見つかりました（最多: ${findings[0]!.label}）。`,
    );
  }
  if (topExitCountries[0]) {
    summary.push(
      `いま最も多い「出口の国」は ${topExitCountries[0].country}（${topExitCountries[0].count}件）。これは攻撃者の国籍ではなく、通信が見えた国です。`,
    );
  }
  summary.push(
    "大本（本当の発信国・組織）を IP だけから確定することはできません。VPN・Tor・クラウド踏み台の向こうは見えません。",
  );

  return {
    summary,
    findings,
    originLimit:
      "限界: アプリが分かるのは「最後の出口の国・中継の痕跡・手口の一致」までです。警察捜査級の帰属（attribution）や、Tor/VPN の向こうの国籍特定はできません。",
    topExitCountries,
  };
}
