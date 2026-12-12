import type { RenderManifest, RenderScene } from "@anithium/shared";
import { escapeXml } from "./escape.js";

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function text(x: number, y: number, value: string, options: {
  fill?: string;
  size?: number;
  weight?: number;
  anchor?: "start" | "middle" | "end";
  spacing?: number;
} = {}): string {
  return '<text x="' + x + '" y="' + y + '" fill="' + (options.fill ?? "#f1f3f5") +
    '" font-family="Arial,sans-serif" font-size="' + (options.size ?? 24) +
    '" font-weight="' + (options.weight ?? 400) + '" text-anchor="' + (options.anchor ?? "start") +
    '" letter-spacing="' + (options.spacing ?? 0) + '">' + value + "</text>";
}

function primaryHeadline(
  value: string,
  x: number,
  y: number,
  canvasWidth: number,
  anchor: "start" | "middle" | "end" = "start",
): string {
  // Every composition uses one deterministic headline hierarchy.
  const size = clamp(Math.round(canvasWidth * 0.059), 42, 66);
  const maxChars = Math.max(12, Math.floor((canvasWidth * 0.78) / (size * 0.58)));
  const words = value.trim().split(/\\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const next = current ? current + " " + word : word;
    if (current && next.length > maxChars && lines.length < 1) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);

  const tspans = lines.slice(0, 2).map((line, index) =>
    '<tspan x="' + x + '" dy="' + (index === 0 ? 0 : Math.round(size * 1.1)) + '">' +
      escapeXml(line) + "</tspan>",
  ).join("");

  return '<text x="' + x + '" y="' + y + '" fill="#f1f3f5" font-family="Arial,sans-serif" ' +
    'font-size="' + size + '" font-weight="750" text-anchor="' + anchor + '" letter-spacing="-1.5">' +
    tspans + "</text>";
}

function createKineticVisual(scene: RenderScene, width: number, height: number, reveal: number, translateY: number): string {
  const accent = scene.accentColor ?? "#9db9d5";
  const body = scene.body ? escapeXml(scene.body) : "";
  const kicker = escapeXml(scene.kicker ?? "TECHNOLOGY / EXPLAINED");
  const lineY = Math.round(height * 0.66);

  return '<g id="visual-kinetic-typography" opacity="' + reveal.toFixed(3) +
    '" transform="translate(0 ' + translateY.toFixed(2) + ')">' +
    text(80, Math.round(height * 0.43), kicker, { fill: accent, size: 20, spacing: 5 }) +
    primaryHeadline(scene.headline, 80, Math.round(height * 0.53), width, "start") +
    (body ? text(80, Math.round(height * 0.60), body, { fill: "#aeb6c1", size: 27 }) : "") +
    '<path d="M80 ' + lineY + " H" + (width - 80) + '" stroke="' + accent + '" stroke-opacity=".68" stroke-width="3"/></g>';
}

function createInterfaceVisual(scene: RenderScene, width: number, height: number, localFrame: number, fps: number): string {
  const accent = scene.accentColor ?? "#9db9d5";
  const x = Math.round(width * 0.09);
  const y = Math.round(height * 0.35);
  const w = Math.round(width * 0.82);
  const h = Math.round(height * 0.39);
  const activeRow = Math.floor(localFrame / Math.max(1, Math.round(fps * 0.45))) % 4;
  const body = scene.body ? scene.body.toUpperCase() : "SYSTEM OVERVIEW";
  const rows = [0, 1, 2, 3].map((row) => {
    const rowY = y + Math.round(h * 0.31) + row * Math.round(h * 0.135);
    const barWidth = Math.round(w * (0.32 + (((row + 2) * 17) % 35) / 100));
    const active = row === activeRow;
    return '<rect x="' + (x + 32) + '" y="' + (rowY - 24) + '" width="' + (w - 64) +
      '" height="38" rx="8" fill="' + (active ? accent : "#151b22") + '" fill-opacity="' +
      (active ? ".16" : "1") + '" stroke="' + (active ? accent : "#27313c") + '" stroke-opacity="' +
      (active ? ".8" : ".65") + '"/>' +
      '<circle cx="' + (x + 56) + '" cy="' + (rowY - 5) + '" r="6" fill="' + (active ? accent : "#65717e") + '"/>' +
      '<rect x="' + (x + 78) + '" y="' + (rowY - 11) + '" width="' + barWidth +
      '" height="12" rx="6" fill="' + (active ? "#e3eaf1" : "#84909d") + '" fill-opacity="' +
      (active ? ".95" : ".55") + '"/>';
  }).join("");

  return '<g id="visual-animated-interface" data-active-row="' + activeRow + '">' +
    primaryHeadline(scene.headline, width / 2, Math.round(height * 0.25), width, "middle") +
    '<text x="' + x + '" y="' + (y - 26) + '" fill="' + accent +
    '" font-family="Arial,sans-serif" font-size="17" letter-spacing="4">LIVE SYSTEM / INTERFACE</text>' +
    '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h +
    '" rx="18" fill="#0d1117" stroke="#5b6877" stroke-opacity=".7" stroke-width="2"/>' +
    '<path d="M' + x + " " + (y + 54) + " H" + (x + w) + '" stroke="#303a46"/>' +
    '<circle cx="' + (x + 30) + '" cy="' + (y + 28) + '" r="6" fill="#b9c4cf"/>' +
    '<circle cx="' + (x + 52) + '" cy="' + (y + 28) + '" r="6" fill="#65717e"/>' +
    '<circle cx="' + (x + 74) + '" cy="' + (y + 28) + '" r="6" fill="#65717e"/>' +
    text(x + 104, y + 36, "SYSTEM STATUS", { size: 17, weight: 700, spacing: 1.5 }) +
    text(x + 32, y + 104, escapeXml(body), { fill: "#8f9ba8", size: 15, spacing: 2 }) +
    rows +
    '<rect x="' + (x + 32) + '" y="' + (y + h - 32) + '" width="' + Math.round((w - 64) * ((activeRow + 1) / 4)) +
    '" height="4" rx="2" fill="' + accent + '"/></g>';
}

