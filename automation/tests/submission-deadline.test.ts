import { it } from "node:test";
import assert from "node:assert/strict";
import { canFinalizeGrant } from "../submission-deadline";
it("never clicks final submit after cutoff or when the server refuses permission", () => {
  assert.equal(canFinalizeGrant({ allowed: true, deadline_at: 1001 }, 1000), true);
  assert.equal(canFinalizeGrant({ allowed: true, deadline_at: 1000 }, 1000), false);
  assert.equal(canFinalizeGrant({ allowed: true, deadline_at: 999 }, 1000), false);
  assert.equal(canFinalizeGrant({ allowed: false, deadline_at: null }, 1000), false);
  assert.equal(canFinalizeGrant({ allowed: true, deadline_at: NaN }, 1000), false);
  assert.equal(canFinalizeGrant({ allowed: true, deadline_at: null }, 1000), true);
});