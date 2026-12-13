import assert from "node:assert/strict";
import test from "node:test";
import {
  buildLyriaMusicPrompt,
  decodeLyriaMusicOutput,
} from "./lyria-music-generation.js";

const mp3 = Buffer.alloc(8192, 0x55);
mp3[0] = 0x49;
mp3[1] = 0x44;
mp3[2] = 0x33;

test("decodes Lyria audio blocks from the Interactions API", () => {
  const result = decodeLyriaMusicOutput({
    steps: [{
      type: "model_output",
      content: [{
        type: "audio",
        mime_type: "audio/mpeg",
        data: mp3.toString("base64"),
      }],
    }],
  });
  assert.ok(result);
  assert.equal(result.mimeType, "audio/mpeg");
  assert.deepEqual(result.buffer, mp3);
});

test("supports output_audio payloads and rejects unsupported formats", () => {
  assert.ok(decodeLyriaMusicOutput({
    output_audio: { mime_type: "audio/mpeg", data: mp3.toString("base64") },
  }));
  assert.equal(decodeLyriaMusicOutput({
    output_audio: { mime_type: "audio/wav", data: mp3.toString("base64") },
  }), null);
});

test("music prompt asks for a full instrumental arrangement with voiceover space", () => {
  const prompt = buildLyriaMusicPrompt(
    "Cybersecurity for AI agents",
    ["Protect your agents from indirect prompt injection.", "Secure actions, not just the model."],
    42,
    "HIGH_ENERGY",
  );
  assert.match(prompt, /42 seconds/);
  assert.match(prompt, /Instrumental only/);
  assert.match(prompt, /No vocals/);
  assert.match(prompt, /voiceover/);
  assert.match(prompt, /Cybersecurity for AI agents/);
  assert.match(prompt, /propulsive energy/);
});