function createDiagramVisual(scene: RenderScene, width: number, height: number, localFrame: number, fps: number): string {
  const accent = scene.accentColor ?? "#9db9d5";
  const centerY = Math.round(height * 0.49);
  const left = Math.round(width * 0.15);
  const right = Math.round(width * 0.85);
  const gap = (right - left) / 3;
  const nodeHalfWidth = Math.min(72, Math.max(28, Math.round(gap * 0.34)));
  const nodeLabelSize = nodeHalfWidth < 45 ? 10 : 14;
  const activeNode = Math.min(3, Math.floor(localFrame / Math.max(1, Math.round(fps * 0.7))) % 4);
  const labels = ["INPUT", "ANALYZE", "PROCESS", "OUTPUT"];
  const nodes = labels.map((label, index) => {
    const cx = Math.round(left + gap * index);
    const active = index === activeNode;
    const fill = active ? accent : "#18212b";
    return '<rect x="' + (cx - nodeHalfWidth) + '" y="' + (centerY - 42) +
      '" width="' + (nodeHalfWidth * 2) + '" height="84" rx="14" fill="' + fill + '" fill-opacity="' +
      (active ? ".22" : "1") + '" stroke="' + (active ? accent : "#536170") +
      '" stroke-width="' + (active ? "3" : "1.5") + '"/>' +
      '<circle cx="' + cx + '" cy="' + (centerY - 13) + '" r="5" fill="' + (active ? accent : "#8a97a5") + '"/>' +
      text(cx, centerY + 20, label, { fill: active ? "#f1f3f5" : "#aeb8c4", size: nodeLabelSize, weight: 700, anchor: "middle", spacing: 1 });
  }).join("");
  const connectors = [0, 1, 2].map((index) => {
    const x1 = Math.round(left + gap * index + nodeHalfWidth + 4);
    const x2 = Math.round(left + gap * (index + 1) - nodeHalfWidth - 4);
    const active = index < activeNode;
    return '<path d="M' + x1 + " " + centerY + " H" + x2 +
      '" fill="none" stroke="' + (active ? accent : "#485461") + '" stroke-width="3" stroke-linecap="round"/>' +
      '<path d="M' + (x2 - 9) + " " + (centerY - 7) + " L" + (x2) + " " + centerY + " L" +
      (x2 - 9) + " " + (centerY + 7) + '" fill="none" stroke="' + (active ? accent : "#485461") + '" stroke-width="2"/>';
  }).join("");
  const body = scene.body ? escapeXml(scene.body) : "A step-by-step system flow";

  return '<g id="visual-diagram" data-active-node="' + activeNode + '">' +
    text(width / 2, Math.round(height * 0.30), "SYSTEM FLOW / " + String(activeNode + 1).padStart(2, "0") + " OF 04", { fill: accent, size: 19, anchor: "middle", spacing: 4 }) +
    primaryHeadline(scene.headline, width / 2, Math.round(height * 0.37), width, "middle") +
    text(width / 2, Math.round(height * 0.41), body, { fill: "#9ba6b2", size: 20, anchor: "middle" }) +
    connectors + nodes +
    text(width / 2, Math.round(height * 0.64), "CONNECTED / VERIFIED / CONTROLLED", { fill: "#768391", size: 15, anchor: "middle", spacing: 3 }) +
    "</g>";
}

