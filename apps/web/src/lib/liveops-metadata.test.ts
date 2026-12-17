import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { liveOpsMetadata } from "./liveops-metadata";

test("only a consented, complete served assignment contributes Money metadata", () => {
  const servedLiveOps = { subjectId: "visitor", manifestVersion: "v7", slot: "ignored" };
  assert.deepEqual(liveOpsMetadata({ servedLiveOps }, true), {
    liveops_product_slug: "anymd", liveops_subject_id: "visitor", liveops_manifest_version: "v7",
  });
  assert.deepEqual(liveOpsMetadata({ servedLiveOps }, false), {});
  assert.deepEqual(liveOpsMetadata(undefined, true), {});
  assert.deepEqual(liveOpsMetadata({ servedLiveOps: { subjectId: "visitor" } }, true), {});
});

test("no browser Ads or Meta purchase sender exists in any consent branch", () => {
  for (const file of ["./analytics.ts", "../routes/pro/thanks.tsx"]) {
    const source = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.doesNotMatch(source, /["']conversion["']|\bfbq\b|purchaseSendTo/);
  }
});
