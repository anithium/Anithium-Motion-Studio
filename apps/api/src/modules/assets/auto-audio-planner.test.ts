import assert from "node:assert/strict";
import test from "node:test";
import {
  buildAutoAudioPlannerPrompt,
  buildFallbackSfxCues,
} from "./auto-audio-planner.js";

const scenes = [
  { id: "hook", title: "Security alert", headline: "YOUR AGENT CAN BE MANIPULATED", narration: "An AI agent can be manipulated.", visualType: "KINETIC_TYPOGRAPHY", visualBrief: null, durationSeconds: 4, startSeconds: 0 },
  { id: "interface", title: "Tool access", headline: "LIMIT TOOL PERMISSIONS", narration: "Restrict the tools an agent can use.", visualType: "ANIMATED_INTERFACE", visualBrief: null, durationSeconds: 5, startSeconds: 4 },
  { id: "network", title: "Data flow", headline: "WATCH THE DATA FLOW", narration: "Monitor sensitive data movement.", visualType: "DIAGRAM", visualBrief: null, durationSeconds: 5, startSeconds: 9 },
];

test("fallback SFX plan uses scene semantics and stays within cue limits", () => {
  const cues = buildFallbackSfxCues(scenes, 2);
  assert.equal(cues.length, 2);
  assert.equal(cues[0]?.kind, "IMPACT");
  assert.equal(cues[1]?.kind, "DIGITAL");
  assert.ok(cues.every((cue) => cue.volume <= 0.3));
  assert.ok(cues.every((cue) => cue.offsetSeconds >= 0));
});

test("audio planner prompt limits density and separates SFX from music", () => {
  const prompt = buildAutoAudioPlannerPrompt(scenes);
  assert.match(prompt, /no more than one cue per scene/);
  assert.match(prompt, /never exceed 12/);
  assert.match(prompt, /Never request music/);
  assert.match(prompt, /INTERFACE/);
});
