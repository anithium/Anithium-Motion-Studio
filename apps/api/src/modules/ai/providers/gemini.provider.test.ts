import assert from "node:assert/strict";
import test from "node:test";
import {
  buildGeminiInteractionBody,
  parseGeminiCredentialPool,
} from "./gemini.provider.js";

test("uses one Gemini API key for all generation tasks by default", () => {
  assert.deepEqual(parseGeminiCredentialPool("primary-key", "", ""), [
    { apiKey: "primary-key", projectId: "primary" },
  ]);
});

test("enables failover only for keys mapped to distinct Google projects", () => {
  assert.deepEqual(
    parseGeminiCredentialPool("key-a", "key-b,key-c", "project-a,project-b,project-c"),
    [
      { apiKey: "key-a", projectId: "project-a" },
      { apiKey: "key-b", projectId: "project-b" },
      { apiKey: "key-c", projectId: "project-c" },
    ],
  );
});

test("deduplicates credentials that belong to the same Google project", () => {
  assert.deepEqual(
    parseGeminiCredentialPool("key-a", "key-b,key-c", "project-a,project-a,project-c"),
    [
      { apiKey: "key-a", projectId: "project-a" },
      { apiKey: "key-c", projectId: "project-c" },
    ],
  );
});

test("does not pretend multiple keys in one project provide extra quota", () => {
  assert.deepEqual(
    parseGeminiCredentialPool("primary", "secondary", "same-project,same-project"),
    [{ apiKey: "primary", projectId: "same-project" }],
  );
});

test("disables key rotation when an additional key has no distinct project mapping", () => {
  assert.deepEqual(
    parseGeminiCredentialPool("primary", "unmapped-secondary", "primary-project"),
    [{ apiKey: "primary", projectId: "primary-project" }],
  );
});

test("one Gemini adapter builds requests for both structured text and speech", () => {
  const storyboard = buildGeminiInteractionBody({
    task: "structured-text",
    model: "gemini-3.5-flash-lite",
    prompt: "Create a storyboard.",
    schema: { type: "object", properties: { title: { type: "string" } } },
  });
  assert.equal(storyboard.model, "gemini-3.5-flash-lite");
  assert.equal(storyboard.store, false);
  assert.deepEqual(storyboard.response_format, {
    type: "text",
    mime_type: "application/json",
    schema: { type: "object", properties: { title: { type: "string" } } },
  });

  const voice = buildGeminiInteractionBody({
    task: "speech",
    model: "gemini-3.8-flash-lite-tts",
    text: "AI agents ko safe rakhna zaroori hai.",
    voice: "Iapetus",
    style: "clear Hinglish narration",
  });
  assert.equal(voice.model, "gemini-3.8-flash-lite-tts");
  assert.deepEqual(voice.response_format, { type: "audio" });
  const input = voice.input as Array<{ content: Array<{ text: string }> }>;
  assert.equal(input[0]?.content[0]?.text, "AI agents ko safe rakhna zaroori hai.");
});
