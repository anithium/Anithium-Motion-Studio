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

// This vector outline is traced from the supplied official logo artwork.
// Keep the three original mark components intact; only the fill color is themeable.
const OFFICIAL_ANITHIUM_LOGO_PATH =
  "M 540 389 L 618 524 L 630 537 L 657 545 L 809 545 L 673 316 Z " +
  "M 808 211 L 335 325 L 188 544 L 505 371 Z " +
  "M 496 12 L 480 3 L 465 0 L 360 0 L 340 5 L 322 18 L 0 545 " +
  "L 273 356 L 405 145 L 413 144 L 418 148 L 487 261 L 628 227 Z";

export function createBrandMark(width: number, height: number, color = "#75C6B5"): string {
  const x = Math.round(width * 0.07);
  const y = Math.round(height * 0.15);
  const logoWidth = Math.round(width * 0.065);
  const scale = logoWidth / 810;
  return '<g id="anithium-official-logo" transform="translate(' + x + " " + y + ') scale(' + scale.toFixed(4) + ')">' +
    '<path d="' + OFFICIAL_ANITHIUM_LOGO_PATH + '" fill="' + color + '" fill-rule="nonzero"/>' +
    "</g>";
}

export function createKineticHero(scene: RenderScene, width: number, height: number, localFrame: number, fps: number): string {
  const accent = scene.accentColor ?? "#75C6B5";
  const coral = "#F17D78";
  const paper = "#F4F6F7";
  const rawKicker = scene.kicker?.trim() ?? "TECHNOLOGY / EXPLAINED";
  const kicker = /ANITHIUM|MOTION SYSTEM|MOTION STUDIO/i.test(rawKicker) ? "TECHNOLOGY / EXPLAINED" : rawKicker;
  const words = scene.headline.trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
  const titleX = Math.round(width * 0.08);
  const hostMode = /PRESENTER_MODE:\s*ANIME_HOST/i.test(scene.visualDirection ?? "");
  const titleMaxWidth = Math.round(width * (hostMode ? 0.52 : 0.84));
  let fontSize = clamp(Math.round(width * 0.068), 30, 76);

  const buildLines = (size: number): string[][] => {
    const maxChars = Math.max(9, Math.floor(titleMaxWidth / (size * 0.56)));
    const lines: string[][] = [];
    let line: string[] = [];
    let lineChars = 0;
    for (const word of words) {
      const next = lineChars + (line.length > 0 ? 1 : 0) + word.length;
      if (line.length > 0 && next > maxChars) {
        lines.push(line);
        line = [];
        lineChars = 0;
      }
      line.push(word);
      lineChars += (line.length > 1 ? 1 : 0) + word.length;
    }
    if (line.length) lines.push(line);
    return lines;
  };

  let lines = buildLines(fontSize);
  if (lines.length > 3) {
    fontSize = clamp(Math.round(width * 0.055), 26, 62);
    lines = buildLines(fontSize);
  }

  const lineHeight = Math.round(fontSize * 1.12);
  const titleY = Math.round(height * 0.305);
  const direction = scene.visualDirection?.toUpperCase() ?? "";
  const speed = direction.includes("MOTION_INTENSITY: CALM") ? 1.35
    : direction.includes("MOTION_INTENSITY: HIGH_ENERGY") ? 0.72
    : 1;
  let wordIndex = 0;
  let titleMarkup = "";

  for (let lineIndex = 0; lineIndex < Math.min(3, lines.length); lineIndex += 1) {
    const currentLine = lines[lineIndex] ?? [];
    let cursorX = titleX;
    const baseline = titleY + lineIndex * lineHeight;
    for (const word of currentLine) {
      const delay = wordIndex * Math.max(3, Math.round(fps * 0.105 * speed));
      const reveal = easeOut((localFrame - delay) / Math.max(5, Math.round(fps * 0.24 * speed)));
      const offsetY = (1 - reveal) * fontSize * 0.34;
      const scale = 0.94 + 0.06 * reveal;
      const isWarning = /BREACH|RISK|DANGER|ALERT|EXPOSED|ATTACK|LEAK|VULNERABLE|HACK|THREAT/i.test(word);
      const isEmphasis = isWarning || wordIndex === words.length - 1;
      const fill = isWarning ? coral : isEmphasis ? accent : paper;
      const wordWidth = word.length * fontSize * 0.56;
      titleMarkup += '<g opacity="' + reveal.toFixed(3) + '" transform="translate(' + cursorX.toFixed(1) + " " +
        (baseline + offsetY).toFixed(1) + ') scale(' + scale.toFixed(3) + ')">' +
        '<text x="0" y="0" fill="' + fill + '" font-family="Arial,Helvetica,sans-serif" font-size="' +
        fontSize + '" font-weight="800" letter-spacing="-1.9">' + escapeXml(word) + "</text></g>";
      cursorX += wordWidth + fontSize * 0.24;
      wordIndex += 1;
    }
  }

  const labelY = Math.round(height * 0.235);
  const ruleY = Math.round(height * 0.485);
  const ruleProgress = easeOut((localFrame - Math.round(fps * 0.18)) / Math.max(1, Math.round(fps * 0.72)));
  const ruleWidth = Math.round(width * 0.84 * ruleProgress);
  const direction = scene.visualDirection?.toUpperCase() ?? "";
  const kickerLabel = direction.includes("MOTION_STYLE: DATA_STORY") ? "INSIGHT / VISUALISED" :
    direction.includes("MOTION_STYLE: TECH_EXPLAINER") ? "SYSTEMS / EXPLAINED" :
    direction.includes("MOTION_STYLE: ABSTRACT_TECH") ? "IDEAS / IN MOTION" : kicker.toUpperCase();

  return '<g id="visual-kinetic-typography">' +
    '<text x="' + titleX + '" y="' + labelY + '" fill="' + accent +
    '" font-family="Arial,Helvetica,sans-serif" font-size="' + Math.max(12, Math.round(width * 0.016)) +
    '" font-weight="700" letter-spacing="3.4">' + escapeXml(kickerLabel) + "</text>" +
    titleMarkup +
    '<path d="M' + titleX + " " + ruleY + " H" + (titleX + ruleWidth) +
    '" stroke="' + accent + '" stroke-width="3" stroke-linecap="round" opacity=".88"/>' +
    '<circle cx="' + (titleX + ruleWidth) + '" cy="' + ruleY + '" r="4" fill="#F17D78" opacity="' +
    ruleProgress.toFixed(3) + '"/>' +
    "</g>";
}

