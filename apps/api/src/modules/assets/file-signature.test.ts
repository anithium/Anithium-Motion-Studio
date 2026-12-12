import assert from "node:assert/strict";
import test from "node:test";
import { matchesFileSignature, sanitizeOriginalFilename, supportedAssetTypes } from "./file-signature.js";

test("accepts a file header matching a JPEG declaration", () => {
  assert.equal(
    matchesFileSignature("image/jpeg", Buffer.from([0xff, 0xd8, 0xff, 0xe0])),
    true,
  );
});

test("rejects a PNG declaration when content is not a PNG", () => {
  assert.equal(
    matchesFileSignature("image/png", Buffer.from("not-an-image")),
    false,
  );
});

test("recognizes WebM and MP4 container signatures", () => {
  assert.equal(
    matchesFileSignature("video/webm", Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01])),
    true,
  );
  assert.equal(
    matchesFileSignature("video/mp4", Buffer.from("0000ftypisom")),
    true,
  );
});

test("recognizes common audio and font signatures", () => {
  assert.equal(matchesFileSignature("audio/wav", Buffer.from("RIFF0000WAVE")), true);
  assert.equal(matchesFileSignature("audio/mpeg", Buffer.from("ID3\u0004\u0000")), true);
  assert.equal(matchesFileSignature("font/woff2", Buffer.from("wOF2")), true);
  assert.equal(matchesFileSignature("font/ttf", Buffer.from([0x00, 0x01, 0x00, 0x00])), true);
});

test("unsupported MIME types cannot be uploaded", () => {
  assert.equal(Object.hasOwn(supportedAssetTypes, "image/svg+xml"), false);
  assert.equal(Object.hasOwn(supportedAssetTypes, "application/pdf"), false);
});

test("sanitizes uploaded names and removes path components/control characters", () => {
  assert.equal(sanitizeOriginalFilename("../../private\u0000/portrait.png"), "portrait.png");
  assert.equal(sanitizeOriginalFilename(""), "uploaded-file");
});
