import assert from "node:assert/strict";
import test from "node:test";
import { fitSceneFrameDurations } from "./render-job.service.js";

test("fits scene durations proportionally to the continuous voiceover duration", () => {
  assert.deepEqual(fitSceneFrameDurations([180, 90, 30], 600), [360, 180, 60]);
  const fitted = fitSceneFrameDurations([180, 90, 30], 347);
  assert.equal(fitted.reduce((sum, frames) => sum + frames, 0), 347);
  assert.ok(fitted.every((frames) => frames >= 1));
});

test("keeps every scene visible when a voiceover duration rounds below scene count", () => {
  const fitted = fitSceneFrameDurations([10, 10, 10, 10], 1);
  assert.deepEqual(fitted, [1, 1, 1, 1]);
});