export function createKineticNarration(scene: RenderScene, width: number, height: number, localFrame: number, fps: number): string {
  const narration = scene.narration?.trim();
  if (!narration) return "";
  const fontSize = clamp(Math.round(width * 0.033), 25, 38);
  const hostMode = /PRESENTER_MODE:\s*ANIME_HOST/i.test(scene.visualDirection ?? "");
  const captionWidth = hostMode ? 0.49 : 0.84;
  const maxChars = clamp(Math.floor((width * captionWidth) / (fontSize * 0.55)), 16, hostMode ? 26 : 42);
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
      0.999,
    );
  } else {
    const segments = splitNarration(narration);
    const totalWords = segments.reduce((sum, item) => sum + item.split(/\s+/).length, 0);
    const wordProgress = clamp((localFrame + 1) / scene.durationFrames, 0, 0.999) * totalWords;
    let passedWords = 0;
    segmentIndex = Math.max(0, segments.length - 1);
    for (let index = 0; index < segments.length; index += 1) {
      const count = segments[index]?.split(/\s+/).length ?? 0;
      if (wordProgress < passedWords + count) {
        segmentIndex = index;
        segmentProgress = clamp((wordProgress - passedWords) / Math.max(1, count), 0, 0.999);
        break;
      }
      passedWords += count;
    }
    segmentText = segments[segmentIndex] ?? "";
  }

  const words = segmentText.split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  const visibleWords = Math.max(1, Math.min(words.length, Math.ceil(segmentProgress * words.length)));
  const lines = wrapWords(words.slice(0, visibleWords), maxChars);
  const xStart = Math.round(width * 0.08);
  const yStart = Math.round(height * 0.565);
  const lineHeight = Math.round(fontSize * 1.24);
  let wordIndex = 0;
  let textMarkup = "";

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const currentLine = lines[lineIndex] ?? [];
    let cursorX = xStart;
    const baseline = yStart + lineIndex * lineHeight;
    for (const word of currentLine) {
      const entrance = easeOut((segmentProgress * words.length - wordIndex) / 0.56);
      const isActive = wordIndex === visibleWords - 1;
      const isWarning = /BREACH|RISK|DANGER|ALERT|EXPOSED|ATTACK|LEAK|VULNERABLE|HACK|THREAT/i.test(word);
      const fill = isWarning ? "#F17D78" : isActive ? "#75C6B5" : "#F4F6F7";
      const wordWidth = word.length * fontSize * 0.55;
      textMarkup += '<g opacity="' + entrance.toFixed(3) + '" transform="translate(' + cursorX.toFixed(1) + " " +
        (baseline + 12 * (1 - entrance)).toFixed(1) + ') scale(' + (0.92 + 0.08 * entrance).toFixed(3) + ')">' +
        '<text x="0" y="0" fill="' + fill + '" font-family="Arial,Helvetica,sans-serif" font-size="' +
        fontSize + '" font-weight="' + (isActive ? "750" : "600") + '" letter-spacing="-.7">' +
        escapeXml(word) + "</text></g>";
      cursorX += wordWidth + fontSize * 0.28;
      wordIndex += 1;
    }
  }

  const barX = Math.round(width * 0.08);
  const barY = yStart - Math.round(fontSize * 0.82);
  const barWidth = Math.round(width * captionWidth * easeOut(segmentProgress));
  return '<g id="kinetic-narration" data-segment-index="' + segmentIndex + '" data-word-count="' + visibleWords + '">' +
    '<rect x="' + barX + '" y="' + (barY - 4) + '" width="' + Math.round(width * 0.84) +
    '" height="3" rx="2" fill="#2A4051"/>' +
    '<rect x="' + barX + '" y="' + (barY - 4) + '" width="' + barWidth +
    '" height="3" rx="2" fill="#75C6B5"/>' +
    '<circle cx="' + (barX + barWidth) + '" cy="' + (barY - 2.5) + '" r="3.5" fill="#F0B86D"/>' +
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
  const intensity = direction.includes("MOTION_INTENSITY: CALM") ? 0.55
    : direction.includes("MOTION_INTENSITY: HIGH_ENERGY") ? 1.35
    : 1;
  const phase = (localFrame / fps) * (style === "KINETIC_EDITORIAL" ? 1.15 : 0.72) * intensity;
  const teal = "#75C6B5";
  const amber = "#F0B86D";
  const cx = Math.round(width * 0.84);
  const cy = Math.round(height * 0.37);
  const orbit = Math.round(Math.min(width, height) * (0.075 + Math.sin(phase) * 0.008));
  const opacity = style === "KINETIC_EDITORIAL" ? 0.19 : 0.25;

  if (style === "TECH_EXPLAINER") {
    const nodes = [0, 1, 2, 3, 4].map((index) => {
      const angle = (Math.PI * 2 * index) / 5 + phase * 0.18;
      const x = cx + Math.cos(angle) * orbit;
      const y = cy + Math.sin(angle) * orbit * 0.75;
      const r = index === Math.floor((localFrame / Math.max(1, fps)) % 5) ? 5 : 3;
      return '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + r +
        '" fill="' + (index % 2 === 0 ? teal : amber) + '"/>';
    }).join("");
    return '<g id="motion-graphics-bed" fill="none" stroke="' + teal + '" stroke-width="2" opacity="' + opacity + '">' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + orbit.toFixed(1) + '" stroke-dasharray="3 12"/>' +
      '<path d="M' + (cx - orbit) + " " + cy + " L" + cx + " " + (cy - orbit * 0.75) +
      " L" + (cx + orbit) + " " + cy + " L" + cx + " " + (cy + orbit * 0.75) + ' Z"/>' +
      nodes + "</g>";
  }
  if (style === "DATA_STORY") {
    const values = [0.48, 0.76, 0.58, 0.94, 0.68];
    const x = Math.round(width * 0.73);
    const baseY = Math.round(height * 0.49);
    const barWidth = Math.max(5, Math.round(width * 0.018));
    const gap = barWidth * 1.15;
    const bars = values.map((value, index) => {
      const pulse = 0.88 + 0.12 * Math.sin(phase * 1.6 + index * 0.8);
      const h = Math.round(height * 0.12 * value * pulse);
      const y = baseY - h;
      return '<rect x="' + (x + index * gap).toFixed(1) + '" y="' + y + '" width="' + barWidth +
        '" height="' + h + '" rx="' + Math.round(barWidth * 0.5) + '" fill="' +
        (index === 3 ? amber : teal) + '" opacity="' + (index === 3 ? ".72" : ".42") + '"/>';
    }).join("");
    return '<g id="motion-graphics-bed">' + bars + '<path d="M' + (x - 8) + " " + baseY + " H" +
      (x + gap * 5) + '" stroke="' + teal + '" stroke-opacity=".34" stroke-width="2"/></g>';
  }
  if (style === "ABSTRACT_TECH") {
    const rotation = (phase * 12).toFixed(2);
    return '<g id="motion-graphics-bed" transform="rotate(' + rotation + " " + cx + " " + cy +
      ')" fill="none" stroke="' + teal + '" stroke-width="2" opacity="' + opacity + '">' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + orbit + '"/>' +
      '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + (orbit * 1.45) + '" ry="' + (orbit * 0.55) + '"/>' +
      '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + (orbit * 0.55) + '" ry="' + (orbit * 1.45) + '"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + (orbit * 0.22) + '" fill="' + amber + '" stroke="none"/>' +
      "</g>";
  }
  const reveal = easeOut((localFrame - Math.round(fps * 0.15)) / Math.max(1, Math.round(fps * 0.9)));
  const x = Math.round(width * 0.76);
  const y = Math.round(height * 0.205);
  const lines = [0, 1, 2].map((index) => {
    const length = Math.round(width * (0.075 + 0.035 * Math.sin(phase + index * 1.2)));
    const offset = Math.round(height * 0.025 * index);
    return '<path d="M' + x + " " + (y + offset) + " H" + (x + length) +
      '" stroke="' + (index === 1 ? amber : teal) + '" stroke-width="' + (index === 1 ? 3 : 2) +
      '" stroke-linecap="round" stroke-dasharray="' + length + '" stroke-dashoffset="' +
      Math.round(length * (1 - reveal)) + '"/>';
  }).join("");
  return '<g id="motion-graphics-bed" fill="none" opacity="' + opacity + '">' +
    '<path d="M' + Math.round(width * 0.72) + " " + Math.round(height * 0.16) +
    " L" + Math.round(width * 0.94) + " " + Math.round(height * 0.16) +
    '" stroke="' + teal + '" stroke-opacity=".55"/>' + lines + "</g>";
}