function createObjectVisual(scene: RenderScene, width: number, height: number, localFrame: number, fps: number): string {
  const accent = scene.accentColor ?? "#9db9d5";
  const cx = Math.round(width * 0.5);
  const cy = Math.round(height * 0.49);
  const radius = Math.round(Math.min(width, height) * 0.14);
  const angle = ((localFrame / Math.max(1, fps * 5)) * 360).toFixed(2);
  const drift = Math.sin((localFrame / Math.max(1, fps)) * 1.7) * 18;
  const body = scene.body ? escapeXml(scene.body) : "OBJECT / MOTION STUDY";

  const hexagonPoints: Array<[number, number]> = [
    [cx, cy - radius],
    [cx + radius * 0.86, cy - radius * 0.5],
    [cx + radius * 0.86, cy + radius * 0.5],
    [cx, cy + radius],
    [cx - radius * 0.86, cy + radius * 0.5],
    [cx - radius * 0.86, cy - radius * 0.5],
  ];
  const hexagon = hexagonPoints
    .map(([pointX, pointY]) => Math.round(pointX) + "," + Math.round(pointY))
    .join(" ");

  return '<g id="visual-object-animation" data-rotation="' + angle + '">' +
    '<ellipse cx="' + cx + '" cy="' + (cy + radius * 1.6 + drift) + '" rx="' + (radius * 1.25) +
    '" ry="' + Math.round(radius * 0.2) + '" fill="' + accent + '" fill-opacity=".14"/>' +
    '<ellipse cx="' + cx + '" cy="' + (cy + drift) + '" rx="' + (radius * 1.7) + '" ry="' +
    Math.round(radius * 0.58) + '" fill="none" stroke="' + accent + '" stroke-opacity=".48" stroke-width="2" transform="rotate(-22 ' + cx + " " + cy + ')"/>' +
    '<g transform="translate(0 ' + drift.toFixed(2) + ')">' +
    '<g transform="rotate(' + angle + " " + cx + " " + cy + ')">' +
    '<polygon points="' + hexagon + '" fill="#17212b" stroke="' + accent + '" stroke-width="4"/>' +
    '<path d="M' + cx + " " + (cy - radius) + " V" + (cy + radius) +
    " M" + (cx - radius * 0.86) + " " + (cy - radius * 0.5) + " L" +
    (cx + radius * 0.86) + " " + (cy + radius * 0.5) +
    " M" + (cx + radius * 0.86) + " " + (cy - radius * 0.5) + " L" +
    (cx - radius * 0.86) + " " + (cy + radius * 0.5) +
    '" fill="none" stroke="' + accent + '" stroke-opacity=".75" stroke-width="2"/>' +
    '<circle cx="' + cx + '" cy="' + cy + '" r="' + Math.round(radius * 0.19) + '" fill="' + accent + '"/>' +
    "</g></g>" +
    primaryHeadline(scene.headline, cx, Math.round(height * 0.75), width, "middle") +
    text(cx, Math.round(height * 0.79), body, { fill: "#9ba6b2", size: 18, anchor: "middle", spacing: 1 }) +
    "</g>";
}

function createImageVisual(scene: RenderScene, width: number, height: number): string {
  const accent = scene.accentColor ?? "#9db9d5";
  return '<g id="visual-image-frame">' +
    text(80, Math.round(height * 0.22), "VISUAL / ASSET FRAME", { fill: accent, size: 18, spacing: 5 }) +
    primaryHeadline(scene.headline, 80, Math.round(height * 0.77), width, "start") +
    (scene.body ? text(80, Math.round(height * 0.82), escapeXml(scene.body), { fill: "#d0d6dd", size: 22 }) : "") +
    '<path d="M80 ' + Math.round(height * 0.85) + " H" + (width - 80) + '" stroke="' + accent + '" stroke-opacity=".7" stroke-width="3"/></g>';
}

function createVideoVisual(scene: RenderScene, width: number, height: number): string {
  const accent = scene.accentColor ?? "#9db9d5";
  const titleY = Math.round(height * 0.76);
  return '<g id="visual-video-overlay">' +
    '<rect x="56" y="' + Math.round(height * 0.64) + '" width="' + (width - 112) +
    '" height="' + Math.round(height * 0.22) + '" rx="20" fill="#070a0e" fill-opacity=".62"/>' +
    text(88, Math.round(height * 0.70), "ANITHIUM / VIDEO FOOTAGE", { fill: accent, size: 17, spacing: 4 }) +
    primaryHeadline(scene.headline, 88, titleY, width, "start") +
    (scene.body ? text(88, Math.round(height * 0.81), escapeXml(scene.body), { fill: "#d0d6dd", size: 20 }) : "") +
    "</g>";
}


