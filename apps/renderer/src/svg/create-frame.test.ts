import assert from "node:assert/strict";
import test from "node:test";
import { renderManifestSchema, VISUAL_TEMPLATE_OPTIONS } from "@anithium/shared";
import { createFrameSvg, getActiveScene } from "./create-frame.js";

const manifest = renderManifestSchema.parse({
  version: 1,
  width: 1080,
  height: 1920,
  fps: 30,
  scenes: [
    {
      id: "scene-one",
      headline: "Image-backed scene",
      durationFrames: 60,
      imageAsset: {
        storageKey: "images/background.png",
        mimeType: "image/png",
      },
    },
    {
      id: "scene-two",
      headline: "Text-only scene",
      durationFrames: 60,
    },
  ],
});

test("selects the active scene for a render frame", () => {
  assert.equal(getActiveScene(manifest, 0).scene.id, "scene-one");
  assert.equal(getActiveScene(manifest, 60).scene.id, "scene-two");
});

test("renders image-backed scenes with a transparent composition base and readable overlay", () => {
  const svg = createFrameSvg(manifest, 12, true);

  assert.equal(svg.includes('fill="url(#reel-base)"'), false);
  assert.equal(svg.includes('fill-opacity=".13"'), true, "Image scenes should retain visible photo detail under a light template tint.");
  assert.match(svg, /Image-backed/);
  assert.match(svg, /scene/);
});

test("keeps the dark branded background when the scene has no image", () => {
  const svg = createFrameSvg(manifest, 60, false);

  assert.match(svg, /fill="url\(#reel-base\)"/);
  assert.equal(svg.includes('fill-opacity=".70"'), false);
});

test("escapes user-provided text before adding it to SVG markup", () => {
  const unsafeManifest = renderManifestSchema.parse({
    ...manifest,
    scenes: [{ id: "escape", headline: '<script>alert("x")</script>', durationFrames: 30 }],
  });
  const svg = createFrameSvg(unsafeManifest, 0);

  assert.equal(svg.includes("<script>"), false);
  assert.equal(svg.includes("&lt;script&gt;"), true);
});

test("rejects absolute and traversal-based image storage keys", () => {
  const base = {
    version: 1,
    width: 1080,
    height: 1920,
    fps: 30,
    scenes: [{
      id: "unsafe",
      headline: "Unsafe path",
      durationFrames: 30,
      imageAsset: { storageKey: "../secrets/token.png", mimeType: "image/png" },
    }],
  };

  assert.equal(renderManifestSchema.safeParse(base).success, false);
  assert.equal(
    renderManifestSchema.safeParse({
      ...base,
      scenes: [{
        ...base.scenes[0],
        imageAsset: { storageKey: "/etc/passwd", mimeType: "image/png" },
      }],
    }).success,
    false,
  );
  assert.equal(
    renderManifestSchema.safeParse({
      ...base,
      scenes: [{
        ...base.scenes[0],
        imageAsset: { storageKey: "images\\outside.png", mimeType: "image/png" },
      }],
    }).success,
    false,
  );
});

function renderScene(visualType: "KINETIC_TYPOGRAPHY" | "ANIMATED_INTERFACE" | "DIAGRAM" | "OBJECT_ANIMATION" | "IMAGE" | "VIDEO") {
  const typedManifest = renderManifestSchema.parse({
    version: 1,
    width: 1080,
    height: 1920,
    fps: 30,
    scenes: [{
      id: visualType.toLowerCase(),
      visualType,
      headline: "A useful technical concept",
      body: "A visual explanation of the concept",
      durationFrames: 150,
    }],
  });
  return createFrameSvg(typedManifest, 32);
}


