import { getVisualTemplate, type RenderScene, type VisualTemplateId } from "@anithium/shared";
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

export function createKineticHero(scene: RenderScene, width: number, height: number, localFrame: number, fps: number, templateId: VisualTemplateId = "NOIR_EDITORIAL"): string {
  const theme = getVisualTemplate(templateId);
  const accent = scene.accentColor ?? theme.accent;
  const coral = theme.accentWarm;
  const paper = theme.text;
  const direction = scene.visualDirection?.toUpperCase() ?? "";
  const titleMotion = /TITLE_MOTION:\s*(WORD_STAGGER|TYPE_ON|POP_BURST|ROTATE_IN|FLIP_UP|SLIDE_UP)/i.exec(direction)?.[1]?.toUpperCase() ?? "WORD_STAGGER";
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
      const rotationStart = (random() - .5) * (titleMotion === "ROTATE_IN" ? 64 : titleMotion === "POP_BURST" ? 24 : 12);
      const offsetMultiplier = titleMotion === "SLIDE_UP" ? .95 : .48;
      const offsetY = (1 - reveal) * fontSize * offsetMultiplier;
      const pop = titleMotion === "POP_BURST"
        ? .62 + .38 * reveal + .24 * Math.sin(progress * Math.PI)
        : .82 + .18 * reveal + .07 * Math.sin(progress * Math.PI);
      const flipScaleY = titleMotion === "FLIP_UP" ? Math.max(.06, reveal) : 1;
      const visibleWord = titleMotion === "TYPE_ON"
        ? Array.from(word).slice(0, Math.max(1, Math.ceil(word.length * reveal))).join("")
        : word;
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
        (baseline + offsetY).toFixed(1) + ') rotate(' + rotate.toFixed(2) + ') scale(' + pop.toFixed(3) + " " +
        (pop * flipScaleY).toFixed(3) + ')">' +
        '<text x="0" y="0" fill="' + fill + '" font-family="' + theme.fontFamily + '" font-size="' +
        fontSize + '" font-weight="800" letter-spacing="-1.1"' + textLength + '>' + escapeXml(visibleWord) + "</text></g>";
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

  return '<g id="visual-kinetic-typography" data-motion-style="' + style + '" data-title-motion="' + titleMotion + '" data-layout-side="' + (visualOnRight ? "left" : "right") + '">' +
    '<text x="' + titleX + '" y="' + labelY + '" fill="' + accent +
    '" font-family="' + theme.fontFamily + '" font-size="' + Math.max(13, Math.round(width * .015)) +
    '" font-weight="700" letter-spacing="2.6">' + escapeXml(kickerLabel) + "</text>" +
    titleMarkup +
    '<path d="M' + ruleStart + " " + ruleY + " H" + ruleEnd +
    '" stroke="' + accent + '" stroke-width="3" stroke-linecap="round" opacity=".88" stroke-dasharray="' +
    availableWidth + '" stroke-dashoffset="' + Math.round(availableWidth * (1 - ruleProgress)) + '"/>' +
    '<circle cx="' + ruleEnd + '" cy="' + ruleY + '" r="4" fill="' + coral + '" opacity="' + ruleProgress.toFixed(3) + '"/>' +
    "</g>";
}