function splitCaptionSegments(narration: string, maxCharsPerLine: number): string[] {
  const words = narration.trim().replace(/\\s+/g, " ").split(" ").filter(Boolean);
  const segments: string[] = [];
  let current: string[] = [];
  let currentLength = 0;
  const maxSegmentChars = Math.max(36, maxCharsPerLine * 1.65);

  for (const word of words) {
    const nextLength = currentLength + (current.length > 0 ? 1 : 0) + word.length;
    if (current.length > 0 && (nextLength > maxSegmentChars || current.length >= 7)) {
      segments.push(current.join(" "));
      current = [];
      currentLength = 0;
    }

    current.push(word);
    currentLength += (current.length > 1 ? 1 : 0) + word.length;

    if (/[.!?]$/.test(word)) {
      segments.push(current.join(" "));
      current = [];
      currentLength = 0;
    }
  }

  if (current.length > 0) segments.push(current.join(" "));
  return segments;
}

function wrapCaptionLine(value: string, maxChars: number): string[] {
  const words = value.split(/\\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? current + " " + word : word;
    if (current && candidate.length > maxChars) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }

  if (current) lines.push(current);
  return lines.slice(0, 2);
}

function createCaptionVisual(scene: RenderScene, width: number, height: number, localFrame: number, fps: number): string {
  const narration = scene.narration?.trim();
  if (!narration) return "";

  const fontSize = clamp(Math.round(width * 0.026), 22, 38);
  const maxCharsPerLine = clamp(Math.floor((width * 0.76) / (fontSize * 0.56)), 18, 58);
  let caption = "";
  let captionIndex = 0;
  if (scene.captionSegments && scene.captionSegments.length > 0) {
    const currentTime = localFrame / fps;
    captionIndex = scene.captionSegments.findIndex((segment) =>
      currentTime >= segment.startSeconds && currentTime < segment.endSeconds,
    );
    caption = scene.captionSegments[captionIndex]?.text ?? "";
    if (!caption) return "";
  } else {
    const segments = splitCaptionSegments(narration, maxCharsPerLine);
    if (segments.length === 0) return "";

    const totalWords = segments.reduce((sum, segment) => sum + segment.split(/\\s+/).length, 0);
    const progress = clamp((localFrame + 0.5) / scene.durationFrames, 0, 0.999999) * totalWords;
    let accumulatedWords = 0;
    captionIndex = segments.length - 1;

    for (let index = 0; index < segments.length; index += 1) {
      const segmentWords = segments[index]?.split(/\\s+/).length ?? 0;
      accumulatedWords += segmentWords;
      if (progress < accumulatedWords) {
        captionIndex = index;
        break;
      }
    }
    caption = segments[captionIndex] ?? "";
  }
  const lines = wrapCaptionLine(caption, maxCharsPerLine);
  const lineHeight = Math.round(fontSize * 1.28);
  const paddingY = Math.round(fontSize * 0.55);
  const boxWidth = Math.round(width * 0.84);
  const boxHeight = lines.length * lineHeight + paddingY * 2;
  const boxX = Math.round((width - boxWidth) / 2);
  const boxY = height - Math.round(height * 0.10) - boxHeight;
  const accent = scene.accentColor ?? "#9db9d5";
  const textStartY = boxY + paddingY + fontSize;
  const captionText = lines.map((line, index) =>
    text(width / 2, textStartY + index * lineHeight, escapeXml(line), {
      fill: "#f6f8fa",
      size: fontSize,
      weight: 600,
      anchor: "middle",
    }),
  ).join("");

  return '<g id="auto-captions" data-caption-index="' + captionIndex + '">' +
    '<rect x="' + boxX + '" y="' + boxY + '" width="' + boxWidth + '" height="' + boxHeight +
    '" rx="14" fill="#05080c" fill-opacity=".88" stroke="' + accent +
    '" stroke-opacity=".58" stroke-width="1.5"/>' +
    captionText +
    "</g>";
}

export function getActiveScene(manifest: RenderManifest, frame: number) {
  let cursor = 0;

  for (const [index, scene] of manifest.scenes.entries()) {
    if (frame < cursor + scene.durationFrames) {
      return { scene, sceneIndex: index, localFrame: frame - cursor };
    }
    cursor += scene.durationFrames;
  }

  const lastIndex = manifest.scenes.length - 1;
  const lastScene = manifest.scenes[lastIndex];
  if (!lastScene) throw new Error("A render manifest must contain at least one scene.");

  return {
    scene: lastScene,
    sceneIndex: lastIndex,
    localFrame: lastScene.durationFrames - 1,
  };
}

