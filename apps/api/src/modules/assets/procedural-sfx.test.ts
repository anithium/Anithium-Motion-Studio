import assert from "node:assert/strict";
import test from "node:test";
import { createProceduralSfx, sfxCueKinds } from "./procedural-sfx.js";

test("procedural sound effects produce valid stereo PCM WAV files", () => {
  for (const kind of sfxCueKinds) {
    const result = createProceduralSfx(kind, "scene-1");
    assert.equal(result.buffer.subarray(0, 4).toString("ascii"), "RIFF");
    assert.equal(result.buffer.subarray(8, 12).toString("ascii"), "WAVE");
    assert.equal(result.buffer.readUInt16LE(22), 2);
    assert.equal(result.buffer.readUInt32LE(24), 48_000);
    assert.equal(result.buffer.readUInt16LE(34), 16);
    assert.equal(result.buffer.readUInt32LE(40), result.buffer.length - 44);
    assert.ok(result.durationSeconds > 0);
  }
});

test("procedural effects are deterministic for a scene seed and distinct across effect types", () => {
  const first = createProceduralSfx("WHOOSH", "scene-a");
  const repeated = createProceduralSfx("WHOOSH", "scene-a");
  const other = createProceduralSfx("IMPACT", "scene-a");
  assert.deepEqual(first.buffer, repeated.buffer);
  assert.notDeepEqual(first.buffer, other.buffer);
});

test("different scene seeds produce distinct original effect variants", () => {
  assert.notDeepEqual(
    createProceduralSfx("DIGITAL", "scene-one").buffer,
    createProceduralSfx("DIGITAL", "scene-two").buffer,
  );
});
