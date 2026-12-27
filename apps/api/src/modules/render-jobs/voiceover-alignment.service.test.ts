import assert from "node:assert/strict";
import test from "node:test";
import { renderManifestSchema } from "@anithium/shared";
import {
  alignVoiceoverManifest,
  buildWhisperArgs,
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

  const firstCaptions = aligned.scenes[0]!.captionSegments ?? [];
  const secondCaptions = aligned.scenes[1]!.captionSegments ?? [];
  assert.deepEqual(firstCaptions.map((caption) => caption.text), ["Protect", "the", "API."]);
  assert.equal(firstCaptions[0]?.startSeconds, 0);
  assert.equal(firstCaptions[1]?.startSeconds, 0.3);
  assert.equal(firstCaptions[2]?.startSeconds, 0.42);
  assert.deepEqual(secondCaptions.map((caption) => caption.text), ["Use", "least", "privilege."]);
  assert.ok((secondCaptions[0]?.startSeconds ?? 0) > 0);
  assert.ok(firstCaptions.every((caption) => caption.endSeconds > caption.startSeconds));
  assert.ok(secondCaptions.every((caption) => caption.endSeconds > caption.startSeconds));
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

test("builds a Whisper command that uses word-level SRT timestamps and automatic language detection", () => {
  const args = buildWhisperArgs("/models/ggml-base.bin", "/tmp/voice.wav", "/tmp/alignment", 2);
  assert.ok(args.includes("-sow"), "Whisper must split the output on words.");
  assert.ok(args.includes("-osrt"), "The alignment pipeline consumes SRT timestamps.");
  assert.ok(args.includes("-l") && args[args.indexOf("-l") + 1] === "auto");
  assert.ok(!args.includes("-ml"), "A one-character max length must not fragment speech tokens.");
});
