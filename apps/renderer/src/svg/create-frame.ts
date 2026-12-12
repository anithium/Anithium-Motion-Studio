import type { RenderManifest } from "@anithium/shared";
import { escapeXml } from "./escape.js";

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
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
  const opacity = reveal.toFixed(3);
  const translateY = (28 * (1 - reveal)).toFixed(2);
  const accent = scene.accentColor ?? "#9db9d5";
  const title = escapeXml(scene.headline);
  const body = scene.body ? escapeXml(scene.body) : "";
  const kicker = escapeXml(scene.kicker ?? "TECHNOLOGY / EXPLAINED");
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

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <radialGradient id="glow" cx="76%" cy="18%" r="72%">
      <stop offset="0%" stop-color="#263747" stop-opacity=".62"/>
      <stop offset="100%" stop-color="#08090b" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="line" x1="0" x2="1">
      <stop offset="0%" stop-color="${accent}" stop-opacity=".95"/>
      <stop offset="100%" stop-color="${accent}" stop-opacity=".08"/>
    </linearGradient>
  </defs>
  ${background}
  <rect width="100%" height="100%" fill="url(#glow)"/>
  <circle cx="${glowX}" cy="${glowY}" r="${radius}" fill="none" stroke="${accent}" stroke-opacity=".18" stroke-width="2"/>
  <circle cx="${glowX}" cy="${glowY}" r="${Math.round(radius * .74)}" fill="none" stroke="${accent}" stroke-opacity=".10" stroke-width="2"/>
  <path d="M80 ${Math.round(height * .22)} H${width - 80}" stroke="#c5ccd4" stroke-opacity=".18"/>
  <text x="80" y="${Math.round(height * .18)}" fill="#aeb8c4" font-family="Arial,sans-serif" font-size="22" letter-spacing="7">ANITHIUM / MOTION SYSTEM</text>
  <g opacity="${opacity}" transform="translate(0 ${translateY})">
    <text x="80" y="${Math.round(height * .43)}" fill="${accent}" font-family="Arial,sans-serif" font-size="20" letter-spacing="5">${kicker}</text>
    <text x="80" y="${Math.round(height * .53)}" fill="#f1f3f5" font-family="Arial,sans-serif" font-size="68" font-weight="700" letter-spacing="-2">${title}</text>
    ${body ? `<text x="80" y="${Math.round(height * .60)}" fill="#aeb6c1" font-family="Arial,sans-serif" font-size="27">${body}</text>` : ""}
    <path d="M80 ${Math.round(height * .66)} H${width - 80}" stroke="url(#line)" stroke-width="3"/>
  </g>
  <text x="80" y="${height - 105}" fill="#7f8995" font-family="Arial,sans-serif" font-size="18" letter-spacing="4">DESIGNED FOR CONTROL</text>
  <text x="${width - 80}" y="${height - 105}" text-anchor="end" fill="#7f8995" font-family="Arial,sans-serif" font-size="18" letter-spacing="4">${sceneNumber} / ${totalScenes}</text>
  <rect x="80" y="${height - 72}" width="${width - 160}" height="3" fill="#27303a"/>
  <rect x="80" y="${height - 72}" width="${barWidth}" height="3" fill="${accent}"/>
</svg>`;
}
