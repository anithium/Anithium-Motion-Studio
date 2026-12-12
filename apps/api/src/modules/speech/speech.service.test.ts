import assert from "node:assert/strict";
import test from "node:test";
import { AppError } from "../../errors/app-error.js";
import {
  buildTtsInteractionRequest,
  extractGeneratedWav,
} from "./speech.service.js";

function createWavFixture(): Buffer {
  const wav = Buffer.alloc(48);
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
  wav.writeUInt32LE(4, 40);
  return wav;
}

test("Gemini TTS request uses the Interactions API schema and selected voice", () => {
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
});

test("Gemini TTS response extracts a WAV file from the last model output step", () => {
  const wav = createWavFixture();
  const payload = {
    steps: [
      { type: "model_output", content: [{ type: "text", text: "ignored" }] },
      { type: "model_output", content: [{ type: "audio", data: wav.toString("base64") }] },
    ],
  };
  assert.deepEqual(extractGeneratedWav(payload), wav);
});

test("Gemini TTS rejects a response without valid WAV audio", () => {
  assert.throws(
    () => extractGeneratedWav({ steps: [{ type: "model_output", content: [{ type: "text", text: "no audio" }] }] }),
    (error: unknown) => error instanceof AppError && error.code === "GEMINI_TTS_AUDIO_MISSING",
  );
  assert.throws(
    () => extractGeneratedWav({ output_audio: { data: Buffer.from("not a wav").toString("base64") } }),
    (error: unknown) => error instanceof AppError && error.code === "GEMINI_TTS_AUDIO_INVALID",
  );
});
