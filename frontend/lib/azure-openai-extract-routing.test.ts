import assert from "node:assert/strict";
import {
  getAzureOpenAiDeployment,
  getAzureOpenAiExtractDeployment,
  isAzureOpenAiReasoningLikeDeployment,
} from "./server/azure-openai";
import { getWorkRelationsAzureDeployment } from "./server/work-relations-ai";

const KEYS = [
  "AZURE_OPENAI_DEPLOYMENT",
  "AZURE_OPENAI_DEPLOYMENT_FAST",
  "AZURE_OPENAI_DEPLOYMENT_DOMESTIC",
  "AZURE_OPENAI_DEPLOYMENT_DOMESTIC_FAST",
  "SOLUNA_OPENAI_DEPLOYMENT_FAST",
  "SOLUNA_OPENAI_DEPLOYMENT",
] as const;

const saved = new Map<string, string | undefined>();
for (const key of KEYS) saved.set(key, process.env[key]);

function restoreEnv(): void {
  for (const key of KEYS) {
    const value = saved.get(key);
    if (value == null) delete process.env[key];
    else process.env[key] = value;
  }
}

try {
  process.env.AZURE_OPENAI_DEPLOYMENT = "stock-advice";
  process.env.AZURE_OPENAI_DEPLOYMENT_FAST = "aqua-cheap";
  process.env.AZURE_OPENAI_DEPLOYMENT_DOMESTIC = "stock-advice";
  delete process.env.AZURE_OPENAI_DEPLOYMENT_DOMESTIC_FAST;
  delete process.env.SOLUNA_OPENAI_DEPLOYMENT_FAST;
  delete process.env.SOLUNA_OPENAI_DEPLOYMENT;

  assert.equal(getAzureOpenAiDeployment(), "stock-advice");
  assert.equal(getAzureOpenAiExtractDeployment(), "aqua-cheap");
  assert.equal(getWorkRelationsAzureDeployment(), "aqua-cheap");
  assert.equal(isAzureOpenAiReasoningLikeDeployment("aqua-cheap"), true);
  assert.equal(isAzureOpenAiReasoningLikeDeployment("stock-advice"), false);

  process.env.AZURE_OPENAI_DEPLOYMENT_DOMESTIC_FAST = "aqua-cheap";
  process.env.AZURE_OPENAI_DEPLOYMENT_FAST = "stock-advice";
  assert.equal(getAzureOpenAiExtractDeployment(), "aqua-cheap");
  assert.equal(getWorkRelationsAzureDeployment(), "aqua-cheap");

  console.log("azure-openai-extract-routing.test.ts: ok");
} finally {
  restoreEnv();
}
