import type { RenderScene } from "@anithium/shared";
import { escapeXml } from "./escape.js";

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function easeOut(value: number): number {
  const progress = clamp(value, 0, 1);
  return 1 - Math.pow(1 - progress, 3);
}

function splitNarration(value: string): string[] {
  const words = value.trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
  const segments: string[] = [];
  let current: string[] = [];

  for (const word of words) {
    current.push(word);
    if (current.length >= 5 || /[.!?]$/.test(word)) {
      segments.push(current.join(" "));
      current = [];
    }
  }

  if (current.length > 0) segments.push(current.join(" "));
  return segments;
}

function wrapWords(words: string[], maxChars: number): string[][] {
  const lines: string[][] = [];
  let line: string[] = [];
  let count = 0;

  for (const word of words) {
    const nextCount = count + (line.length > 0 ? 1 : 0) + word.length;
    if (line.length > 0 && nextCount > maxChars) {
      lines.push(line);
      line = [];
      count = 0;
    }
    line.push(word);
    count += (line.length > 1 ? 1 : 0) + word.length;
  }

  if (line.length > 0) lines.push(line);
  return lines.slice(0, 2);
}


const ARIAL_WIDTHS: Record<string, number> = {
  A: .667, B: .667, C: .722, D: .722, E: .611, F: .556, G: .778, H: .722, I: .278,
  J: .5, K: .667, L: .556, M: .833, N: .722, O: .778, P: .611, Q: .778, R: .667,
  S: .611, T: .611, U: .722, V: .667, W: .944, X: .667, Y: .667, Z: .611,
  a: .556, b: .611, c: .5, d: .611, e: .556, f: .333, g: .611, h: .611, i: .278,
  j: .278, k: .556, l: .278, m: .889, n: .611, o: .611, p: .611, q: .611, r: .389,
  s: .5, t: .333, u: .611, v: .556, w: .778, x: .556, y: .556, z: .5,
  "0": .556, "1": .556, "2": .556, "3": .556, "4": .556, "5": .556, "6": .556,
  "7": .556, "8": .556, "9": .556, "-": .333, "_": .556, ".": .278, ",": .278,
  ":": .278, ";": .278, "!": .278, "?": .556, "'": .191, '"': .355, "/": .278,
  "(": .333, ")": .333, "&": .667, "%": .889, "+": .584,
};

function measureSvgText(value: string, fontSize: number, letterSpacing = 0): number {
  let width = 0;
  const characters = Array.from(value);
  for (const character of characters) width += (ARIAL_WIDTHS[character] ?? .62) * fontSize;
  return Math.max(0, width + Math.max(0, characters.length - 1) * letterSpacing);
}

