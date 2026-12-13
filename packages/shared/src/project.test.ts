import assert from "node:assert/strict";
import test from "node:test";
import {
  createProjectInputSchema,
  listProjectsQuerySchema,
  projectSceneInputSchema,
  updateProjectInputSchema,
} from "./project.js";

test("create project input trims title and applies defaults", () => {
  const input = createProjectInputSchema.parse({ title: "  Security reel  " });

  assert.equal(input.title, "Security reel");
  assert.equal(input.aspectRatio, "9:16");
  assert.deepEqual(input.scenes, []);
});

test("project list query coerces pagination values", () => {
  const query = listProjectsQuerySchema.parse({ page: "2", pageSize: "15" });

  assert.equal(query.page, 2);
  assert.equal(query.pageSize, 15);
});

test("project list query rejects excessive page sizes", () => {
  const result = listProjectsQuerySchema.safeParse({ pageSize: "1000" });

  assert.equal(result.success, false);
});

test("project update requires a change beyond the expected version token", () => {
  assert.equal(updateProjectInputSchema.safeParse({}).success, false);
  assert.equal(updateProjectInputSchema.safeParse({ expectedVersion: 1 }).success, false);
  assert.equal(updateProjectInputSchema.safeParse({ expectedVersion: 1, title: "Updated" }).success, true);
});


test("validates project background music volume and fade settings", () => {
  const settings = updateProjectInputSchema.parse({
    expectedVersion: 1,
    backgroundMusicAssetId: "audio-asset-123",
    backgroundMusicVolume: 0.18,
    backgroundMusicFadeInSeconds: 1.25,
    backgroundMusicFadeOutSeconds: 2.5,
  });
  assert.equal(settings.backgroundMusicAssetId, "audio-asset-123");
  assert.equal(settings.backgroundMusicVolume, 0.18);
  assert.equal(settings.backgroundMusicFadeInSeconds, 1.25);
  assert.equal(settings.backgroundMusicFadeOutSeconds, 2.5);

  assert.equal(updateProjectInputSchema.safeParse({
    expectedVersion: 1,
    backgroundMusicVolume: 1.5,
  }).success, false);
  assert.equal(updateProjectInputSchema.safeParse({
    expectedVersion: 1,
    backgroundMusicFadeInSeconds: 11,
  }).success, false);
  assert.equal(updateProjectInputSchema.safeParse({
    expectedVersion: 1,
    backgroundMusicFadeOutSeconds: -1,
  }).success, false);
});


test("validates up to twelve independent sound-effect and ambience layers", () => {
  const layers = [
    {
      id: "impact-intro",
      assetId: "audio-impact",
      kind: "SFX" as const,
      startSeconds: 1.2,
      durationSeconds: 1.5,
      volume: 0.72,
      fadeInSeconds: 0.05,
      fadeOutSeconds: 0.25,
    },
    {
      id: "room-tone",
      assetId: "audio-ambience",
      kind: "AMBIENCE" as const,
      startSeconds: 0,
      durationSeconds: 24,
      volume: 0.18,
      fadeInSeconds: 2,
      fadeOutSeconds: 2,
    },
  ];
  const parsed = updateProjectInputSchema.parse({
    expectedVersion: 1,
    audioLayers: layers,
  });
  assert.deepEqual(parsed.audioLayers, layers);

  assert.equal(updateProjectInputSchema.safeParse({
    expectedVersion: 1,
    audioLayers: [{ ...layers[0], fadeInSeconds: 1, fadeOutSeconds: 1 }],
  }).success, false);
  assert.equal(updateProjectInputSchema.safeParse({
    expectedVersion: 1,
    audioLayers: [{ ...layers[0], startSeconds: 179, durationSeconds: 2 }],
  }).success, false);
  assert.equal(updateProjectInputSchema.safeParse({
    expectedVersion: 1,
    audioLayers: [{ ...layers[0], id: "duplicate" }, { ...layers[1], id: "duplicate" }],
  }).success, false);
  assert.equal(updateProjectInputSchema.safeParse({
    expectedVersion: 1,
    audioLayers: Array.from({ length: 13 }, (_, index) => ({ ...layers[0], id: "layer-" + index })),
  }).success, false);
});


test("validates scene visual layers, placement, timing and animation presets", () => {
  const validLayer = {
    id: "security-shield",
    assetId: "asset-shield",
    role: "STICKER" as const,
    x: 0.68,
    y: 0.24,
    width: 0.24,
    height: 0.24,
    rotation: -8,
    opacity: 0.92,
    startSeconds: 0.3,
    durationSeconds: 4.5,
    entrance: "POP" as const,
    loop: "FLOAT" as const,
    exit: "FADE" as const,
  };
  const parsed = projectSceneInputSchema.parse({
    title: "Isolate the data",
    durationSeconds: 5,
    assetIds: ["asset-background", "asset-shield"],
    visualLayers: [validLayer],
  });
  assert.deepEqual(parsed.visualLayers, [validLayer]);

  assert.equal(projectSceneInputSchema.safeParse({
    title: "Missing layer asset",
    visualLayers: [validLayer],
  }).success, true);

  assert.equal(projectSceneInputSchema.safeParse({
    title: "Out of bounds layer",
    visualLayers: [{ ...validLayer, x: 0.9, width: 0.2 }],
  }).success, false);
  assert.equal(projectSceneInputSchema.safeParse({
    title: "Too many visual layers",
    visualLayers: Array.from({ length: 6 }, (_, index) => ({
      ...validLayer,
      id: "layer-" + index,
      assetId: "asset-" + index,
    })),
  }).success, false);
  assert.equal(projectSceneInputSchema.safeParse({
    title: "Late visual layer",
    durationSeconds: 4,
    visualLayers: [validLayer],
  }).success, false);
  assert.equal(projectSceneInputSchema.safeParse({
    title: "Duplicate visual layer IDs",
    visualLayers: [{ ...validLayer }, { ...validLayer, assetId: "another-image" }],
  }).success, false);
});
