import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { runnerLanes } from "../runner-lanes";
describe("independent job runner", () => {
  it("claims only jobs when separated", () => assert.deepEqual(runnerLanes("jobs"), ["jobs"]));
  it("retains every existing lane by default", () => assert.deepEqual(runnerLanes(undefined), ["grants", "jobs", "freelancer"]));
  it("fails closed for an invalid lane", () => assert.throws(() => runnerLanes("typo")));
});