export function createKineticNarration(
  scene: RenderScene,
  width: number,
  height: number,
  localFrame: number,
  fps: number,
  templateId: VisualTemplateId = "NOIR_EDITORIAL",
): string {
  const narration = scene.narration?.trim();
  if (!narration) return "";
  const theme = getVisualTemplate(templateId);
  const direction = scene.visualDirection?.toUpperCase() ?? "";
  const hostMode = /PRESENTER_MODE:\s*ANIME_HOST/i.test(direction);
  const fontSize = clamp(Math.round(width * (hostMode ? .047 : .05)), 42, 58);
  const captionWidth = width * .86;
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
  const visibleWords = Math.max(1, Math.min(words.length, Math.ceil(segmentProgress * words.length)));
  const visible = words.slice(0, visibleWords);
  let effectiveFontSize = fontSize;
  let lines = wrapWordsByWidth(visible, captionWidth, effectiveFontSize, -.45);
  while (lines.length > maxLines && effectiveFontSize > 30) {
    effectiveFontSize -= 1;
    lines = wrapWordsByWidth(visible, captionWidth, effectiveFontSize, -.45);
  }

  const xStart = Math.round(width * .075);
  const lineHeight = Math.round(effectiveFontSize * 1.18);
  const panelX = Math.round(width * .045);
  const panelY = Math.round(height * .665);
  const panelWidth = Math.round(width * .91);
  const panelHeight = Math.max(Math.round(height * .115), lineHeight * lines.length + Math.round(effectiveFontSize * 1.55));
  const enter = easeOut(localFrame / Math.max(1, Math.round(fps * .24)));
  const textY = panelY + Math.round(effectiveFontSize * 1.4) + Math.round((1 - enter) * effectiveFontSize * .5);
  let wordIndex = 0;
  let textMarkup = "";

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const currentLine = lines[lineIndex] ?? [];
    let cursorX = xStart;
    const baseline = textY + lineIndex * lineHeight;
    for (const word of currentLine) {
      const progress = clamp((segmentProgress * words.length - wordIndex) / .58, 0, 1);
      const reveal = easeOut(progress);
      const isActive = wordIndex === visibleWords - 1;
      const isWarning = /BREACH|RISK|DANGER|ALERT|EXPOSED|ATTACK|LEAK|VULNERABLE|HACK|THREAT/i.test(word);
      const fill = isWarning ? theme.accentWarm : isActive ? theme.accent : theme.text;
      const wordWidth = measureSvgText(word, effectiveFontSize, -.45);
      textMarkup += '<g opacity="' + reveal.toFixed(3) + '" transform="translate(' + cursorX.toFixed(1) + " " +
        (baseline + 12 * (1 - reveal)).toFixed(1) + ') scale(' + (.93 + .07 * reveal).toFixed(3) + ')">' +
        '<text x="0" y="0" fill="' + fill + '" font-family="' + theme.fontFamily + '" font-size="' +
        effectiveFontSize + '" font-weight="' + (isActive ? "850" : "720") + '" letter-spacing="-.45">' +
        escapeXml(word) + "</text></g>";
      cursorX += wordWidth + effectiveFontSize * .25;
      wordIndex += 1;
    }
  }

  const label = templateId === "TERMINAL_GREEN" ? "LIVE TRANSCRIPT /"
    : templateId === "CINEMA_STILL" ? "DIALOGUE"
    : templateId === "DATA_LAB" ? "KEY TAKEAWAY"
    : templateId === "MAGAZINE_COLLAGE" ? "THE STORY"
    : templateId === "NOIR_EDITORIAL" ? "THE POINT"
    : "NARRATION / " + String(segmentIndex + 1).padStart(2, "0");
  const card = templateId === "TERMINAL_GREEN"
    ? '<rect x="' + panelX + '" y="' + panelY + '" width="' + panelWidth + '" height="' + panelHeight + '" rx="10" fill="' + theme.surface + '" fill-opacity=".98" stroke="' + theme.accent + '" stroke-width="2"/>'
    : templateId === "CINEMA_STILL"
      ? '<rect x="' + panelX + '" y="' + panelY + '" width="' + panelWidth + '" height="' + panelHeight + '" rx="2" fill="#080808" fill-opacity=".88"/><rect x="' + panelX + '" y="' + panelY + '" width="7" height="' + panelHeight + '" fill="' + theme.accent + '"/>'
      : templateId === "MINIMAL_MONO" || templateId === "PAPER_CUT" || templateId === "MAGAZINE_COLLAGE"
        ? '<rect x="' + panelX + '" y="' + panelY + '" width="' + panelWidth + '" height="' + panelHeight + '" rx="' + (templateId === "PAPER_CUT" ? 3 : 12) + '" fill="' + theme.surface + '" fill-opacity=".97" stroke="' + theme.surfaceAlt + '" stroke-width="2"/>'
        : '<rect x="' + panelX + '" y="' + panelY + '" width="' + panelWidth + '" height="' + panelHeight + '" rx="20" fill="' + theme.surface + '" fill-opacity=".94" stroke="' + theme.accent + '" stroke-opacity=".72" stroke-width="2"/>';
  const labelY = panelY + Math.round(effectiveFontSize * .65);
  const underline = templateId === "NOIR_EDITORIAL" || templateId === "DATA_LAB" || templateId === "MAGAZINE_COLLAGE"
    ? '<path d="M' + xStart + " " + (textY + lineHeight * lines.length - effectiveFontSize * .28) + " H" + Math.round(width * .92) + '" stroke="' + theme.accent + '" stroke-width="4" stroke-linecap="round" opacity=".9"/>'
    : "";
  const prompt = templateId === "TERMINAL_GREEN" ? "&gt; "
    : templateId === "NEON_CYBER" ? "// "
    : templateId === "DATA_LAB" ? "01 / "
    : "";
  return '<g id="kinetic-narration" data-segment-index="' + segmentIndex + '" data-word-count="' + visibleWords + '" opacity="' + enter.toFixed(3) + '">' +
    card +
    '<text x="' + xStart + '" y="' + labelY + '" fill="' + theme.accent + '" font-family="' + theme.fontFamily + '" font-size="' + Math.max(15, Math.round(effectiveFontSize * .34)) + '" font-weight="800" letter-spacing="2.4">' + prompt + label + '</text>' +
    textMarkup + underline +
    "</g>";
}

