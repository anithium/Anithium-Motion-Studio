import assert from "node:assert/strict";
import test from "node:test";
import { renderManifestSchema } from "@anithium/shared";
import {
  alignVoiceoverManifest,
  parseWhisperSrt,
} from "./voiceover-alignment.service.js";

const sampleSrt = `1
00:00:00,000 --> 00:00:00,300
Protect

2
00:00:00,300 --> 00:00:00,420
the

3
00:00:00,420 --> 00:00:00,900
API.

4
00:00:01,100 --> 00:00:01,350
Use

5
00:00:01,350 --> 00:00:01,700
least

6
00:00:01,700 --> 00:00:02,200
privilege.
`;

test("parses Whisper SRT into sorted word-level timing entries", () => {
  const words = parseWhisperSrt(sampleSrt);
  assert.deepEqual(words.map((word) => word.text), ["Protect", "the", "API.", "Use", "least", "privilege."]);
  assert.equal(words[0]?.startSeconds, 0);
  assert.equal(words[2]?.endSeconds, 0.9);
  assert.equal(words[3]?.startSeconds, 1.1);
});

test("aligns scene durations and captions to local speech timestamps", () => {
  const manifest = renderManifestSchema.parse({
    version: 1,
    width: 1080,
    height: 1920,
    fps: 30,
    voiceoverTrack: {
      storageKey: "audios/project-voiceover.wav",
      mimeType: "audio/wav",
      durationSeconds: 2.5,
    },
    scenes: [
      {
        id: "scene-one",
        headline: "PROTECT THE API",
        narration: "Protect the API.",
        durationFrames: 60,
      },
      {
        id: "scene-two",
        headline: "USE LEAST PRIVILEGE",
        narration: "Use least privilege.",
        durationFrames: 60,
      },
    ],
  });

  const aligned = alignVoiceoverManifest(manifest, parseWhisperSrt(sampleSrt));
  assert.equal(aligned.scenes.reduce((sum, scene) => sum + scene.durationFrames, 0), 75);
  assert.ok(aligned.scenes[0]!.durationFrames < aligned.scenes[1]!.durationFrames);

  const firstCaption = aligned.scenes[0]!.captionSegments?.[0];
  const secondCaption = aligned.scenes[1]!.captionSegments?.[0];
  assert.equal(firstCaption?.text, "Protect the API.");
  assert.equal(firstCaption?.startSeconds, 0);
  assert.ok((firstCaption?.endSeconds ?? 0) <= 1);
  assert.equal(secondCaption?.text, "Use least privilege.");
  assert.ok((secondCaption?.startSeconds ?? 0) >= 0);
});

test("keeps existing estimated scene timing when no speech timestamps are available", () => {
  const manifest = renderManifestSchema.parse({
    version: 1,
    width: 1080,
    height: 1920,
    fps: 30,
    voiceoverTrack: {
      storageKey: "audios/project-voiceover.wav",
      mimeType: "audio/wav",
      durationSeconds: 4,
    },
    scenes: [
      { id: "one", headline: "FIRST", narration: "First spoken line.", durationFrames: 60 },
      { id: "two", headline: "SECOND", narration: "Second spoken line.", durationFrames: 60 },
    ],
  });
  const unchanged = alignVoiceoverManifest(manifest, []);
  assert.deepEqual(unchanged, manifest);
});
