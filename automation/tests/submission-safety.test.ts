import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
describe("grant submission never invents required answers", () => {
  const runner = readFileSync(new URL("../autofill-runner.ts", import.meta.url), "utf8");
  it("removes unmatched-answer fallback entirely", () => {
    assert.equal(runner.includes("autoFillRequired"), false);
    assert.equal(runner.includes("buildProfileAnswers"), false);
  });
  it("does not automatically certify declarations or eligibility", () => {
    assert.equal(runner.includes("acceptDeclarations"), false);
  });
  it("blocks final submit when required answers are missing or inspection fails", () => {
    assert.ok(runner.includes('page.evaluate(requiredAnswerBlockers).catch(() => ["Required answers could not be verified"])'));
    const gate = runner.indexOf('if (missing.length > 0)');
    assert.ok(gate > 0);
    assert.ok(runner.indexOf('blocker: "incomplete_fields"', gate) < runner.indexOf('await clickFinalSubmit(page)', gate));
  });
});