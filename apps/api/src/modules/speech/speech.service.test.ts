import assert from "node:assert/strict";
import test from "node:test";
import { projectVoiceoverAlignmentSchema } from "@anithium/shared";
import { AppError } from "../../errors/app-error.js";
import {
  buildProjectVoiceoverNarration,
  buildTtsInteractionRequest,
  extractGeneratedWav,
} from "./speech.service.js";

function createWavFixture(pcmBytes = 12000): Buffer {
  const wav = Buffer.alloc(44 + pcmBytes);
  wav.write("RIFF", 0, "ascii");
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVE", 8, "ascii");
  wav.write("fmt ", 12, "ascii");
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(24000, 24);
  wav.writeUInt32LE(48000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36, "ascii");
  wav.writeUInt32LE(pcmBytes, 40);
  return wav;
}

test("Gemini TTS request uses the documented Interactions API schema and selected voice", () => {
  const request = buildTtsInteractionRequest({
    narration: "A clear narration.",
    voice: "Kore",
    style: "confident and warm",
  }, "gemini-3.8-flash-lite-tts");

  assert.equal(request.model, "gemini-3.8-flash-lite-tts");
  assert.deepEqual(request.response_format, { type: "audio" });
  const input = request.input as Array<{ content: Array<{ text: string; annotations: Array<{ style: string }> }> }>;
  assert.equal(input[0]?.content[0]?.text, "A clear narration.");
  assert.equal(input[0]?.content[0]?.annotations[0]?.style, "confident and warm");
  assert.deepEqual(request.generation_config, { speech_config: [{ voice: "Kore" }] });

  const naturalRequest = buildTtsInteractionRequest({
    narration: "A natural spoken sentence.",
    voice: "Iapetus",
    style: "",
  }, "gemini-3.8-flash-tts");
  const naturalPart = (naturalRequest.input as Array<{ content: Array<Record<string, unknown>> }>)[0]?.content[0];
  assert.equal("annotations" in (naturalPart ?? {}), false);
});

test("keeps the master script verbatim without inserting synthetic words between scenes", () => {
  const narration = buildProjectVoiceoverNarration([
    "  First scene ends here. ",
    "",
    "Second scene starts here.",
  ]);
  assert.equal(narration, "First scene ends here.\n\nSecond scene starts here.");
  assert.doesNotMatch(narration, /short pause/i);
  assert.equal(buildProjectVoiceoverNarration(["One scene only."]), "One scene only.");
});

test("validates persisted word timings against each scene's frame boundaries", () => {
  const valid = projectVoiceoverAlignmentSchema.safeParse({
    version: 1,
    fps: 30,
    scenes: [{
      sceneId: "scene-one",
      durationFrames: 30,
      captionSegments: [
        { text: "Hello", startSeconds: 0, endSeconds: 0.2 },
        { text: "world.", startSeconds: 0.2, endSeconds: 0.6 },
      ],
    }],
  });
  assert.equal(valid.success, true);

  const overlapping = projectVoiceoverAlignmentSchema.safeParse({
    version: 1,
    fps: 30,
    scenes: [{
      sceneId: "scene-one",
      durationFrames: 30,
      captionSegments: [
        { text: "Hello", startSeconds: 0, endSeconds: 0.3 },
        { text: "world.", startSeconds: 0.2, endSeconds: 0.6 },
      ],
    }],
  });
  assert.equal(overlapping.success, false);
});

test("Gemini TTS response extracts a playable PCM WAV file from the model output step", () => {
  const wav = createWavFixture();
  const payload = {
    steps: [
      { type: "model_output", content: [{ type: "text", text: "ignored" }] },
      { type: "model_output", content: [{ type: "audio", data: wav.toString("base64") }] },
    ],
  };
  assert.deepEqual(extractGeneratedWav(payload), wav);
});

test("Gemini TTS rejects responses without audio, PCM samples or complete WAV chunks", () => {
  assert.throws(
    () => extractGeneratedWav({ steps: [{ type: "model_output", content: [{ type: "text", text: "no audio" }] }] }),
    (error: unknown) => error instanceof AppError && error.code === "GEMINI_TTS_AUDIO_MISSING",
  );

  const invalidWav = Buffer.from("not a wav").toString("base64");
  assert.throws(
    () => extractGeneratedWav({ output_audio: { data: invalidWav } }),
    (error: unknown) => error instanceof AppError && error.code === "GEMINI_TTS_AUDIO_INVALID",
  );

  const emptyWav = createWavFixture(0);
  assert.throws(
    () => extractGeneratedWav({ output_audio: { data: emptyWav.toString("base64") } }),
    (error: unknown) => error instanceof AppError && error.code === "GENERATED_AUDIO_INVALID",
  );

  const truncated = createWavFixture();
  truncated.writeUInt32LE(100000, 40);
  assert.throws(
    () => extractGeneratedWav({ output_audio: { data: truncated.toString("base64") } }),
    (error: unknown) => error instanceof AppError && error.code === "GENERATED_AUDIO_INVALID",
  );
});
