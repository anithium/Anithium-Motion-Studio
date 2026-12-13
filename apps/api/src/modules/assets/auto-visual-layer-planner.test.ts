import assert from "node:assert/strict";
import test from "node:test";
import { buildAutoVisualLayerPlannerPrompt } from "./auto-visual-layer-planner.js";

const scene = {
  id: "scene-lock",
  title: "Data isolation",
  headline: "KEEP TENANTS SEPARATE",
  body: "Each company's data stays in its own logical space.",
  narration: "Multiple companies share infrastructure while their data remains isolated.",
  visualType: "DIAGRAM",
  visualBrief: "Two data zones connected to a shared server.",
  durationSeconds: 5,
  existingLayerCount: 0,
};

test("foreground planner asks for optional transparent assets rather than forced decoration", () => {
  const prompt = buildAutoVisualLayerPlannerPrompt([scene], "9:16");
  assert.match(prompt, /transparent visual element/);
  assert.match(prompt, /shouldGenerate false/);
  assert.match(prompt, /headline/);
  assert.match(prompt, /scene-lock/);
  assert.match(prompt, /normalized x\/y positions/);
});

test("foreground planner passes current layer count and portrait aspect ratio", () => {
  const prompt = buildAutoVisualLayerPlannerPrompt([{ ...scene, existingLayerCount: 3 }], "9:16");
  assert.match(prompt, /"existingLayerCount":3/);
  assert.match(prompt, /9:16/);
});
