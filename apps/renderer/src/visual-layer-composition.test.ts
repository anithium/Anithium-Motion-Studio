import assert from "node:assert/strict";
import test from "node:test";
import type { RenderVisualLayer } from "@anithium/shared";
import { getVisualLayerFrameState } from "./visual-layer-composition.js";

const layer: RenderVisualLayer = {
  id: "overlay-1",
  storageKey: "images/overlay.png",
  mimeType: "image/png",
  role: "STICKER",
  x: 0.65,
  y: 0.3,
  width: 0.2,
  height: 0.2,
  rotation: 0,
  opacity: 1,
  startSeconds: 1,
  durationSeconds: 3,
  entrance: "POP",
  loop: "FLOAT",
  exit: "FADE",
};

test("visual layers stay hidden before and after their active timeline range", () => {
  assert.equal(getVisualLayerFrameState(layer, 1080, 1920, 29, 30), null);
  assert.equal(getVisualLayerFrameState(layer, 1080, 1920, 120, 30), null);
});

test("visual layer geometry maps normalized coordinates to the reel canvas", () => {
  const state = getVisualLayerFrameState({ ...layer, entrance: "NONE", loop: "NONE", exit: "NONE" }, 1080, 1920, 60, 30);
  assert.ok(state);
  assert.equal(state.width, 216);
  assert.equal(state.height, 384);
  assert.equal(state.left, 702);
  assert.equal(state.top, 576);
  assert.equal(state.opacity, 1);
});

test("entrance and exit animations change scale, position or opacity over time", () => {
  const start = getVisualLayerFrameState(layer, 1080, 1920, 30, 30);
  const settled = getVisualLayerFrameState(layer, 1080, 1920, 48, 30);
  const leaving = getVisualLayerFrameState(layer, 1080, 1920, 117, 30);
  assert.ok(start && settled && leaving);
  assert.ok(start.width < settled.width);
  assert.ok(leaving.opacity < settled.opacity);
});

test("float, pulse and orbit loops remain deterministic and animate the layer", () => {
  for (const loop of ["FLOAT", "PULSE", "ORBIT"] as const) {
    const animated = { ...layer, entrance: "NONE" as const, exit: "NONE" as const, loop };
    const first = getVisualLayerFrameState(animated, 1080, 1920, 60, 30);
    const same = getVisualLayerFrameState(animated, 1080, 1920, 60, 30);
    const later = getVisualLayerFrameState(animated, 1080, 1920, 80, 30);
    assert.deepEqual(first, same);
    assert.ok(first && later);
    assert.notDeepEqual(first, later, loop + " should animate across frames.");
  }
});

test("visual layer transforms are clamped to canvas boundaries", () => {
  const state = getVisualLayerFrameState({
    ...layer,
    x: 0.8,
    y: 0.8,
    width: 0.2,
    height: 0.2,
    entrance: "SLIDE_LEFT",
    loop: "ORBIT",
    exit: "NONE",
  }, 1080, 1920, 30, 30);
  assert.ok(state);
  assert.ok(state.left >= 0 && state.left + state.width <= 1080);
  assert.ok(state.top >= 0 && state.top + state.height <= 1920);
});