function hashSceneSeed(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createSeededRandom(seed: number): () => number {
  let state = seed || 0x9e3779b9;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function wrapWordsByWidth(words: string[], maxWidth: number, fontSize: number, letterSpacing = 0): string[][] {
  const lines: string[][] = [];
  let current: string[] = [];
  let currentWidth = 0;
  const wordGap = fontSize * .22;

  for (const word of words) {
    const wordWidth = measureSvgText(word, fontSize, letterSpacing);
    if (current.length > 0 && currentWidth + wordGap + wordWidth > maxWidth) {
      lines.push(current);
      current = [];
      currentWidth = 0;
    }
    if (wordWidth > maxWidth && current.length === 0) {
      // Never split a real word into fragments. The caller reduces the type size
      // first and uses SVG textLength as a final guard for exceptionally long tokens.
      lines.push([word]);
      continue;
    }
    current.push(word);
    currentWidth += (current.length > 1 ? wordGap : 0) + wordWidth;
  }
  if (current.length > 0) lines.push(current);
  return lines;
}

// This vector outline is traced from the supplied official logo artwork.
// Keep the three original mark components intact; only the fill color is themeable.
const OFFICIAL_ANITHIUM_LOGO_PATH =
  "M 540 389 L 618 524 L 630 537 L 657 545 L 809 545 L 673 316 Z " +
  "M 808 211 L 335 325 L 188 544 L 505 371 Z " +
  "M 496 12 L 480 3 L 465 0 L 360 0 L 340 5 L 322 18 L 0 545 " +
  "L 273 356 L 405 145 L 413 144 L 418 148 L 487 261 L 628 227 Z";

export function createBrandMark(width: number, height: number, color = "#75C6B5"): string {
  const x = Math.round(width * 0.07);
  const y = Math.round(height * 0.055);
  const logoWidth = Math.round(width * 0.052);
  const scale = logoWidth / 810;
  return '<g id="anithium-official-logo" transform="translate(' + x + " " + y + ') scale(' + scale.toFixed(4) + ')">' +
    '<path d="' + OFFICIAL_ANITHIUM_LOGO_PATH + '" fill="' + color + '" fill-rule="nonzero"/>' +
    "</g>";
}

export function createKineticHero(scene: RenderScene, width: number, height: number, localFrame: number, fps: number): string {
  const accent = scene.accentColor ?? "#75C6B5";
  const coral = "#F17D78";
  const paper = "#F4F6F7";
  const direction = scene.visualDirection?.toUpperCase() ?? "";
  const style = direction.includes("MOTION_STYLE: TECH_EXPLAINER") ? "TECH_EXPLAINER"
    : direction.includes("MOTION_STYLE: DATA_STORY") ? "DATA_STORY"
    : direction.includes("MOTION_STYLE: ABSTRACT_TECH") ? "ABSTRACT_TECH"
    : "KINETIC_EDITORIAL";
  const rawKicker = scene.kicker?.trim() ?? "TECHNOLOGY / EXPLAINED";
  const kicker = /ANITHIUM|MOTION SYSTEM|MOTION STUDIO/i.test(rawKicker) ? "TECHNOLOGY / EXPLAINED" : rawKicker;
  const words = scene.headline.trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
  const seed = hashSceneSeed(scene.id + "|" + scene.headline + "|" + direction);
  const hostMode = /PRESENTER_MODE:\s*ANIME_HOST/i.test(direction);
  // With a host enabled, reserve the left column for copy and the right column for the character.
  const visualOnRight = hostMode ? true : seed % 2 === 0;
  const titleX = Math.round(width * (visualOnRight ? .075 : .535));
  const titleMaxWidth = Math.round(width * .39);
  const availableWidth = hostMode ? Math.round(width * .40) : titleMaxWidth;
  const speed = direction.includes("MOTION_INTENSITY: CALM") ? 1.35
    : direction.includes("MOTION_INTENSITY: HIGH_ENERGY") ? .72
    : 1;

  let fontSize = clamp(Math.round(width * .064), 30, 76);
  let lines = wrapWordsByWidth(words, availableWidth, fontSize, -1.1);
  const hasOversizedWord = () => words.some((word) => measureSvgText(word, fontSize, -1.1) > availableWidth);
  while ((lines.length > 3 || hasOversizedWord()) && fontSize > 20) {
    fontSize -= 2;
    lines = wrapWordsByWidth(words, availableWidth, fontSize, -1.1);
  }

  const lineHeight = Math.round(fontSize * 1.16);
  const titleY = Math.round(height * .315);
  const random = createSeededRandom(seed ^ 0xa5a5a5a5);
  let wordIndex = 0;
  let titleMarkup = "";

  for (let lineIndex = 0; lineIndex < Math.min(3, lines.length); lineIndex += 1) {
    const currentLine = lines[lineIndex] ?? [];
    let cursorX = titleX;
    const baseline = titleY + lineIndex * lineHeight;
    for (const word of currentLine) {
      const delay = wordIndex * Math.max(3, Math.round(fps * .12 * speed));
      const progress = clamp((localFrame - delay) / Math.max(5, Math.round(fps * .28 * speed)), 0, 1);
      const reveal = easeOut(progress);
      const rotationStart = (random() - .5) * 12;
      const offsetY = (1 - reveal) * fontSize * .48;
      const pop = .82 + .18 * reveal + .07 * Math.sin(progress * Math.PI);
      const isWarning = /BREACH|RISK|DANGER|ALERT|EXPOSED|ATTACK|LEAK|VULNERABLE|HACK|THREAT/i.test(word);
      const isEmphasis = isWarning || wordIndex === words.length - 1;
      const fill = isWarning ? coral : isEmphasis ? accent : paper;
      const measuredWordWidth = measureSvgText(word, fontSize, -1.1);
      const wordWidth = Math.min(measuredWordWidth, availableWidth);
      const textLength = measuredWordWidth > availableWidth
        ? ' textLength="' + availableWidth + '" lengthAdjust="spacingAndGlyphs"'
        : "";
      const rotate = rotationStart * (1 - reveal);
      titleMarkup += '<g opacity="' + reveal.toFixed(3) + '" transform="translate(' + cursorX.toFixed(1) + " " +
        (baseline + offsetY).toFixed(1) + ') rotate(' + rotate.toFixed(2) + ') scale(' + pop.toFixed(3) + ')">' +
        '<text x="0" y="0" fill="' + fill + '" font-family="Arial,Helvetica,sans-serif" font-size="' +
        fontSize + '" font-weight="800" letter-spacing="-1.1"' + textLength + '>' + escapeXml(word) + "</text></g>";
      cursorX += wordWidth + fontSize * .28;
      wordIndex += 1;
    }
  }

  const kickerLabel = style === "DATA_STORY" ? "INSIGHT / VISUALISED"
    : style === "TECH_EXPLAINER" ? "SYSTEMS / EXPLAINED"
    : style === "ABSTRACT_TECH" ? "IDEAS / IN MOTION"
    : kicker.toUpperCase();
  const labelY = Math.round(height * .245);
  const ruleY = Math.round(height * .485);
  const ruleProgress = easeOut((localFrame - Math.round(fps * .12)) / Math.max(1, Math.round(fps * .62)));
  const ruleWidth = Math.round(availableWidth * ruleProgress);
  const ruleEnd = titleX + ruleWidth;
  const ruleStart = titleX;

  return '<g id="visual-kinetic-typography" data-motion-style="' + style + '" data-layout-side="' + (visualOnRight ? "left" : "right") + '">' +
    '<text x="' + titleX + '" y="' + labelY + '" fill="' + accent +
    '" font-family="Arial,Helvetica,sans-serif" font-size="' + Math.max(13, Math.round(width * .015)) +
    '" font-weight="700" letter-spacing="2.6">' + escapeXml(kickerLabel) + "</text>" +
    titleMarkup +
    '<path d="M' + ruleStart + " " + ruleY + " H" + ruleEnd +
    '" stroke="' + accent + '" stroke-width="3" stroke-linecap="round" opacity=".88" stroke-dasharray="' +
    availableWidth + '" stroke-dashoffset="' + Math.round(availableWidth * (1 - ruleProgress)) + '"/>' +
    '<circle cx="' + ruleEnd + '" cy="' + ruleY + '" r="4" fill="' + coral + '" opacity="' + ruleProgress.toFixed(3) + '"/>' +
    "</g>";
}

export function createKineticNarration(scene: RenderScene, width: number, height: number, localFrame: number, fps: number): string {
  const narration = scene.narration?.trim();
  if (!narration) return "";
  const direction = scene.visualDirection?.toUpperCase() ?? "";
  const hostMode = /PRESENTER_MODE:\s*ANIME_HOST/i.test(direction);
  const fontSize = clamp(Math.round(width * (hostMode ? .026 : .029)), 23, 34);
  const captionWidth = width * (hostMode ? .46 : .84);
  const maxLines = 2;
  let segmentText = "";
  let segmentProgress = 0;
  let segmentIndex = 0;

  if (scene.captionSegments && scene.captionSegments.length > 0) {
    const currentTime = localFrame / fps;
    segmentIndex = scene.captionSegments.findIndex((segment) =>
      currentTime >= segment.startSeconds && currentTime < segment.endSeconds,
    );
    const activeSegment = scene.captionSegments[segmentIndex];
    if (!activeSegment) return "";
    segmentText = activeSegment.text;
    segmentProgress = clamp(
      (currentTime - activeSegment.startSeconds) / (activeSegment.endSeconds - activeSegment.startSeconds),
      0,
      .999,
    );
  } else {
    const segments = splitNarration(narration);
    const totalWords = segments.reduce((sum, item) => sum + item.split(/\s+/).length, 0);
    const wordProgress = clamp((localFrame + 1) / scene.durationFrames, 0, .999) * totalWords;
    let passedWords = 0;
    segmentIndex = Math.max(0, segments.length - 1);
    for (let index = 0; index < segments.length; index += 1) {
      const count = segments[index]?.split(/\s+/).length ?? 0;
      if (wordProgress < passedWords + count) {
        segmentIndex = index;
        segmentProgress = clamp((wordProgress - passedWords) / Math.max(1, count), 0, .999);
        break;
      }
      passedWords += count;
    }
    segmentText = segments[segmentIndex] ?? "";
  }

  const words = segmentText.split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  let visibleWords = Math.max(1, Math.min(words.length, Math.ceil(segmentProgress * words.length)));
  let visible = words.slice(0, visibleWords);
  let effectiveFontSize = fontSize;
  let lines = wrapWordsByWidth(visible, captionWidth, effectiveFontSize, -.35);
  while (lines.length > maxLines && effectiveFontSize > 18) {
    effectiveFontSize -= 1;
    lines = wrapWordsByWidth(visible, captionWidth, effectiveFontSize, -.35);
  }
  const xStart = Math.round(width * .08);
  const yStart = Math.round(height * .612);
  const lineHeight = Math.round(effectiveFontSize * 1.16);
  let wordIndex = 0;
  let textMarkup = "";

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const currentLine = lines[lineIndex] ?? [];
    let cursorX = xStart;
    const baseline = yStart + lineIndex * lineHeight;
    for (const word of currentLine) {
      const progress = clamp((segmentProgress * words.length - wordIndex) / .58, 0, 1);
      const reveal = easeOut(progress);
      const isActive = wordIndex === visibleWords - 1;
      const isWarning = /BREACH|RISK|DANGER|ALERT|EXPOSED|ATTACK|LEAK|VULNERABLE|HACK|THREAT/i.test(word);
      const fill = isWarning ? "#F17D78" : isActive ? "#75C6B5" : "#F4F6F7";
      const wordWidth = measureSvgText(word, effectiveFontSize, -.35);
      textMarkup += '<g opacity="' + reveal.toFixed(3) + '" transform="translate(' + cursorX.toFixed(1) + " " +
        (baseline + 9 * (1 - reveal)).toFixed(1) + ') scale(' + (.94 + .06 * reveal).toFixed(3) + ')">' +
        '<text x="0" y="0" fill="' + fill + '" font-family="Arial,Helvetica,sans-serif" font-size="' +
        effectiveFontSize + '" font-weight="' + (isActive ? "750" : "600") + '" letter-spacing="-.35">' +
        escapeXml(word) + "</text></g>";
      cursorX += wordWidth + effectiveFontSize * .23;
      wordIndex += 1;
    }
  }

  return '<g id="kinetic-narration" data-segment-index="' + segmentIndex + '" data-word-count="' + visibleWords + '">' +
    '<path d="M' + xStart + " " + Math.round(height * .59) + " H" + Math.round(width * .92) +
    '" stroke="#75C6B5" stroke-opacity=".26" stroke-width="1"/>' +
    textMarkup +
    "</g>";
}

export function createPresenterCharacter(width: number, height: number, localFrame: number, fps: number): string {
  const time = localFrame / fps;
  const enter = easeOut(localFrame / Math.max(1, Math.round(fps * 0.72)));
  const slideX = Math.round((1 - enter) * 205);
  const bob = Math.sin(time * 4.2) * 4;
  const armAngle = Math.sin(time * 2.8) * 17 - 10;
  const cycle = localFrame % Math.max(1, Math.round(fps * 3.4));
  const blinking = cycle < 3;
  const mouthOpen = Math.sin(time * 14) > -0.1;
  const mouthMarkup = mouthOpen
    ? '<ellipse cx="143" cy="186" rx="9" ry="7" fill="#773E48"/><path d="M136 188 Q143 194 150 188" fill="none" stroke="#F08A86" stroke-width="2"/>'
    : '<path d="M134 185 Q143 191 152 185" fill="none" stroke="#8D4C50" stroke-width="3" stroke-linecap="round"/>';
  const eyesMarkup = blinking
    ? '<path d="M104 139 Q115 133 126 139 M158 139 Q169 133 180 139" fill="none" stroke="#142A3A" stroke-width="4" stroke-linecap="round"/>'
    : '<ellipse cx="115" cy="140" rx="10" ry="13" fill="#F7FBFE"/><ellipse cx="169" cy="140" rx="10" ry="13" fill="#F7FBFE"/><ellipse cx="117" cy="142" rx="5" ry="8" fill="#1B9EBA"/><ellipse cx="171" cy="142" rx="5" ry="8" fill="#1B9EBA"/><circle cx="119" cy="138" r="2.5" fill="#FFFFFF"/><circle cx="173" cy="138" r="2.5" fill="#FFFFFF"/>';

  const x = Math.round(width * 0.625) + slideX;
  const y = Math.round(height * 0.35 + bob);

  return '<g id="anime-presenter" data-speaking="' + (mouthOpen ? "true" : "false") +
    '" opacity="' + enter.toFixed(3) + '" transform="translate(' + x + " " + y + ') scale(' + (0.78 + 0.04 * enter).toFixed(3) + ')">' +
    '<ellipse cx="144" cy="520" rx="85" ry="12" fill="#02080D" opacity=".45"/>' +
    '<path d="M80 250 Q94 222 119 218 L167 218 Q196 225 211 256 L233 429 Q221 471 188 480 L91 480 Q59 465 58 429 Z" fill="#102E43" stroke="#75C6B5" stroke-width="4"/>' +
    '<path d="M120 224 L144 270 L169 224 L157 322 L132 322 Z" fill="#F4F6F7"/>' +
    '<path d="M132 274 L144 305 L156 274" fill="none" stroke="#F17D78" stroke-width="5" stroke-linecap="round"/>' +
    '<path d="M99 243 L76 279 L61 390 Q62 416 84 416 L108 324" fill="#153D55" stroke="#3B9BB1" stroke-width="4" stroke-linejoin="round"/>' +
    '<circle cx="78" cy="410" r="18" fill="#E7AA8D"/>' +
    '<g transform="rotate(' + armAngle.toFixed(2) + ' 203 267)">' +
    '<path d="M188 247 Q214 239 228 262 L255 350 Q264 371 246 382 Q226 389 216 367 L190 301" fill="#153D55" stroke="#75C6B5" stroke-width="4" stroke-linejoin="round"/>' +
    '<path d="M243 372 Q254 365 266 376 L276 392 Q278 405 265 410 L245 401 Q233 391 243 372 Z" fill="#E7AA8D" stroke="#B97868" stroke-width="2"/>' +
    '</g>' +
    '<path d="M119 461 L117 509 L99 514 Q91 521 102 526 L145 526 L153 514 L154 463" fill="#132D42"/>' +
    '<path d="M162 463 L164 509 L184 514 Q194 521 183 526 L144 526 L139 515 L139 463" fill="#132D42"/>' +
    '<path d="M97 523 Q81 528 82 539 L150 539 Q158 532 145 523 Z M145 523 Q136 531 145 539 L211 539 Q219 529 201 523 Z" fill="#07131F" stroke="#3B5368" stroke-width="3"/>' +
    '<path d="M102 229 Q75 198 75 159 L66 117 Q62 65 101 39 Q130 15 171 30 Q211 39 216 88 L207 165 Q201 205 174 226 Z" fill="#E9B293" stroke="#B97868" stroke-width="3"/>' +
    '<ellipse cx="69" cy="153" rx="12" ry="19" fill="#E8AE91"/><ellipse cx="211" cy="153" rx="12" ry="19" fill="#E8AE91"/>' +
    '<path d="M67 125 Q48 82 69 46 Q83 17 120 12 Q158 -3 190 18 Q224 38 220 87 L213 119 Q201 89 177 76 Q152 91 116 88 Q93 91 76 108 Z" fill="#0B1927"/>' +
    '<path d="M76 91 Q58 47 95 22 L112 12 L105 55 Q130 46 145 20 L149 58 Q175 47 183 24 Q213 44 216 79 L208 111 Q193 89 176 84 Q152 101 119 94 L101 111 L92 88 Z" fill="#10283A"/>' +
    '<path d="M94 78 Q106 55 124 50 M151 54 Q171 50 186 67" fill="none" stroke="#75C6B5" stroke-opacity=".8" stroke-width="4" stroke-linecap="round"/>' +
    '<path d="M101 121 Q113 112 128 120 M157 120 Q173 112 185 121" fill="none" stroke="#263E50" stroke-width="5" stroke-linecap="round"/>' +
    eyesMarkup +
    '<path d="M138 158 Q144 164 150 158" fill="none" stroke="#C88973" stroke-width="2" stroke-linecap="round"/>' +
    '<ellipse cx="99" cy="174" rx="13" ry="5" fill="#E98788" opacity=".27"/><ellipse cx="190" cy="174" rx="13" ry="5" fill="#E98788" opacity=".27"/>' +
    mouthMarkup +
    '<path d="M105 215 Q143 234 181 214" fill="none" stroke="#D08D79" stroke-width="2" opacity=".65"/>' +
    '<path d="M220 140 Q240 130 231 116 M229 154 Q252 144 242 129" fill="none" stroke="#75C6B5" stroke-width="4" stroke-linecap="round" opacity="' +
    (mouthOpen ? ".9" : ".28") + '"/>' +
    "</g>";
}


export function createMotionGraphicsBed(scene: RenderScene, width: number, height: number, localFrame: number, fps: number): string {
  const direction = scene.visualDirection?.toUpperCase() ?? "";
  const style = direction.includes("MOTION_STYLE: TECH_EXPLAINER") ? "TECH_EXPLAINER"
    : direction.includes("MOTION_STYLE: DATA_STORY") ? "DATA_STORY"
    : direction.includes("MOTION_STYLE: ABSTRACT_TECH") ? "ABSTRACT_TECH"
    : "KINETIC_EDITORIAL";
  const intensity = direction.includes("MOTION_INTENSITY: CALM") ? .62
    : direction.includes("MOTION_INTENSITY: HIGH_ENERGY") ? 1.42
    : 1;
  const seed = hashSceneSeed(scene.id + "|" + scene.headline + "|" + direction);
  const random = createSeededRandom(seed);
  const hostMode = /PRESENTER_MODE:\s*ANIME_HOST/i.test(direction);
  const visualOnRight = hostMode ? false : seed % 2 === 0;
  const areaX = Math.round(width * (visualOnRight ? .59 : .07));
  const areaWidth = Math.round(width * .32);
  const centerX = areaX + areaWidth * (.43 + random() * .14);
  const centerY = Math.round(height * (.405 + random() * .045));
  const scale = Math.min(width, height);
  const phase = (localFrame / fps) * intensity;
  const teal = "#75C6B5";
  const amber = "#F0B86D";
  const coral = "#F17D78";
  const paper = "#F4F6F7";
  const entrance = easeOut((localFrame - Math.round(fps * .16)) / Math.max(1, Math.round(fps * .58)));

  if (style === "TECH_EXPLAINER") {
    const count = 4 + Math.floor(random() * 3);
    const points = Array.from({ length: count }, (_, index) => {
      const angle = (Math.PI * 2 * index) / count + random() * .22;
      const radiusX = areaWidth * (.24 + random() * .14);
      const radiusY = scale * (.055 + random() * .035);
      return {
        x: centerX + Math.cos(angle) * radiusX,
        y: centerY + Math.sin(angle) * radiusY,
        size: 4 + Math.round(random() * 5),
        colour: index % 4 === 0 ? amber : teal,
      };
    });
    const links = points.map((point, index) => {
      const next = points[(index + 1) % points.length]!;
      const active = (Math.floor(phase * 1.6) + index) % points.length === 0;
      return '<path d="M' + point.x.toFixed(1) + " " + point.y.toFixed(1) +
        " L" + next.x.toFixed(1) + " " + next.y.toFixed(1) +
        '" fill="none" stroke="' + (active ? amber : teal) + '" stroke-width="' + (active ? 3 : 2) +
        '" stroke-opacity="' + (.22 + .34 * entrance) + '" stroke-dasharray="5 9"/>';
    }).join("");
    const nodes = points.map((point, index) => {
      const active = (Math.floor(phase * 1.4) + index) % points.length === 0;
      const pulse = active ? 1 + .35 * Math.sin(phase * 5) : 1;
      return '<circle cx="' + point.x.toFixed(1) + '" cy="' + point.y.toFixed(1) + '" r="' +
        (point.size * pulse).toFixed(1) + '" fill="' + point.colour + '" fill-opacity="' +
        (.55 + .4 * entrance).toFixed(2) + '"/>' +
        (active ? '<circle cx="' + point.x.toFixed(1) + '" cy="' + point.y.toFixed(1) + '" r="' +
          (point.size * 2.5 * pulse).toFixed(1) + '" fill="none" stroke="' + point.colour +
          '" stroke-opacity=".6" stroke-width="2"/>' : "");
    }).join("");
    const packet = (phase * .45) % 1;
    const from = points[0]!;
    const to = points[1]!;
    const packetX = from.x + (to.x - from.x) * packet;
    const packetY = from.y + (to.y - from.y) * packet;
    return '<g id="motion-graphics-bed" data-variation="' + seed + '" opacity="' + entrance.toFixed(2) + '">' +
      links + nodes + '<circle cx="' + packetX.toFixed(1) + '" cy="' + packetY.toFixed(1) +
      '" r="5" fill="' + paper + '"/></g>';
  }

  if (style === "DATA_STORY") {
    const count = 4 + Math.floor(random() * 3);
    const gap = areaWidth / (count + 1);
    const baseY = Math.round(height * .565);
    const bars = Array.from({ length: count }, (_, index) => {
      const value = .35 + random() * .62;
      const delay = Math.round(fps * .09 * index / intensity);
      const progress = easeOut((localFrame - delay) / Math.max(1, Math.round(fps * .52 / intensity)));
      const barWidth = Math.max(10, Math.round(gap * (.45 + random() * .1)));
      const barHeight = scale * (.075 + value * .09) * progress;
      const x = areaX + gap * (index + .5);
      const y = baseY - barHeight;
      const colour = index === count - 1 ? coral : index % 3 === 0 ? amber : teal;
      return '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + barWidth +
        '" height="' + barHeight.toFixed(1) + '" rx="' + Math.round(barWidth * .35) +
        '" fill="' + colour + '" fill-opacity=".84"/>' +
        '<circle cx="' + (x + barWidth / 2).toFixed(1) + '" cy="' + y.toFixed(1) + '" r="3.5" fill="' + paper + '"/>';
    }).join("");
    const base = '<path d="M' + (areaX + 3) + " " + baseY + " H" + (areaX + areaWidth - 3) +
      '" stroke="' + teal + '" stroke-opacity=".45" stroke-width="2"/>';
    const markerX = areaX + areaWidth * ((phase * .22) % 1);
    return '<g id="motion-graphics-bed" data-variation="' + seed + '">' + base + bars +
      '<circle cx="' + markerX.toFixed(1) + '" cy="' + (baseY + 10) + '" r="4" fill="' + amber + '"/></g>';
  }

  if (style === "ABSTRACT_TECH") {
    const count = 2 + Math.floor(random() * 3);
    const orbit = scale * (.07 + random() * .045);
    const rotation = phase * (8 + random() * 5) * (visualOnRight ? 1 : -1);
    const rings = Array.from({ length: count }, (_, index) => {
      const rx = orbit * (.58 + index * .38);
      const ry = orbit * (.28 + (count - index) * .12);
      const angle = rotation + index * (360 / count);
      const color = index % 3 === 0 ? amber : teal;
      const dash = index % 2 === 0 ? "none" : "7 12";
      return '<ellipse cx="' + centerX.toFixed(1) + '" cy="' + centerY.toFixed(1) +
        '" rx="' + rx.toFixed(1) + '" ry="' + ry.toFixed(1) +
        '" fill="none" stroke="' + color + '" stroke-width="' + (index === 0 ? 4 : 2) +
        '" stroke-dasharray="' + dash + '" transform="rotate(' + angle.toFixed(1) + " " +
        centerX.toFixed(1) + " " + centerY.toFixed(1) + ')"/>';
    }).join("");
    const dotAngle = phase * 1.8;
    const dotX = centerX + Math.cos(dotAngle) * orbit * 1.18;
    const dotY = centerY + Math.sin(dotAngle) * orbit * .5;
    return '<g id="motion-graphics-bed" data-variation="' + seed + '">' + rings +
      '<circle cx="' + dotX.toFixed(1) + '" cy="' + dotY.toFixed(1) + '" r="7" fill="' + coral + '"/>' +
      '<circle cx="' + centerX.toFixed(1) + '" cy="' + centerY.toFixed(1) + '" r="' + (orbit * .11).toFixed(1) +
      '" fill="' + paper + '" fill-opacity=".8"/></g>';
  }

  const variant = seed % 4;
  if (variant === 0) {
    const blocks = [0, 1, 2].map((index) => {
      const size = scale * (.018 + random() * .018);
      const x = areaX + random() * (areaWidth - size);
      const y = height * (.31 + index * .065);
      const reveal = easeOut((localFrame - index * Math.round(fps * .1)) / Math.max(1, Math.round(fps * .4)));
      return '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + size.toFixed(1) +
        '" height="' + size.toFixed(1) + '" rx="4" fill="' + (index === 1 ? amber : teal) +
        '" opacity="' + (.25 + .65 * reveal).toFixed(2) + '" transform="rotate(' +
        (phase * 8 + index * 19).toFixed(1) + " " + x.toFixed(1) + " " + y.toFixed(1) + ')"/>';
    }).join("");
    return '<g id="motion-graphics-bed" data-variation="' + seed + '">' + blocks + "</g>";
  }
  const lineLength = areaWidth * (.6 + random() * .35);
  const draw = easeOut((localFrame - Math.round(fps * .08)) / Math.max(1, Math.round(fps * .52)));
  const y = height * (.405 + random() * .06);
  const x = areaX + (areaWidth - lineLength) * random();
  return '<g id="motion-graphics-bed" data-variation="' + seed + '">' +
    '<path d="M' + x.toFixed(1) + " " + y.toFixed(1) + " h" + lineLength.toFixed(1) +
    '" stroke="' + teal + '" stroke-width="4" stroke-linecap="round" stroke-dasharray="' +
    lineLength.toFixed(1) + '" stroke-dashoffset="' + (lineLength * (1 - draw)).toFixed(1) + '"/>' +
    '<circle cx="' + (x + lineLength * draw).toFixed(1) + '" cy="' + y.toFixed(1) +
    '" r="7" fill="' + amber + '"/></g>';
}