export function createFrameSvg(manifest: RenderManifest, frame: number, hasBackgroundImage = false): string {
  const active = getActiveScene(manifest, frame);
  const { scene, sceneIndex, localFrame } = active;
  const { width, height, fps } = manifest;
  const reveal = clamp(localFrame / Math.max(1, Math.round(fps * 0.65)), 0, 1);
  const translateY = 28 * (1 - reveal);
  const accent = scene.accentColor ?? "#9db9d5";
  const progress = clamp((localFrame + 1) / scene.durationFrames, 0, 1);
  const barWidth = Math.round((width - 160) * progress);
  const sceneNumber = String(sceneIndex + 1).padStart(2, "0");
  const totalScenes = String(manifest.scenes.length).padStart(2, "0");
  const glowX = Math.round(width * 0.76);
  const glowY = Math.round(height * 0.36);
  const radius = Math.round(Math.min(width, height) * 0.23);
  const background = hasBackgroundImage
    ? '<rect width="100%" height="100%" fill="#08090b" fill-opacity=".46"/>'
    : '<rect width="100%" height="100%" fill="#08090b"/>';

  let visual = "";
  switch (scene.visualType) {
    case "ANIMATED_INTERFACE":
      visual = createInterfaceVisual(scene, width, height, localFrame, fps);
      break;
    case "DIAGRAM":
      visual = createDiagramVisual(scene, width, height, localFrame, fps);
      break;
    case "OBJECT_ANIMATION":
      visual = createObjectVisual(scene, width, height, localFrame, fps);
      break;
    case "IMAGE":
      visual = createImageVisual(scene, width, height);
      break;
    case "VIDEO":
      visual = hasBackgroundImage
        ? createVideoVisual(scene, width, height)
        : '<g id="visual-video-placeholder">' +
          text(80, Math.round(height * 0.43), "VIDEO SOURCE REQUIRED", { fill: accent, size: 20, spacing: 5 }) +
          primaryHeadline(scene.headline, 80, Math.round(height * 0.53), width, "start") +
          text(80, Math.round(height * 0.60), "Select a video clip from the project media library.", { fill: "#aeb6c1", size: 22 }) +
          "</g>";
      break;
    default:
      visual = createKineticVisual(scene, width, height, reveal, translateY);
  }

  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height +
    '" viewBox="0 0 ' + width + " " + height + '">' +
    '<defs>' +
    '<radialGradient id="glow" cx="76%" cy="18%" r="72%"><stop offset="0%" stop-color="#263747" stop-opacity=".62"/><stop offset="100%" stop-color="#08090b" stop-opacity="0"/></radialGradient>' +
    '<linearGradient id="line" x1="0" x2="1"><stop offset="0%" stop-color="' + accent +
    '" stop-opacity=".95"/><stop offset="100%" stop-color="' + accent + '" stop-opacity=".08"/></linearGradient>' +
    "</defs>" + background +
    '<rect width="100%" height="100%" fill="url(#glow)"/>' +
    '<circle cx="' + glowX + '" cy="' + glowY + '" r="' + radius + '" fill="none" stroke="' + accent + '" stroke-opacity=".18" stroke-width="2"/>' +
    '<circle cx="' + glowX + '" cy="' + glowY + '" r="' + Math.round(radius * 0.74) + '" fill="none" stroke="' + accent + '" stroke-opacity=".10" stroke-width="2"/>' +
    '<path d="M80 ' + Math.round(height * 0.22) + " H" + (width - 80) + '" stroke="#c5ccd4" stroke-opacity=".18"/>' +
    text(80, Math.round(height * 0.18), "ANITHIUM / MOTION SYSTEM", { fill: "#aeb8c4", size: 22, spacing: 7 }) +
    visual +
    createCaptionVisual(scene, width, height, localFrame, fps) +
    text(80, height - 105, "DESIGNED FOR CONTROL", { fill: "#7f8995", size: 18, spacing: 4 }) +
    text(width - 80, height - 105, sceneNumber + " / " + totalScenes, { fill: "#7f8995", size: 18, anchor: "end", spacing: 4 }) +
    '<rect x="80" y="' + (height - 72) + '" width="' + (width - 160) + '" height="3" fill="#27303a"/>' +
    '<rect x="80" y="' + (height - 72) + '" width="' + barWidth + '" height="3" fill="' + accent + '"/></svg>';
}
