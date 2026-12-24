import assert from "node:assert/strict";
import test from "node:test";
import {
  buildGeminiInteractionBody,
  GeminiProvider,
  parseGeminiCredentialPool,
} from "./gemini.provider.js";

const structuredRequest = {
  task: "structured-text" as const,
  model: "gemini-3.5-flash-lite",
  prompt: "Create a storyboard.",
  schema: { type: "object", properties: { title: { type: "string" } } },
};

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
  const storyboard = buildGeminiInteractionBody(structuredRequest);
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
  const input = voice.input as Array<{ content: Array<{ text: string; annotations?: Array<{ type: string; style: string }> }> }>;
  assert.equal(input[0]?.content[0]?.text, "AI agents ko safe rakhna zaroori hai.");
  assert.deepEqual(input[0]?.content[0]?.annotations, [{ type: "speech_metadata", style: "clear Hinglish narration" }]);

  const naturalVoice = buildGeminiInteractionBody({
    task: "speech",
    model: "gemini-3.8-flash-tts",
    text: "This should sound like a person speaking naturally.",
    voice: "Iapetus",
    style: "",
  });
  const naturalPart = (naturalVoice.input as Array<{ content: Array<Record<string, unknown>> }>)[0]?.content[0];
  assert.equal(naturalPart?.text, "This should sound like a person speaking naturally.");
  assert.equal("annotations" in (naturalPart ?? {}), false, "Natural mode must not force extra acting instructions.");
});

test("builds Gemini native image generation requests with scene aspect ratio and 1K output", () => {
  const image = buildGeminiInteractionBody({
    task: "image",
    model: "gemini-nano-banana-3",
    prompt: "A refined server architecture illustration.",
    aspectRatio: "9:16",
  });
  assert.equal(image.model, "gemini-nano-banana-3");
  assert.deepEqual(image.input, [{ type: "text", text: "A refined server architecture illustration." }]);
  assert.deepEqual(image.response_format, {
    type: "image",
    mime_type: "image/png",
    aspect_ratio: "9:16",
    image_size: "1K",
  });
});

test("requests transparent 2K square PNGs for AI-generated foreground stickers", () => {
  const image = buildGeminiInteractionBody({
    task: "image",
    model: "gemini-nano-banana-3",
    prompt: "A clean isolated shield symbol.",
    aspectRatio: "9:16",
    transparentBackground: true,
  });
  assert.deepEqual(image.response_format, {
    type: "image",
    mime_type: "image/png",
    background: "transparent",
    aspect_ratio: "1:1",
    image_size: "2K",
  });
});

for (const quotaStatus of [401, 403, 429]) {
  test("fails over to the next Google project after HTTP " + quotaStatus, async () => {
    const usedKeys: string[] = [];
    const provider = new GeminiProvider({
      loadCredentials: () => [
        { apiKey: "project-a-key", projectId: "project-a" },
        { apiKey: "project-b-key", projectId: "project-b" },
      ],
      fetchImpl: async (_input, init) => {
        usedKeys.push(new Headers(init?.headers).get("x-goog-api-key") ?? "");
        return usedKeys.length === 1
          ? new Response("provider limit", { status: quotaStatus })
          : new Response(JSON.stringify({ output_text: "{}" }), { status: 200 });
      },
      warningLogger: () => undefined,
    });

    const response = await provider.generate(structuredRequest, 10_000);
    assert.equal(response.status, 200);
    assert.deepEqual(usedKeys, ["project-a-key", "project-b-key"]);
  });
}

test("does not rotate keys for non-quota server errors", async () => {
  const usedKeys: string[] = [];
  const provider = new GeminiProvider({
    loadCredentials: () => [
      { apiKey: "project-a-key", projectId: "project-a" },
      { apiKey: "project-b-key", projectId: "project-b" },
    ],
    fetchImpl: async (_input, init) => {
      usedKeys.push(new Headers(init?.headers).get("x-goog-api-key") ?? "");
      return new Response("provider failure", { status: 503 });
    },
    warningLogger: () => undefined,
  });

  const response = await provider.generate(structuredRequest, 10_000);
  assert.equal(response.status, 503);
  assert.deepEqual(usedKeys, ["project-a-key"]);
});
