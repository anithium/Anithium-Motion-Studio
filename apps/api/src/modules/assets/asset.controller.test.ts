import assert from "node:assert/strict";
import test from "node:test";
import { parseSingleByteRange } from "./asset.controller.js";

test("parses standard, open-ended and suffix byte ranges", () => {
  assert.deepEqual(parseSingleByteRange("bytes=0-99", 1000), { start: 0, end: 99 });
  assert.deepEqual(parseSingleByteRange("bytes=100-", 1000), { start: 100, end: 999 });
  assert.deepEqual(parseSingleByteRange("bytes=-100", 1000), { start: 900, end: 999 });
  assert.deepEqual(parseSingleByteRange("bytes=900-1200", 1000), { start: 900, end: 999 });
});

test("distinguishes absent ranges from invalid and unsatisfiable ranges", () => {
  assert.equal(parseSingleByteRange(undefined, 1000), undefined);
  assert.equal(parseSingleByteRange("bytes=1000-1001", 1000), null);
  assert.equal(parseSingleByteRange("bytes=10-5", 1000), null);
  assert.equal(parseSingleByteRange("bytes=0-1,4-5", 1000), null);
  assert.equal(parseSingleByteRange("items=0-5", 1000), null);
  assert.equal(parseSingleByteRange("bytes=-0", 1000), null);
});
