/**
 * Run: npx --yes tsx lib/security-attack-commentary.test.ts
 */
import assert from "node:assert/strict";
import {
  buildCountryCommentaries,
  buildOriginAnalysis,
} from "./security-attack-commentary";

const commentaries = buildCountryCommentaries({
  byCountry: [
    { country: "シンガポール", code: "SG", count: 12 },
    { country: "アメリカ合衆国", code: "US", count: 5 },
  ],
  flows: [
    {
      country: "シンガポール",
      targetLabel: "画面・静的パス",
      pathSample: "/wp-admin/install.php",
      reasonSample: "設定ファイル・管理画面の探索",
      count: 8,
    },
  ],
});
assert.equal(commentaries.length, 2);
assert.match(commentaries[0]!.whyLikely, /クラウド|ハブ|スキャン/);
assert.equal(commentaries[0]!.oftenProxyExit, true);
assert.match(commentaries[0]!.observedNote, /管理画面|探索|画面/);

const origin = buildOriginAnalysis({
  byCountry: [
    { country: "シンガポール", code: "SG", count: 4 },
    { country: "アメリカ合衆国", code: "US", count: 3 },
    { country: "オランダ", code: "NL", count: 2 },
  ],
  events: [
    { country: "SG", technique: "config_probe", network: "翻訳サービス経由", sourceHash: "a", count: 1 },
    { country: "US", technique: "config_probe", network: "直接", sourceHash: "b", count: 1 },
    { country: "NL", technique: "config_probe", network: "Googlebotを名乗る偽装の疑い", sourceHash: "c", count: 1 },
  ],
  ptrSamples: [{ country: "US", ptr: "ec2-1-2-3-4.compute-1.amazonaws.com", network: "直接" }],
});
assert.ok(origin.findings.some((f) => f.signal === "relay_translate"));
assert.ok(origin.findings.some((f) => f.signal === "spoofed_bot"));
assert.ok(origin.findings.some((f) => f.signal === "multi_country_same_technique"));
assert.ok(origin.findings.some((f) => f.signal === "cloud_ptr"));
assert.match(origin.originLimit, /国籍特定|帰属|できません/);
assert.match(origin.summary.join(" "), /出口|カモフラ|国籍|確定/);

console.log("security-attack-commentary.test.ts: ok");

