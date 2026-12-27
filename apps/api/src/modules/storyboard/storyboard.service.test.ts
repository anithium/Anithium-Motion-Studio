import assert from "node:assert/strict";
import test from "node:test";
import type { GeneratedStoryboardScene } from "@anithium/shared";
import { extractInteractionOutput, fitStoryboardDurations, buildStoryboardPrompt } from "./storyboard.service.js";

function createScene(durationSeconds: number): GeneratedStoryboardScene {
  return {
    title: "Scene",
    headline: "A CLEAR HEADLINE",
    body: "",
    kicker: "",
    narration: "A concise narration line.",
    visualType: "KINETIC_TYPOGRAPHY",
    visualBrief: "Large type animates into view.",
    durationSeconds,
  };
}

test("extracts structured output from Interactions API response", () => {
  assert.equal(extractInteractionOutput({ output_text: "{\"title\":\"Test\"}" }), "{\"title\":\"Test\"}");
});

test("extracts text from model output steps when output_text is absent", () => {
  assert.equal(extractInteractionOutput({
    steps: [
      { type: "user_input", content: [{ type: "text", text: "ignore" }] },
      { type: "model_output", content: [{ type: "text", text: "{\"title\":" }, { type: "text", text: "\"Test\"}" }] },
    ],
  }), "{\"title\":\"Test\"}");
});

test("fits scene durations to the exact requested video length", () => {
  const fitted = fitStoryboardDurations([createScene(4), createScene(7), createScene(9)], 30);
  assert.equal(fitted.reduce((sum, scene) => sum + scene.durationSeconds, 0), 30);
  assert.ok(fitted.every((scene) => scene.durationSeconds >= 1));
});

test("does not create zero-length scenes when normalizing a short runtime", () => {
  const fitted = fitStoryboardDurations([createScene(20), createScene(20), createScene(20)], 15);
  assert.equal(fitted.reduce((sum, scene) => sum + scene.durationSeconds, 0), 15);
  assert.ok(fitted.every((scene) => scene.durationSeconds >= 1));
});

test("prompt includes brand direction and supplied brief constraints", () => {
  const prompt = buildStoryboardPrompt({
    sourceType: "TOPIC",
    topic: "How prompt injection affects AI agents",
    sourceScript: "",
    objective: "Explain three safeguards",
    audience: "Developers",
    platform: "LINKEDIN",
    targetDurationSeconds: 30,
    language: "ENGLISH",
    tone: "EDUCATIONAL",
    motionStyle: "KINETIC_EDITORIAL",
    motionIntensity: "DYNAMIC",
    presenterMode: "NONE",
    callToAction: "Follow ANITHIUM",
  }, "9:16");
  assert.match(prompt, /one of eleven selectable project art directions/i);
  assert.match(prompt, /do not override the project template palette/i);
  assert.match(prompt, /Live Heatmap/i);
  assert.match(prompt, /Motion graphics style: KINETIC_EDITORIAL/i);
  assert.match(prompt, /How prompt injection affects AI agents/);
  assert.match(prompt, /LINKEDIN/);
  assert.match(prompt, /30 seconds/);
  assert.match(prompt, /9:16/);
});


test("script-first prompt preserves the supplied script as the authoritative source", () => {
  const sourceScript = "AI agents ko secure rakhne ke liye least privilege aur human approval zaroori hain.";
  const prompt = buildStoryboardPrompt({
    sourceType: "SCRIPT",
    topic: "",
    sourceScript,
    objective: "Create a clear educational short.",
    audience: "Developers",
    platform: "INSTAGRAM_REELS",
    targetDurationSeconds: 30,
    language: "HINGLISH",
    tone: "EDUCATIONAL",
    motionStyle: "KINETIC_EDITORIAL",
    motionIntensity: "DYNAMIC",
    presenterMode: "NONE",
    callToAction: "Follow ANITHIUM",
  }, "9:16");
  assert.match(prompt, /AUTHORITATIVE USER SCRIPT/);
  assert.ok(prompt.includes(sourceScript));
  assert.match(prompt, /do not add unsupported facts/i);
});