export function createPresenterCharacter(
  width: number,
  height: number,
  localFrame: number,
  fps: number,
  scene: RenderScene,
): string {
  const time = localFrame / fps;
  const enter = easeOut(localFrame / Math.max(1, Math.round(fps * 0.72)));
  const slideX = Math.round((1 - enter) * 205);
  const captions = scene.captionSegments ?? [];
  const activeCaption = captions.find((segment) =>
    time >= segment.startSeconds && time < segment.endSeconds,
  );
  let speechText = "";
  let speechProgress = 0;
  let speaking = false;

  if (captions.length > 0) {
    if (activeCaption) {
      speechText = activeCaption.text;
      speechProgress = clamp(
        (time - activeCaption.startSeconds) / (activeCaption.endSeconds - activeCaption.startSeconds),
        0,
        .999,
      );
      speaking = true;
    }
  } else {
    const narration = scene.narration?.trim() ?? "";
    const words = narration.split(/\s+/).filter(Boolean);
    const estimatedSpeechDuration = Math.min(scene.durationFrames / fps, words.length / 2.55);
    if (narration && estimatedSpeechDuration > 0 && time < estimatedSpeechDuration) {
      speechText = narration;
      speechProgress = clamp(time / estimatedSpeechDuration, 0, .999);
      speaking = true;
    }
  }

  const speechCharacters = Array.from(speechText.toLowerCase()).filter((character) => /[a-z]/.test(character));
  const characterIndex = Math.min(
    Math.max(0, speechCharacters.length - 1),
    Math.floor(speechProgress * Math.max(1, speechCharacters.length)),
  );
  const currentCharacter = speechCharacters[characterIndex] ?? "";
  const viseme = !speaking ? "REST"
    : /[a]/.test(currentCharacter) ? "OPEN"
    : /[eiy]/.test(currentCharacter) ? "WIDE"
    : /[ouw]/.test(currentCharacter) ? "ROUND"
    : /[bmp]/.test(currentCharacter) ? "CLOSED"
    : "NARROW";
  const mouthOpen = speaking && viseme !== "REST" && viseme !== "CLOSED";
  const mouthMarkup = viseme === "OPEN"
    ? '<ellipse cx="143" cy="187" rx="9" ry="11" fill="#773E48"/><path d="M135 187 Q143 198 151 187" fill="none" stroke="#F08A86" stroke-width="2"/>'
    : viseme === "ROUND"
      ? '<ellipse cx="143" cy="187" rx="6" ry="9" fill="#773E48"/><ellipse cx="143" cy="189" rx="3" ry="3" fill="#F08A86"/>'
      : viseme === "WIDE"
        ? '<ellipse cx="143" cy="186" rx="12" ry="5" fill="#773E48"/><path d="M132 187 Q143 193 154 187" fill="none" stroke="#F08A86" stroke-width="2"/>'
        : viseme === "NARROW"
          ? '<ellipse cx="143" cy="187" rx="7" ry="4" fill="#773E48"/>'
          : '<path d="M134 185 Q143 191 152 185" fill="none" stroke="#8D4C50" stroke-width="3" stroke-linecap="round"/>';

  const emphasis = /\b(important|critical|secure|security|threat|danger|protect|remember|never|always)\b/i.test(speechText) || /[!?]/.test(speechText);
  const gestureBeat = speaking ? Math.sin(speechProgress * Math.PI) : 0;
  const bob = Math.sin(time * 4.2) * 2.2 + gestureBeat * (emphasis ? 3.8 : 1.6);
  const armAngle = Math.sin(time * 2.8) * 4 - 9 - gestureBeat * (emphasis ? 26 : 14);
  const leftArmAngle = Math.sin(time * 2.2) * 2 + gestureBeat * (emphasis ? 16 : 8);
  const cycle = localFrame % Math.max(1, Math.round(fps * 3.4));
  const blinking = cycle < 3;
  const eyesMarkup = blinking
    ? '<path d="M104 139 Q115 133 126 139 M158 139 Q169 133 180 139" fill="none" stroke="#142A3A" stroke-width="4" stroke-linecap="round"/>'
    : '<ellipse cx="115" cy="140" rx="10" ry="13" fill="#F7FBFE"/><ellipse cx="169" cy="140" rx="10" ry="13" fill="#F7FBFE"/><ellipse cx="117" cy="142" rx="5" ry="8" fill="#1B9EBA"/><ellipse cx="171" cy="142" rx="5" ry="8" fill="#1B9EBA"/><circle cx="119" cy="138" r="2.5" fill="#FFFFFF"/><circle cx="173" cy="138" r="2.5" fill="#FFFFFF"/>';

  const x = Math.round(width * 0.625) + slideX;
  const y = Math.round(height * 0.35 + bob);

  return '<g id="anime-presenter" data-speaking="' + (speaking ? "true" : "false") +
    '" data-layout-side="left" data-viseme="' + viseme.toLowerCase() + '" data-gesture="' + (emphasis && speaking ? "emphasis" : speaking ? "talking" : "rest") +
    '" opacity="' + enter.toFixed(3) + '" transform="translate(' + x + " " + y + ') scale(' + (0.78 + 0.04 * enter).toFixed(3) + ')">' +
    '<ellipse cx="144" cy="520" rx="85" ry="12" fill="#02080D" opacity=".45"/>' +
    '<path d="M80 250 Q94 222 119 218 L167 218 Q196 225 211 256 L233 429 Q221 471 188 480 L91 480 Q59 465 58 429 Z" fill="#102E43" stroke="#75C6B5" stroke-width="4"/>' +
    '<path d="M120 224 L144 270 L169 224 L157 322 L132 322 Z" fill="#F4F6F7"/>' +
    '<path d="M132 274 L144 305 L156 274" fill="none" stroke="#F17D78" stroke-width="5" stroke-linecap="round"/>' +
    '<g transform="rotate(' + leftArmAngle.toFixed(2) + ' 78 280)">' +
    '<path d="M99 243 L76 279 L61 390 Q62 416 84 416 L108 324" fill="#153D55" stroke="#3B9BB1" stroke-width="4" stroke-linejoin="round"/>' +
    '<circle cx="78" cy="410" r="18" fill="#E7AA8D"/>' +
    '</g>' +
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


export function createMotionGraphicsBed(
  scene: RenderScene,
  width: number,
  height: number,
  localFrame: number,
  fps: number,
  templateId: VisualTemplateId = "NOIR_EDITORIAL",
): string {
  const theme = getVisualTemplate(templateId);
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
  const teal = scene.accentColor ?? theme.accent;
  const amber = theme.accentWarm;
  const coral = theme.accentAlt;
  const paper = theme.text;
  const entrance = easeOut((localFrame - Math.round(fps * .16)) / Math.max(1, Math.round(fps * .58)));
  const presetId = (/ASSET_PRESET:\s*([a-z-]+)/i.exec(direction)?.[1] ?? "").toLowerCase();
  const presetOpacity = (.2 + .8 * entrance).toFixed(2);
  const presetStroke = ' stroke-linecap="round" stroke-linejoin="round"';

  if (presetId) {
    if (presetId === "network-pulse" || presetId === "node-constellation") {
      const count = presetId === "network-pulse" ? 5 : 7;
      const points = Array.from({ length: count }, (_, index) => {
        const angle = (Math.PI * 2 * index) / count + random() * .16;
        const radiusX = areaWidth * (.26 + random() * .1);
        const radiusY = scale * (.052 + random() * .028);
        return { x: centerX + Math.cos(angle) * radiusX, y: centerY + Math.sin(angle) * radiusY };
      });
      const links = points.map((point, index) => {
        const next = points[(index + (presetId === "network-pulse" ? 1 : 2)) % points.length]!;
        const signal = (phase * .6 + index / points.length) % 1;
        const x = point.x + (next.x - point.x) * signal;
        const y = point.y + (next.y - point.y) * signal;
        return '<path d="M' + point.x.toFixed(1) + " " + point.y.toFixed(1) + " L" + next.x.toFixed(1) + " " + next.y.toFixed(1) +
          '" fill="none" stroke="' + teal + '" stroke-width="2" stroke-opacity=".46" stroke-dasharray="4 8"/>' +
          '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="4.5" fill="' + (index % 2 ? amber : paper) + '"/>';
      }).join("");
      const nodes = points.map((point, index) => {
        const active = Math.floor(phase * 1.3) % count === index;
        const pulse = active ? 1 + .5 * Math.sin(phase * 5) : 1;
        return '<circle cx="' + point.x.toFixed(1) + '" cy="' + point.y.toFixed(1) + '" r="' + (6 * pulse).toFixed(1) +
          '" fill="' + (index === 0 ? amber : teal) + '" fill-opacity=".92"/>' +
          '<circle cx="' + point.x.toFixed(1) + '" cy="' + point.y.toFixed(1) + '" r="' + (12 * pulse).toFixed(1) +
          '" fill="none" stroke="' + teal + '" stroke-opacity=".4"/>';
      }).join("");
      return '<g id="motion-graphics-bed" data-asset-preset="' + presetId + '" opacity="' + presetOpacity + '">' + links + nodes + "</g>";
    }

    if (presetId === "data-bars") {
      const values = Array.from({ length: 5 }, () => .35 + random() * .58);
      const gap = areaWidth / 6;
      const baseY = centerY + scale * .085;
      const bars = values.map((value, index) => {
        const progress = easeOut((localFrame - Math.round(fps * .09 * index / intensity)) / Math.max(1, Math.round(fps * .48 / intensity)));
        const barWidth = Math.max(9, gap * .44);
        const barHeight = scale * .17 * value * progress;
        const x = areaX + gap * (index + .5);
        const y = baseY - barHeight;
        const colour = index === 4 ? coral : index === 1 ? amber : teal;
        return '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + barWidth.toFixed(1) +
          '" height="' + barHeight.toFixed(1) + '" rx="' + (barWidth * .35).toFixed(1) + '" fill="' + colour + '" opacity=".88"/>' +
          '<circle cx="' + (x + barWidth / 2).toFixed(1) + '" cy="' + y.toFixed(1) + '" r="4" fill="' + paper + '"/>';
      }).join("");
      const markerX = areaX + areaWidth * ((phase * .28) % 1);
      return '<g id="motion-graphics-bed" data-asset-preset="' + presetId + '">' +
        '<path d="M' + areaX + " " + baseY + " H" + (areaX + areaWidth) + '" stroke="' + teal + '" stroke-opacity=".55"/>' +
        bars + '<path d="M' + markerX.toFixed(1) + " " + (centerY - scale * .12) + " V" + (baseY + 7) +
        '" stroke="' + amber + '" stroke-width="2" stroke-dasharray="3 5" opacity=".85"/></g>';
    }

    if (presetId === "signal-wave") {
      const wavePoints = Array.from({ length: 27 }, (_, index) => {
        const t = index / 26;
        const amplitude = scale * (.026 + .012 * Math.sin(t * Math.PI));
        const y = centerY + Math.sin(t * Math.PI * 5 + phase * 3.2) * amplitude;
        return { x: areaX + t * areaWidth, y };
      });
      const path = wavePoints.map((point, index) => (index === 0 ? "M" : "L") + point.x.toFixed(1) + " " + point.y.toFixed(1)).join(" ");
      const position = (phase * .38) % 1;
      const packet = wavePoints[Math.min(wavePoints.length - 1, Math.floor(position * (wavePoints.length - 1)))]!;
      return '<g id="motion-graphics-bed" data-asset-preset="' + presetId + '">' +
        '<path d="' + path + '" fill="none" stroke="' + teal + '" stroke-width="4" opacity=".92"/>' +
        '<path d="' + path + '" fill="none" stroke="' + paper + '" stroke-width="1.5" stroke-dasharray="3 18" opacity=".75"/>' +
        '<circle cx="' + packet.x.toFixed(1) + '" cy="' + packet.y.toFixed(1) + '" r="8" fill="' + amber + '"/>' +
        '<circle cx="' + packet.x.toFixed(1) + '" cy="' + packet.y.toFixed(1) + '" r="18" fill="none" stroke="' + amber + '" stroke-opacity=".55"/></g>';
    }

    if (presetId === "orbit-rings") {
      const orbit = scale * (.085 + random() * .022);
      const rotate = phase * 19;
      const rings = [0, 1, 2].map((index) => {
        const rx = orbit * (1 + index * .32);
        const ry = orbit * (.42 + index * .14);
        return '<ellipse cx="' + centerX.toFixed(1) + '" cy="' + centerY.toFixed(1) + '" rx="' + rx.toFixed(1) +
          '" ry="' + ry.toFixed(1) + '" fill="none" stroke="' + (index === 1 ? amber : teal) +
          '" stroke-width="' + (index === 0 ? 4 : 2) + '" stroke-dasharray="' + (index === 2 ? "7 10" : "none") +
          '" transform="rotate(' + (rotate + index * 23).toFixed(1) + " " + centerX.toFixed(1) + " " + centerY.toFixed(1) + ')"/>';
      }).join("");
      const angle = phase * 1.7;
      const satelliteX = centerX + Math.cos(angle) * orbit * 1.28;
      const satelliteY = centerY + Math.sin(angle) * orbit * .62;
      return '<g id="motion-graphics-bed" data-asset-preset="' + presetId + '">' + rings +
        '<circle cx="' + centerX.toFixed(1) + '" cy="' + centerY.toFixed(1) + '" r="10" fill="' + paper + '"/>' +
        '<circle cx="' + satelliteX.toFixed(1) + '" cy="' + satelliteY.toFixed(1) + '" r="8" fill="' + coral + '"/></g>';
    }

    if (presetId === "radar-sweep") {
      const radius = scale * .115;
      const angle = ((phase * 67) % 360) * Math.PI / 180;
      const sweepX = centerX + Math.cos(angle) * radius;
      const sweepY = centerY + Math.sin(angle) * radius;
      const targets = [0, 1, 2].map((index) => {
        const a = index * 2.1 + .5;
        const x = centerX + Math.cos(a) * radius * (.38 + index * .16);
        const y = centerY + Math.sin(a) * radius * (.38 + index * .16);
        const ping = .45 + .45 * Math.sin(phase * 4 + index);
        return '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (5 + ping * 3).toFixed(1) +
          '" fill="' + (index === 1 ? coral : amber) + '"/>';
      }).join("");
      return '<g id="motion-graphics-bed" data-asset-preset="' + presetId + '" fill="none">' +
        [1, 2, 3].map((index) => '<circle cx="' + centerX + '" cy="' + centerY + '" r="' + (radius * index / 3).toFixed(1) +
          '" stroke="' + teal + '" stroke-opacity=".55"/>').join("") +
        '<path d="M' + centerX + " " + centerY + " L" + sweepX.toFixed(1) + " " + sweepY.toFixed(1) +
        '" stroke="' + amber + '" stroke-width="3"/>' + targets + '</g>';
    }

    if (presetId === "shield-scan") {
      const x = centerX - areaWidth * .31;
      const y = centerY - scale * .12;
      const w = areaWidth * .62;
      const h = scale * .24;
      const scanY = y + h * ((phase * .55) % 1);
      return '<g id="motion-graphics-bed" data-asset-preset="' + presetId + '" fill="none">' +
        '<path d="M' + centerX + " " + y + " L" + (x + w) + " " + (y + h * .14) + " V" + (y + h * .55) +
        " Q" + (x + w * .96) + " " + (y + h * .88) + " " + centerX + " " + (y + h) +
        " Q" + x + " " + (y + h * .88) + " " + x + " " + (y + h * .55) + " V" + (y + h * .14) + " Z" +
        '" stroke="' + teal + '" stroke-width="4"/>' +
        '<path d="M' + (x + 12) + " " + scanY.toFixed(1) + " H" + (x + w - 12) +
        '" stroke="' + coral + '" stroke-width="3" stroke-dasharray="8 6"/>' +
        '<path d="M' + (centerX - 22) + " " + (centerY + 7) + " l16 16 32 -38" + '" stroke="' + amber + '" stroke-width="5"/></g>';
    }

    if (presetId === "terminal-window") {
      const x = areaX + areaWidth * .06;
      const y = centerY - scale * .105;
      const w = areaWidth * .88;
      const h = scale * .21;
      const rows = [0, 1, 2, 3].map((index) => {
        const rowY = y + h * (.34 + index * .15);
        const barWidth = w * (.35 + random() * .52);
        const progress = easeOut((localFrame - index * Math.round(fps * .08)) / Math.max(1, Math.round(fps * .35)));
        return '<path d="M' + (x + 18) + " " + rowY.toFixed(1) + " h" + (barWidth * progress).toFixed(1) +
          '" stroke="' + (index === 1 ? amber : teal) + '" stroke-width="5" stroke-linecap="round"/>';
      }).join("");
      return '<g id="motion-graphics-bed" data-asset-preset="' + presetId + '">' +
        '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + h.toFixed(1) +
        '" rx="12" fill="#182838" stroke="#547080" stroke-width="2"/>' +
        '<path d="M' + x.toFixed(1) + " " + (y + 27).toFixed(1) + " H" + (x + w).toFixed(1) + '" stroke="#547080"/>' +
        '<circle cx="' + (x + 18) + '" cy="' + (y + 14) + '" r="4" fill="' + coral + '"/>' +
        '<circle cx="' + (x + 32) + '" cy="' + (y + 14) + '" r="4" fill="' + amber + '"/>' +
        '<circle cx="' + (x + 46) + '" cy="' + (y + 14) + '" r="4" fill="' + teal + '"/>' + rows + "</g>";
    }

    if (presetId === "flow-arrows") {
      const paths = [0, 1, 2].map((index) => {
        const y = centerY - scale * .075 + index * scale * .075;
        const offset = ((phase * .24 + index * .23) % 1) * areaWidth;
        const colour = index === 1 ? amber : teal;
        const startX = areaX + 8;
        const endX = areaX + areaWidth - 8;
        return '<path d="M' + startX + " " + y + " H" + endX +
          '" stroke="' + colour + '" stroke-width="3" fill="none" opacity=".68"/>' +
          '<path d="M' + (endX - 12) + " " + (y - 8) + " L" + endX + " " + y + " L" + (endX - 12) + " " + (y + 8) +
          '" stroke="' + colour + '" stroke-width="3" fill="none"/>' +
          '<circle cx="' + (startX + offset).toFixed(1) + '" cy="' + y + '" r="6" fill="' + paper + '"/>';
      }).join("");
      return '<g id="motion-graphics-bed" data-asset-preset="' + presetId + '">' + paths + "</g>";
    }

    if (presetId === "metric-ring") {
      const radius = scale * .09;
      const progress = .25 + .65 * ((Math.sin(phase * .9) + 1) / 2);
      const circumference = 2 * Math.PI * radius;
      return '<g id="motion-graphics-bed" data-asset-preset="' + presetId + '" fill="none">' +
        '<circle cx="' + centerX + '" cy="' + centerY + '" r="' + radius.toFixed(1) + '" stroke="#304454" stroke-width="16"/>' +
        '<circle cx="' + centerX + '" cy="' + centerY + '" r="' + radius.toFixed(1) + '" stroke="' + teal + '" stroke-width="16" ' +
        'stroke-dasharray="' + (circumference * progress).toFixed(1) + " " + circumference.toFixed(1) +
        '" transform="rotate(-90 ' + centerX + " " + centerY + ')"/>' +
        '<circle cx="' + centerX + '" cy="' + centerY + '" r="' + (radius * .34).toFixed(1) + '" fill="' + amber + '" stroke="none"/></g>';
    }

    if (presetId === "grid-reveal") {
      const cells = Array.from({ length: 16 }, (_, index) => {
        const column = index % 4;
        const row = Math.floor(index / 4);
        const delay = ((index * 7 + seed % 19) % 16) * Math.round(fps * .035);
        const reveal = easeOut((localFrame - delay) / Math.max(1, Math.round(fps * .3)));
        const size = areaWidth * .15;
        const x = areaX + areaWidth * .08 + column * size * 1.35;
        const y = centerY - size * 1.9 + row * size * 1.3;
        return '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + size.toFixed(1) +
          '" height="' + size.toFixed(1) + '" rx="4" fill="' + (index % 5 === 0 ? amber : teal) +
          '" fill-opacity="' + (.06 + .42 * reveal).toFixed(2) + '" stroke="' + teal + '" stroke-opacity=".26"/>';
      }).join("");
      return '<g id="motion-graphics-bed" data-asset-preset="' + presetId + '">' + cells + "</g>";
    }

    if (presetId === "geometric-stack") {
      const lift = Math.sin(phase * 1.4) * scale * .008;
      const x = centerX;
      const y = centerY + lift;
      const size = scale * .075;
      const layers = [0, 1, 2].map((index) => {
        const offset = index * size * .52;
        const vertices: Array<[number, number]> = [
          [x, y - size * .48 - offset],
          [x + size * .62, y - size * .12 - offset],
          [x, y + size * .24 - offset],
          [x - size * .62, y - size * .12 - offset],
        ];
        const points = vertices.map((point) => point[0].toFixed(1) + "," + point[1].toFixed(1)).join(" ");
        return '<polygon points="' + points + '" fill="' + (index === 1 ? amber : teal) +
          '" fill-opacity="' + (.3 + index * .2) + '" stroke="' + paper + '" stroke-opacity=".7" stroke-width="2"/>';
      }).join("");
      return '<g id="motion-graphics-bed" data-asset-preset="' + presetId + '">' + layers + "</g>";
    }
  }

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

export function createSceneTransition(
  scene: RenderScene,
  width: number,
  height: number,
  localFrame: number,
  fps: number,
  templateId: VisualTemplateId = "NOIR_EDITORIAL",
): string {
  const theme = getVisualTemplate(templateId);
  const direction = scene.visualDirection ?? "";
  const defaultTransitions: Record<VisualTemplateId, string> = {
    NOIR_EDITORIAL: "LIGHT_SWEEP",
    NEON_CYBER: "GLITCH",
    PAPER_CUT: "WIPE",
    DATA_LAB: "WIPE",
    TERMINAL_GREEN: "GLITCH",
    CINEMA_STILL: "LIGHT_SWEEP",
    POP_BRUTALIST: "ZOOM",
    ORBITAL_3D: "LIGHT_SWEEP",
    MAGAZINE_COLLAGE: "WIPE",
    MINIMAL_MONO: "WIPE",
  };
  const transition = /SCENE_TRANSITION:\s*([A-Z_]+)/i.exec(direction)?.[1]?.toUpperCase() ?? defaultTransitions[templateId];
  if (transition === "CUT") return "";

  const durationFrames = Math.max(1, Math.round(fps * .45));
  if (localFrame >= durationFrames) return "";
  const progress = easeOut(localFrame / durationFrames);
  const remaining = 1 - progress;
  const accent = scene.accentColor ?? theme.accent;
  const seed = hashSceneSeed(scene.id + "|transition|" + transition);

  if (transition === "WIPE") {
    const x = width * progress;
    const coverWidth = width * remaining;
    return '<g id="scene-transition" data-transition="WIPE"><rect x="' + x.toFixed(1) +
      '" y="0" width="' + coverWidth.toFixed(1) + '" height="' + height +
      '" fill="' + theme.background + '"/><path d="M' + x.toFixed(1) + " 0 V" + height +
      '" stroke="' + accent + '" stroke-width="' + Math.max(3, width * .008).toFixed(1) +
      '" stroke-opacity="' + remaining.toFixed(2) + '"/></g>';
  }

  if (transition === "ZOOM") {
    const radius = Math.min(width, height) * (.08 + progress * .82);
    return '<g id="scene-transition" data-transition="ZOOM">' +
      '<rect width="' + width + '" height="' + height + '" fill="' + theme.background + '" opacity="' + (remaining * .76).toFixed(3) + '"/>' +
      '<circle cx="' + (width / 2) + '" cy="' + (height / 2) + '" r="' + radius.toFixed(1) +
      '" fill="none" stroke="' + accent + '" stroke-width="' + Math.max(3, width * .006).toFixed(1) +
      '" stroke-opacity="' + (remaining * .8).toFixed(3) + '"/></g>';
  }

  if (transition === "GLITCH") {
    const bands = Array.from({ length: 8 }, (_, index) => {
      const random = createSeededRandom(seed ^ (index * 0x9e3779b9));
      const bandHeight = height * (.012 + random() * .026);
      const y = (height / 8) * index + (random() - .5) * bandHeight;
      const shift = (random() - .5) * width * .16 * remaining;
      const bandWidth = width * (.48 + random() * .52);
      const colour = index % 3 === 0 ? theme.accentAlt : index % 3 === 1 ? accent : theme.text;
      return '<rect x="' + shift.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + bandWidth.toFixed(1) +
        '" height="' + bandHeight.toFixed(1) + '" fill="' + colour + '" opacity="' + (remaining * .32).toFixed(3) + '"/>';
    }).join("");
    return '<g id="scene-transition" data-transition="GLITCH">' + bands + "</g>";
  }

  if (transition === "LIGHT_SWEEP") {
    const x = -width * .5 + width * 2 * progress;
    const skew = width * .24;
    const opacity = Math.sin(progress * Math.PI) * .3;
    return '<g id="scene-transition" data-transition="LIGHT_SWEEP"><path d="M' + x.toFixed(1) + " 0 L" +
      (x + skew).toFixed(1) + " 0 L" + (x - skew).toFixed(1) + " " + height + " L" +
      (x - skew * 2).toFixed(1) + " " + height + ' Z" fill="' + accent + '" opacity="' + opacity.toFixed(3) + '"/>' +
      '<path d="M' + (x + skew * .12).toFixed(1) + " 0 L" + (x - skew * .88).toFixed(1) + " " + height +
      '" stroke="' + theme.text + '" stroke-width="' + Math.max(2, width * .004).toFixed(1) + '" stroke-opacity="' +
      (opacity * .65).toFixed(3) + '"/></g>';
  }

  return "";
}

export function createParticleField(
  scene: RenderScene,
  width: number,
  height: number,
  localFrame: number,
  fps: number,
  templateId: VisualTemplateId = "NOIR_EDITORIAL",
): string {
  const theme = getVisualTemplate(templateId);
  const mode = /PARTICLE_MODE:\s*(DUST|DIGITAL|SPARKS)/i.exec(scene.visualDirection ?? "")?.[1]?.toUpperCase() ?? "NONE";
  if (mode === "NONE") return "";

  const seed = hashSceneSeed(scene.id + "|particles|" + mode);
  const random = createSeededRandom(seed);
  const time = localFrame / fps;
  const count = mode === "DUST" ? 26 : mode === "DIGITAL" ? 18 : 14;
  const teal = scene.accentColor ?? theme.accent;
  const particles = Array.from({ length: count }, (_, index) => {
    const baseX = random() * width;
    const baseY = height * (.12 + random() * .76);
    const radius = mode === "SPARKS" ? 1.5 + random() * 2.5 : .9 + random() * 1.8;
    const speed = mode === "DIGITAL" ? .018 + random() * .026 : .006 + random() * .014;
    const driftX = ((baseX + time * width * speed) % width + width) % width;
    const driftY = baseY + Math.sin(time * (1.1 + random() * .7) + index) * height * .012;
    const pulse = .5 + .5 * Math.sin(time * (mode === "SPARKS" ? 5.8 : 2.1) + index * 1.7);
    const opacity = mode === "SPARKS" ? .1 + .48 * pulse : .12 + .2 * pulse;
    const fill = index % 7 === 0 ? theme.accentWarm : teal;

    if (mode === "SPARKS") {
      const length = radius * (2.5 + pulse * 2.2);
      return '<path d="M' + (driftX - length).toFixed(1) + " " + driftY.toFixed(1) + " L" +
        (driftX + length).toFixed(1) + " " + driftY.toFixed(1) + " M" + driftX.toFixed(1) + " " +
        (driftY - length).toFixed(1) + " L" + driftX.toFixed(1) + " " + (driftY + length).toFixed(1) +
        '" stroke="' + fill + '" stroke-width="' + Math.max(.7, radius * .45).toFixed(1) +
        '" stroke-linecap="round" opacity="' + opacity.toFixed(3) + '"/>';
    }

    if (mode === "DIGITAL") {
      return '<g opacity="' + opacity.toFixed(3) + '"><path d="M' + (driftX - radius * 4).toFixed(1) + " " +
        driftY.toFixed(1) + " H" + driftX.toFixed(1) + '" stroke="' + fill + '" stroke-width=".8"/>' +
        '<circle cx="' + driftX.toFixed(1) + '" cy="' + driftY.toFixed(1) + '" r="' + radius.toFixed(1) +
        '" fill="' + fill + '"/></g>';
    }

    return '<circle cx="' + driftX.toFixed(1) + '" cy="' + driftY.toFixed(1) + '" r="' +
      radius.toFixed(1) + '" fill="' + fill + '" opacity="' + opacity.toFixed(3) + '"/>';
  }).join("");

  return '<g id="particle-field" data-particle-mode="' + mode + '">' + particles + "</g>";
}
