import assert from "node:assert/strict";
import test from "node:test";
import { parseAssetSourceMetadata, parseSingleByteRange } from "./asset.controller.js";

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


test("validates and normalises uploaded asset source metadata", () => {
  assert.deepEqual(parseAssetSourceMetadata({}), { license: "UNVERIFIED" });
  assert.deepEqual(parseAssetSourceMetadata({
    license: "PEXELS",
    sourceUrl: "https://www.pexels.com/video/example",
    attribution: "Creator name",
  }), {
    license: "PEXELS",
    sourceUrl: "https://www.pexels.com/video/example",
    attribution: "Creator name",
  });
  assert.deepEqual(parseAssetSourceMetadata({
    license: "ORIGINAL",
    sourceUrl: "  https://example.com/asset  ",
    attribution: "  Created in-house  ",
  }), {
    license: "ORIGINAL",
    sourceUrl: "https://example.com/asset",
    attribution: "Created in-house",
  });
});

test("rejects unsupported licences, unsafe source URLs and oversized attribution", () => {
  assert.throws(() => parseAssetSourceMetadata({ license: "FREE_FOR_ALL" }), /licence/i);
  assert.throws(() => parseAssetSourceMetadata({ sourceUrl: "javascript:alert(1)" }), /HTTP and HTTPS/i);
  assert.throws(() => parseAssetSourceMetadata({ sourceUrl: "not a URL" }), /valid source URL/i);
  assert.throws(() => parseAssetSourceMetadata({ attribution: "x".repeat(301) }), /300 characters/i);
});