test("uses the supplied official Anithium logo without changing its geometry", () => {
  const svg = createFrameSvg(manifest, 60);
  assert.match(svg, /id="anithium-official-logo"/);
  assert.match(svg, /M 540 389 L 618 524/);
  assert.match(svg, /fill="#D9F247"/, "The official logo should use the selected default template accent.");
  assert.ok(svg.includes('transform="translate(76 106) scale(0.0691)"'));
  assert.doesNotMatch(svg, /id="anithium-monogram"/);
  assert.doesNotMatch(svg, /ANITHIUM \/ MOTION SYSTEM/);
  assert.doesNotMatch(svg, /ANITHIUM \/ MOTION STUDIO/);
});

test("keeps the presenter disabled for graphics-only reels by default", () => {
  const graphicsOnly = renderManifestSchema.parse({
    version: 1,
    width: 1080,
    height: 1920,
    fps: 30,
    scenes: [{
      id: "graphics-only-scene",
      visualType: "KINETIC_TYPOGRAPHY",
      headline: "MOTION GRAPHICS FIRST",
      narration: "Typography and motion should lead this visual story.",
      durationFrames: 150,
    }],
  });
  assert.doesNotMatch(createFrameSvg(graphicsOnly, 24), /id="anime-presenter"/);
});

test("renders the optional anime host inside its reserved side zone", () => {
  const presenterManifest = renderManifestSchema.parse({
    version: 1,
    width: 1080,
    height: 1920,
    fps: 30,
    scenes: [{
      id: "presenter-scene",
      visualType: "KINETIC_TYPOGRAPHY",
      headline: "AI AGENT DATA BREACH",
      narration: "Excessive permissions can lead to unauthorized access.",
      visualDirection: "MOTION_STYLE: KINETIC_EDITORIAL. MOTION_INTENSITY: DYNAMIC. PRESENTER_MODE: ANIME_HOST.",
      durationFrames: 150,
    }],
  });
  const first = createFrameSvg(presenterManifest, 1);
  const later = createFrameSvg(presenterManifest, 24);
  assert.match(first, /id="anime-presenter"/);
  assert.match(first, /data-speaking=/);
  assert.match(first, /data-layout-side="left"/);
  assert.match(first, /data-layout-side="left"[^>]*transform="translate\(/);
  assert.doesNotMatch(first, /id="motion-graphics-bed"/);
  assert.notEqual(first, later);
});

test("builds a reusable motion bed for all selected motion styles", () => {
  for (const style of ["KINETIC_EDITORIAL", "TECH_EXPLAINER", "DATA_STORY", "ABSTRACT_TECH"]) {
    const styled = renderManifestSchema.parse({
      version: 1,
      width: 1080,
      height: 1920,
      fps: 30,
      scenes: [{
        id: "motion-" + style.toLowerCase(),
        visualType: "KINETIC_TYPOGRAPHY",
        headline: "A CLEAR VISUAL STORY",
        visualDirection: "MOTION_STYLE: " + style + ". MOTION_INTENSITY: DYNAMIC.",
        durationFrames: 90,
      }],
    });
    const first = createFrameSvg(styled, 1);
    const later = createFrameSvg(styled, 24);
    assert.match(first, /id="motion-graphics-bed"/, style + " should have a motion graphic bed.");
    assert.notEqual(first, later, style + " should animate over time.");
  }
});

test("uses a dedicated animated interface composition", () => {
  assert.match(renderScene("ANIMATED_INTERFACE"), /id="visual-animated-interface"/);
});

test("uses a dedicated diagram composition", () => {
  assert.match(renderScene("DIAGRAM"), /id="visual-diagram"/);
});

test("uses a dedicated object animation composition", () => {
  assert.match(renderScene("OBJECT_ANIMATION"), /id="visual-object-animation"/);
});

test("keeps legacy manifests on the kinetic typography strategy", () => {
  const legacy = renderManifestSchema.parse({
    version: 1,
    width: 1080,
    height: 1920,
    fps: 30,
    scenes: [{ id: "legacy", headline: "Legacy scene", durationFrames: 30 }],
  });
  assert.match(createFrameSvg(legacy, 0), /id="visual-kinetic-typography"/);
});

test("changes interface animation state as frames advance", () => {
  const typedManifest = renderManifestSchema.parse({
    version: 1,
    width: 1080,
    height: 1920,
    fps: 30,
    scenes: [{ id: "interface", visualType: "ANIMATED_INTERFACE", headline: "Interface", durationFrames: 150 }],
  });
  assert.notEqual(createFrameSvg(typedManifest, 0), createFrameSvg(typedManifest, 30));
});

test("changes object rotation as frames advance", () => {
  const typedManifest = renderManifestSchema.parse({
    version: 1,
    width: 1080,
    height: 1920,
    fps: 30,
    scenes: [{ id: "object", visualType: "OBJECT_ANIMATION", headline: "Object", durationFrames: 150 }],
  });
  assert.notEqual(createFrameSvg(typedManifest, 0), createFrameSvg(typedManifest, 45));
});

test("escapes special characters in animated interface copy", () => {
  const typedManifest = renderManifestSchema.parse({
    version: 1,
    width: 1080,
    height: 1920,
    fps: 30,
    scenes: [{
      id: "interface-escaping",
      visualType: "ANIMATED_INTERFACE",
      headline: "API SECURITY",
      body: "AUTH & ACCESS CONTROL",
      durationFrames: 90,
    }],
  });
  const svg = createFrameSvg(typedManifest, 0);
  assert.match(svg, /AUTH &amp; ACCESS CONTROL/);
  assert.doesNotMatch(svg, /&AMP;/);
});


test("renders narration as word-by-word kinetic typography in the middle safe area", () => {
  const captionManifest = renderManifestSchema.parse({
    version: 1,
    width: 1080,
    height: 1920,
    fps: 30,
    scenes: [{
      id: "caption-scene",
      headline: "KINETIC TYPE TEST",
      narration: "The first caption explains the problem. The second caption reveals the solution. The final caption gives the key takeaway.",
      durationFrames: 150,
    }],
  });

  const firstFrame = createFrameSvg(captionManifest, 0);
  const laterFrame = createFrameSvg(captionManifest, 149);
  assert.match(firstFrame, /id="kinetic-narration"/);
  assert.match(firstFrame, /data-word-count="1"/);
  assert.doesNotMatch(firstFrame, /id="auto-captions"/);
  assert.match(laterFrame, /takeaway/);
  assert.notEqual(firstFrame, laterFrame);
});

test("shows a single large popup word and replaces it when narration advances", () => {
  const popupManifest = renderManifestSchema.parse({
    version: 1,
    width: 1080,
    height: 1920,
    fps: 30,
    scenes: [{ id: "popup-word", headline: "WORD POPUP", narration: "one two three", durationFrames: 90 }],
  });

  const middleWord = createFrameSvg(popupManifest, 40);
  assert.match(middleWord, /id="kinetic-narration" data-pop-style="word"/);
  assert.match(middleWord, /data-word-count="1"/);
  assert.match(middleWord, />two<\/text>/);
  assert.doesNotMatch(middleWord, />one<\/text>/);
  assert.doesNotMatch(middleWord, />three<\/text>/);
  assert.match(middleWord, /font-size="(?:[6-9][0-9])"/);
});

test("escapes narration before adding it to caption SVG markup", () => {
  const captionManifest = renderManifestSchema.parse({
    version: 1,
    width: 1080,
    height: 1920,
    fps: 30,
    scenes: [{
      id: "caption-escape",
      headline: "CAPTION ESCAPE",
      narration: "<script>alert('unsafe')</script> & keep this text safe.",
      durationFrames: 60,
    }],
  });
  const firstWord = createFrameSvg(captionManifest, 0);
  const ampersandWord = createFrameSvg(captionManifest, 15);

  assert.doesNotMatch(firstWord, /<script>/);
  assert.match(firstWord, /&lt;script&gt;alert\(&apos;unsafe&apos;\)&lt;\/script&gt;/);
  assert.match(ampersandWord, /&amp;/);
});

test("does not draw an empty caption box when narration is blank", () => {
  const noCaptionManifest = renderManifestSchema.parse({
    version: 1,
    width: 1080,
    height: 1920,
    fps: 30,
    scenes: [{ id: "no-caption", headline: "NO CAPTION", narration: "   ", durationFrames: 30 }],
  });
  assert.doesNotMatch(createFrameSvg(noCaptionManifest, 0), /id="auto-captions"/);
});


test("uses one large primary headline hierarchy across visual types", () => {
  for (const visualType of ["KINETIC_TYPOGRAPHY", "ANIMATED_INTERFACE", "DIAGRAM", "OBJECT_ANIMATION", "IMAGE", "VIDEO"] as const) {
    const svg = renderScene(visualType);
    assert.match(svg, /font-size="(?:60|69|99(?:[.][0-9]+)?)"/, visualType + " should render a dominant headline.");
  }
});

test("keeps long template headlines and descriptions in separate safe areas", () => {
  const longCopyManifest = renderManifestSchema.parse({
    version: 1,
    width: 1080,
    height: 1920,
    fps: 30,
    visualTemplate: "MAGAZINE_COLLAGE",
    scenes: [{
      id: "long-template-copy",
      visualType: "KINETIC_TYPOGRAPHY",
      headline: "BUILDING RELIABLE SYSTEMS REQUIRES CLEAR ARCHITECTURE AND CONSISTENT ENGINEERING",
      body: "This description is intentionally long to verify that every template wraps the supporting copy into multiple lines instead of allowing it to run into the headline or the lower visual elements.",
      durationFrames: 120,
    }],
  });
  const svg = createFrameSvg(longCopyManifest, 36);
  const titleBottom = Number(/data-title-bottom="([0-9.]+)"/.exec(svg)?.[1]);
  const bodyY = Number(/data-body-y="([0-9.]+)"/.exec(svg)?.[1]);
  assert.ok(Number.isFinite(titleBottom) && Number.isFinite(bodyY));
  assert.ok(bodyY > titleBottom, "Supporting copy must begin below the headline block.");
  assert.match(svg, /data-body-lines="[2-3]"/);
});

test("uses actual caption timestamps when speech alignment is available", () => {
  const timedManifest = renderManifestSchema.parse({
    version: 1,
    width: 1080,
    height: 1920,
    fps: 30,
    scenes: [{
      id: "timed-caption-scene",
      headline: "TIMED CAPTION",
      narration: "The first line. The second line.",
      durationFrames: 60,
      captionSegments: [
        { text: "The first line.", startSeconds: 0.2, endSeconds: 0.8 },
        { text: "The second line.", startSeconds: 0.8, endSeconds: 1.6 },
      ],
    }],
  });

  const beforeSpeech = createFrameSvg(timedManifest, 0);
  const firstCaption = createFrameSvg(timedManifest, 15);
  const secondCaption = createFrameSvg(timedManifest, 36);
  assert.doesNotMatch(beforeSpeech, /id="kinetic-narration"/);
  assert.match(firstCaption, />first<\/text>/);
  assert.doesNotMatch(firstCaption, />The<\/text>/);
  assert.match(secondCaption, />second<\/text>/);
});


test("keeps long hyphenated headline words intact instead of clipping or splitting them", () => {
  const longWordManifest = renderManifestSchema.parse({
    version: 1,
    width: 1080,
    height: 1920,
    fps: 30,
    scenes: [{
      id: "hyphenated-headline",
      visualType: "KINETIC_TYPOGRAPHY",
      headline: "Image-backed payment verification",
      durationFrames: 120,
    }],
  });
  const svg = createFrameSvg(longWordManifest, 24);
  assert.match(svg, />Image-backed</);
  assert.match(svg, />payment</);
  assert.match(svg, />verification</);
  assert.doesNotMatch(svg, />Image-backe</);
});

test("renders each selected original motion asset as its own animated composition", () => {
  const presets = [
    "network-pulse",
    "node-constellation",
    "data-bars",
    "signal-wave",
    "orbit-rings",
    "radar-sweep",
    "shield-scan",
    "terminal-window",
    "flow-arrows",
    "metric-ring",
    "grid-reveal",
    "geometric-stack",
  ] as const;

  for (const preset of presets) {
    const presetManifest = renderManifestSchema.parse({
      version: 1,
      width: 1080,
      height: 1920,
      fps: 30,
      scenes: [{
        id: "asset-" + preset,
        visualType: "KINETIC_TYPOGRAPHY",
        headline: "A CLEAR VISUAL STORY",
        visualDirection: "MOTION_STYLE: TECH_EXPLAINER. MOTION_INTENSITY: DYNAMIC. ASSET_PRESET: " + preset + ".",
        durationFrames: 120,
      }],
    });
    const first = createFrameSvg(presetManifest, 12);
    const later = createFrameSvg(presetManifest, 36);
    assert.match(first, new RegExp('data-asset-preset="' + preset + '"'), preset + " should be selected.");
    assert.notEqual(first, later, preset + " should animate between frames.");
  }
});

test("keeps a scene-specific asset selection separate from the default motion style", () => {
  const firstManifest = renderManifestSchema.parse({
    version: 1,
    width: 1080,
    height: 1920,
    fps: 30,
    scenes: [{
      id: "asset-network",
      visualType: "KINETIC_TYPOGRAPHY",
      headline: "Network security",
      visualDirection: "MOTION_STYLE: TECH_EXPLAINER. ASSET_PRESET: network-pulse.",
      durationFrames: 90,
    }],
  });
  const secondManifest = renderManifestSchema.parse({
    version: 1,
    width: 1080,
    height: 1920,
    fps: 30,
    scenes: [{
      id: "asset-shield",
      visualType: "KINETIC_TYPOGRAPHY",
      headline: "Network security",
      visualDirection: "MOTION_STYLE: TECH_EXPLAINER. ASSET_PRESET: shield-scan.",
      durationFrames: 90,
    }],
  });
  assert.notEqual(createFrameSvg(firstManifest, 24), createFrameSvg(secondManifest, 24));
});


test("renders all selectable scene transitions and animates them only during scene entry", () => {
  const transitions = ["WIPE", "ZOOM", "GLITCH", "LIGHT_SWEEP"] as const;
  for (const transition of transitions) {
    const transitionManifest = renderManifestSchema.parse({
      version: 1,
      width: 1080,
      height: 1920,
      fps: 30,
      scenes: [{
        id: "transition-" + transition.toLowerCase(),
        visualType: "KINETIC_TYPOGRAPHY",
        headline: "A NEW SCENE",
        visualDirection: "SCENE_TRANSITION: " + transition + ".",
        durationFrames: 120,
      }],
    });
    const entryFrame = createFrameSvg(transitionManifest, 1);
    const settledFrame = createFrameSvg(transitionManifest, 30);
    assert.match(entryFrame, new RegExp('data-transition="' + transition + '"'));
    assert.notEqual(entryFrame, settledFrame, transition + " should animate during scene entry.");
    assert.doesNotMatch(settledFrame, /id="scene-transition"/);
  }
});

test("does not add a transition overlay when a scene uses a clean cut", () => {
  const cutManifest = renderManifestSchema.parse({
    version: 1,
    width: 1080,
    height: 1920,
    fps: 30,
    scenes: [{
      id: "clean-cut-scene",
      visualType: "KINETIC_TYPOGRAPHY",
      headline: "CLEAN CUT",
      visualDirection: "SCENE_TRANSITION: CUT.",
      durationFrames: 60,
    }],
  });
  assert.doesNotMatch(createFrameSvg(cutManifest, 0), /id="scene-transition"/);
});


test("renders every selectable kinetic headline animation mode", () => {
  const modes = ["TYPE_ON", "POP_BURST", "ROTATE_IN", "FLIP_UP", "SLIDE_UP"] as const;
  for (const mode of modes) {
    const modeManifest = renderManifestSchema.parse({
      version: 1,
      width: 1080,
      height: 1920,
      fps: 30,
      scenes: [{
        id: "title-motion-" + mode.toLowerCase(),
        visualType: "KINETIC_TYPOGRAPHY",
        headline: "ANIMATED HEADLINE",
        visualDirection: "TITLE_MOTION: " + mode + ".",
        durationFrames: 120,
      }],
    });
    const firstFrame = createFrameSvg(modeManifest, 1);
    const laterFrame = createFrameSvg(modeManifest, 30);
    assert.match(firstFrame, new RegExp('data-title-motion="' + mode + '"'));
    assert.notEqual(firstFrame, laterFrame, mode + " should animate across frames.");
  }
});


test("syncs anime presenter mouth poses and gestures to aligned narration captions", () => {
  const presenterManifest = renderManifestSchema.parse({
    version: 1,
    width: 1080,
    height: 1920,
    fps: 30,
    scenes: [{
      id: "presenter-lipsync",
      visualType: "KINETIC_TYPOGRAPHY",
      headline: "SECURITY MATTERS",
      narration: "Critical security alert!",
      visualDirection: "PRESENTER_MODE: ANIME_HOST.",
      durationFrames: 90,
      captionSegments: [
        { text: "Critical security alert!", startSeconds: 0.1, endSeconds: 0.65 },
      ],
    }],
  });
  const speakingFrame = createFrameSvg(presenterManifest, 9);
  const pauseFrame = createFrameSvg(presenterManifest, 30);
  assert.match(speakingFrame, /id="anime-presenter"/);
  assert.match(speakingFrame, /data-speaking="true"/);
  assert.match(speakingFrame, /data-viseme="(open|wide|round|narrow|closed)"/);
  assert.match(speakingFrame, /data-gesture="emphasis"/);
  assert.match(pauseFrame, /data-speaking="false"/);
  assert.match(pauseFrame, /data-viseme="rest"/);
});

test("uses a bounded narration-timing fallback when word alignment is unavailable", () => {
  const fallbackManifest = renderManifestSchema.parse({
    version: 1,
    width: 1080,
    height: 1920,
    fps: 30,
    scenes: [{
      id: "presenter-fallback",
      visualType: "KINETIC_TYPOGRAPHY",
      headline: "A SPOKEN EXPLANATION",
      narration: "The system checks every incoming request.",
      visualDirection: "PRESENTER_MODE: ANIME_HOST.",
      durationFrames: 90,
    }],
  });
  const speakingFrame = createFrameSvg(fallbackManifest, 9);
  const restFrame = createFrameSvg(fallbackManifest, 89);
  assert.match(speakingFrame, /data-speaking="true"/);
  assert.match(restFrame, /data-speaking="false"/);
});


test("reveals masked visuals with circle, diagonal, split and stripe masks", () => {
  const masks = ["CIRCLE", "DIAGONAL", "SPLIT", "STRIPES"] as const;
  for (const mask of masks) {
    const manifest = renderManifestSchema.parse({
      version: 1,
      width: 1080,
      height: 1920,
      fps: 30,
      scenes: [{
        id: "mask-" + mask.toLowerCase(),
        visualType: "KINETIC_TYPOGRAPHY",
        headline: "REVEAL THE IDEA",
        visualDirection: "MASK_REVEAL: " + mask + ".",
        durationFrames: 90,
      }],
    });
    const entryFrame = createFrameSvg(manifest, 4);
    const settledFrame = createFrameSvg(manifest, 30);
    assert.match(entryFrame, new RegExp('data-mask-reveal="' + mask + '"'));
    assert.notEqual(entryFrame, settledFrame, mask + " should animate the reveal.");
    assert.doesNotMatch(settledFrame, /id="scene-mask-reveal"/);
  }
});

test("animates deterministic particle fields without changing the selected mode", () => {
  const manifest = renderManifestSchema.parse({
    version: 1,
    width: 1080,
    height: 1920,
    fps: 30,
    scenes: [{
      id: "particle-field-security",
      visualType: "KINETIC_TYPOGRAPHY",
      headline: "SECURE EVERY LAYER",
      visualDirection: "PARTICLE_MODE: DIGITAL.",
      durationFrames: 90,
    }],
  });
  const first = createFrameSvg(manifest, 6);
  const sameFrameAgain = createFrameSvg(manifest, 6);
  const nextFrame = createFrameSvg(manifest, 18);
  assert.match(first, /data-particle-mode="DIGITAL"/);
  assert.equal(first, sameFrameAgain, "Particle placement must be deterministic for the same frame.");
  assert.notEqual(first, nextFrame, "Particle positions must move across frames.");
});


test("renders all eleven project visual templates with distinct art direction and animated typography", () => {
  const outputs = new Set<string>();

  for (const template of VISUAL_TEMPLATE_OPTIONS) {
    const templateManifest = renderManifestSchema.parse({
      version: 1,
      width: 1080,
      height: 1920,
      fps: 30,
      visualTemplate: template.id,
      scenes: [{
        id: "template-" + template.id.toLowerCase(),
        visualType: "KINETIC_TYPOGRAPHY",
        headline: "MAKE EVERY FRAME DISTINCT",
        body: "A different visual language for every story.",
        narration: "Every important idea deserves a clear visual treatment.",
        visualDirection: "TITLE_MOTION: TYPE_ON. SCENE_TRANSITION: " +
          (template.id === "NEON_CYBER" ? "GLITCH" : "WIPE") +
          ". PARTICLE_MODE: DIGITAL. ASSET_PRESET: network-pulse.",
        durationFrames: 90,
      }],
    });

    const svg = createFrameSvg(templateManifest, 8);
    assert.match(svg, new RegExp('data-template="' + template.id + '"'));
    assert.match(svg, /id="topic-icon"/);
    assert.match(svg, /id="kinetic-narration"/);
    assert.match(svg, /data-title-motion="TYPE_ON"/);
    assert.match(svg, /data-transition=/);
    outputs.add(svg);
  }

  assert.equal(outputs.size, 11, "Every project template must render a distinct composition.");
});

test("renders an animated chart composition for data-bar diagram scenes without invented metrics", () => {
  const chartManifest = renderManifestSchema.parse({
    version: 1,
    width: 1080,
    height: 1920,
    fps: 30,
    visualTemplate: "DATA_LAB",
    scenes: [{
      id: "data-chart",
      visualType: "DIAGRAM",
      headline: "SEE THE TREND",
      body: "Illustrative visual only.",
      visualDirection: "ASSET_PRESET: data-bars. SCENE_TRANSITION: WIPE.",
      durationFrames: 90,
    }],
  });

  const first = createFrameSvg(chartManifest, 6);
  const next = createFrameSvg(chartManifest, 24);
  assert.match(first, /id="visual-data-chart"/);
  assert.match(first, /ILLUSTRATIVE VISUAL \/ NO INVENTED METRICS/);
  assert.notEqual(first, next, "Chart bars and transition geometry should animate over time.");
});


test("renders the Live Heatmap map, event pipeline and six-neighbour H3 scenes with motion", () => {
  const base = {
    version: 1 as const,
    width: 1080,
    height: 1920,
    fps: 30,
    visualTemplate: "LIVE_HEATMAP" as const,
  };
  const mapManifest = renderManifestSchema.parse({
    ...base,
    scenes: [{
      id: "live-map",
      visualType: "ANIMATED_INTERFACE",
      headline: "FIND THE DRIVER SUPPLY",
      body: "Every GPS update resolves into a live H3 cell.",
      narration: "A city map shows moving drivers and changing cell density.",
      durationFrames: 180,
    }],
  });
  const flowManifest = renderManifestSchema.parse({
    ...base,
    scenes: [{
      id: "live-flow",
      visualType: "DIAGRAM",
      headline: "BUFFER THE GPS SURGE",
      body: "Kafka absorbs the incoming location updates before they are processed.",
      narration: "A ten times spike flows through Kafka into H3 and Redis.",
      durationFrames: 180,
    }],
  });
  const h3Manifest = renderManifestSchema.parse({
    ...base,
    scenes: [{
      id: "live-h3",
      visualType: "OBJECT_ANIMATION",
      headline: "ONE CELL, SIX NEIGHBOURS",
      body: "H3 maps a location into a hexagonal cell with six neighbours.",
      narration: "One H3 hexagon has six equally spaced neighbours.",
      durationFrames: 180,
    }],
  });

  const mapFirst = createFrameSvg(mapManifest, 8);
  const mapLater = createFrameSvg(mapManifest, 40);
  const flowFirst = createFrameSvg(flowManifest, 8);
  const flowLater = createFrameSvg(flowManifest, 40);
  const h3First = createFrameSvg(h3Manifest, 8);
  const h3Later = createFrameSvg(h3Manifest, 40);

  assert.match(mapFirst, /id="live-heatmap-map"/);
  assert.match(mapFirst, /data-grid="h3"/);
  assert.notEqual(mapFirst, mapLater, "Driver pings and heat cells should animate.");
  assert.match(flowFirst, /id="live-heatmap-flow"/);
  assert.match(flowFirst, /KAFKA QUEUE/);
  assert.notEqual(flowFirst, flowLater, "The pipeline's active stage should move.");
  assert.match(h3First, /id="live-heatmap-h3"/);
  assert.match(h3First, /data-neighbour-count="6"/);
  assert.match(h3First, /EQUIDISTANT NEIGHBOURS/);
  assert.notEqual(h3First, h3Later, "The active H3 neighbour should animate.");
});


test("pops one caption word at its aligned audio timestamp and hides it during speech gaps", () => {
  const wordTimedManifest = renderManifestSchema.parse({
    version: 1,
    width: 1080,
    height: 1920,
    fps: 30,
    scenes: [{
      id: "word-sync",
      visualType: "KINETIC_TYPOGRAPHY",
      headline: "PROTECT THE API",
      narration: "Protect the API.",
      durationFrames: 75,
      captionSegments: [
        { text: "Protect", startSeconds: 0, endSeconds: 0.3 },
        { text: "the", startSeconds: 0.3, endSeconds: 0.42 },
        { text: "API.", startSeconds: 0.42, endSeconds: 0.9 },
      ],
    }],
  });

  const firstWord = createFrameSvg(wordTimedManifest, 8);
  const secondWord = createFrameSvg(wordTimedManifest, 10);
  const thirdWord = createFrameSvg(wordTimedManifest, 15);
  const speechGap = createFrameSvg(wordTimedManifest, 28);

  assert.match(firstWord, /id="kinetic-narration"[^>]*data-word-index="0"/);
  assert.ok(firstWord.includes(">Protect</text>"));
  assert.match(secondWord, /id="kinetic-narration"[^>]*data-word-index="1"/);
  assert.ok(secondWord.includes(">the</text>"));
  assert.match(thirdWord, /id="kinetic-narration"[^>]*data-word-index="2"/);
  assert.ok(thirdWord.includes(">API.</text>"));
  assert.doesNotMatch(speechGap, /id="kinetic-narration"/);
});
