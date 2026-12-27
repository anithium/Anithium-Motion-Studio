import { getVisualTemplate, type RenderScene, type VisualTemplateId } from "@anithium/shared";

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function escapeText(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

export function createTemplateBackground(
  templateId: VisualTemplateId,
  width: number,
  height: number,
  localFrame: number,
  fps: number,
  sceneIndex: number,
  hasBackgroundImage = false,
): string {
  const theme = getVisualTemplate(templateId);
  const time = localFrame / Math.max(1, fps);
  const pulse = 0.5 + 0.5 * Math.sin(time * 1.6 + sceneIndex * 0.7);
  const drift = Math.sin(time * 0.42 + sceneIndex) * width * 0.035;
  const diagonal = (time * width * 0.16) % (width * 1.4);
  const baseRect = hasBackgroundImage ? "" : '<rect width="' + width + '" height="' + height + '" fill="url(#reel-base)"/>';
  const imageScrim = hasBackgroundImage
    ? '<rect width="' + width + '" height="' + height + '" fill="' + theme.background + '" fill-opacity="' + (templateId === "CINEMA_STILL" ? ".30" : templateId === "LIVE_HEATMAP" ? ".24" : ".13") + '"/>'
    : "";

  let motif = "";
  switch (templateId) {
    case "NOIR_EDITORIAL":
      motif =
        '<path d="M0 ' + Math.round(height * .17) + ' H' + width + ' M0 ' + Math.round(height * .83) + ' H' + width + '" stroke="' + theme.text + '" stroke-opacity=".16" stroke-width="2"/>' +
        '<path d="M' + Math.round(width * .84) + ' 0 L' + width + ' 0 L' + width + ' ' + Math.round(height * .22) + ' Z" fill="' + theme.accent + '" fill-opacity=".95"/>' +
        '<rect x="' + Math.round(width * .07) + '" y="' + Math.round(height * .19) + '" width="' + Math.max(5, Math.round(width * .012)) + '" height="' + Math.round(height * .59) + '" fill="' + theme.accent + '"/>' +
        '<text x="' + Math.round(width * .91) + '" y="' + Math.round(height * .91) + '" fill="' + theme.muted + '" font-family="Arial,sans-serif" font-size="' + Math.round(width * .025) + '" text-anchor="middle" letter-spacing="4">AN / ' + String(sceneIndex + 1).padStart(2, "0") + '</text>';
      break;
    case "NEON_CYBER":
      motif =
        '<defs><pattern id="template-grid" width="54" height="54" patternUnits="userSpaceOnUse"><path d="M54 0 H0 V54" fill="none" stroke="' + theme.accent + '" stroke-opacity=".13" stroke-width="1"/></pattern></defs>' +
        '<rect width="' + width + '" height="' + height + '" fill="url(#template-grid)"/>' +
        '<circle cx="' + Math.round(width * .78 + drift) + '" cy="' + Math.round(height * .34) + '" r="' + Math.round(width * (.16 + pulse * .025)) + '" fill="none" stroke="' + theme.accent + '" stroke-opacity=".22" stroke-width="3"/>' +
        '<circle cx="' + Math.round(width * .78 + drift) + '" cy="' + Math.round(height * .34) + '" r="' + Math.round(width * .22) + '" fill="none" stroke="' + theme.accentAlt + '" stroke-opacity=".14" stroke-width="2" stroke-dasharray="8 16"/>' +
        '<path d="M' + Math.round(width * .05) + ' ' + Math.round(height * .09) + ' H' + Math.round(width * .17) + ' M' + Math.round(width * .05) + ' ' + Math.round(height * .09) + ' V' + Math.round(height * .17) + ' M' + Math.round(width * .95) + ' ' + Math.round(height * .91) + ' H' + Math.round(width * .83) + ' M' + Math.round(width * .95) + ' ' + Math.round(height * .91) + ' V' + Math.round(height * .83) + '" stroke="' + theme.accent + '" stroke-width="5" fill="none"/>' +
        '<path d="M0 ' + Math.round(height * (.22 + pulse * .38)) + ' H' + width + '" stroke="' + theme.accent + '" stroke-opacity=".11" stroke-width="2"/>';
      break;
    case "PAPER_CUT":
      motif =
        '<ellipse cx="' + Math.round(width * .84) + '" cy="' + Math.round(height * .25) + '" rx="' + Math.round(width * .22) + '" ry="' + Math.round(width * .22) + '" fill="' + theme.accentAlt + '" opacity=".96"/>' +
        '<rect x="' + Math.round(width * .63) + '" y="' + Math.round(height * .62) + '" width="' + Math.round(width * .47) + '" height="' + Math.round(height * .2) + '" rx="6" fill="' + theme.accent + '" transform="rotate(-13 ' + Math.round(width * .86) + ' ' + Math.round(height * .72) + ')"/>' +
        '<path d="M0 ' + Math.round(height * .88) + ' L' + Math.round(width * .54) + ' ' + Math.round(height * .78) + ' L' + Math.round(width * .66) + ' ' + height + ' H0 Z" fill="' + theme.accentWarm + '" opacity=".82"/>' +
        '<path d="M' + Math.round(width * .07) + ' ' + Math.round(height * .13) + ' H' + Math.round(width * .34) + '" stroke="' + theme.text + '" stroke-width="8"/>' +
        '<circle cx="' + Math.round(width * .12) + '" cy="' + Math.round(height * .83) + '" r="' + Math.round(width * .035) + '" fill="' + theme.accentAlt + '"/>';
      break;
    case "DATA_LAB": {
      const vertical = Array.from({ length: 10 }, (_, index) => {
        const x = Math.round((index / 9) * width);
        return '<path d="M' + x + ' 0 V' + height + '" stroke="' + theme.muted + '" stroke-opacity=".12" stroke-width="1"/>';
      }).join("");
      const horizontal = Array.from({ length: 16 }, (_, index) => {
        const y = Math.round((index / 15) * height);
        return '<path d="M0 ' + y + ' H' + width + '" stroke="' + theme.muted + '" stroke-opacity=".12" stroke-width="1"/>';
      }).join("");
      const points = Array.from({ length: 8 }, (_, index) => {
        const x = width * (.12 + index * .105);
        const y = height * (.55 - .17 * Math.sin(index * .82 + time * .8) - index * .014);
        return (index === 0 ? "M" : "L") + x.toFixed(1) + " " + y.toFixed(1);
      }).join(" ");
      motif = vertical + horizontal +
        '<path d="' + points + '" fill="none" stroke="' + theme.accent + '" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" opacity=".22"/>' +
        '<circle cx="' + Math.round(width * .75) + '" cy="' + Math.round(height * .3) + '" r="' + Math.round(width * (.06 + pulse * .006)) + '" fill="none" stroke="' + theme.accentAlt + '" stroke-width="5" opacity=".26"/>' +
        '<text x="' + Math.round(width * .87) + '" y="' + Math.round(height * .14) + '" fill="' + theme.muted + '" font-family="monospace" font-size="' + Math.round(width * .021) + '" text-anchor="end">DATA / LIVE</text>';
      break;
    }
    case "TERMINAL_GREEN":
      motif =
        '<rect x="' + Math.round(width * .06) + '" y="' + Math.round(height * .13) + '" width="' + Math.round(width * .88) + '" height="' + Math.round(height * .72) + '" rx="22" fill="' + theme.surface + '" fill-opacity=".58" stroke="' + theme.accent + '" stroke-opacity=".26" stroke-width="2"/>' +
        '<path d="M' + Math.round(width * .06) + ' ' + Math.round(height * .22) + ' H' + Math.round(width * .94) + '" stroke="' + theme.accent + '" stroke-opacity=".25"/>' +
        '<circle cx="' + Math.round(width * .10) + '" cy="' + Math.round(height * .175) + '" r="6" fill="' + theme.accentWarm + '"/>' +
        '<circle cx="' + Math.round(width * .125) + '" cy="' + Math.round(height * .175) + '" r="6" fill="' + theme.accentAlt + '"/>' +
        '<circle cx="' + Math.round(width * .15) + '" cy="' + Math.round(height * .175) + '" r="6" fill="' + theme.accent + '"/>' +
        '<path d="M' + Math.round(width * .08) + ' ' + Math.round(height * .87) + ' H' + Math.round(width * .92) + '" stroke="' + theme.accent + '" stroke-opacity=".20" stroke-dasharray="5 12"/>' +
        '<rect x="' + Math.round(width * (.08 + (time * .24) % .78)) + '" y="' + Math.round(height * .89) + '" width="' + Math.round(width * .03) + '" height="5" fill="' + theme.accent + '"/>';
      break;
    case "CINEMA_STILL":
      motif =
        '<defs><radialGradient id="cinema-vignette"><stop offset="40%" stop-color="#000000" stop-opacity="0"/><stop offset="100%" stop-color="#000000" stop-opacity=".63"/></radialGradient></defs>' +
        '<rect width="' + width + '" height="' + height + '" fill="url(#cinema-vignette)"/>' +
        '<rect x="0" y="' + Math.round(height * .09) + '" width="' + width + '" height="3" fill="' + theme.accent + '" opacity=".8"/>' +
        '<rect x="0" y="' + Math.round(height * .91) + '" width="' + width + '" height="3" fill="' + theme.accent + '" opacity=".8"/>' +
        Array.from({ length: 13 }, (_, index) => '<rect x="' + Math.round(width * (.04 + index * .076)) + '" y="' + Math.round(height * .045) + '" width="' + Math.round(width * .035) + '" height="' + Math.round(height * .018) + '" rx="3" fill="' + theme.text + '" fill-opacity=".18"/>').join("") +
        '<rect x="' + Math.round(width * .04) + '" y="' + Math.round(height * .94) + '" width="' + Math.round(width * .92) + '" height="' + Math.round(height * .009) + '" fill="' + theme.text + '" opacity=".12"/>';
      break;
    case "POP_BRUTALIST":
      motif =
        '<path d="M0 0 H' + Math.round(width * .25) + ' L0 ' + Math.round(height * .28) + ' Z" fill="' + theme.accent + '"/>' +
        '<rect x="' + Math.round(width * .72) + '" y="' + Math.round(height * .14) + '" width="' + Math.round(width * .42) + '" height="' + Math.round(height * .18) + '" fill="' + theme.accentAlt + '" transform="rotate(14 ' + Math.round(width * .91) + ' ' + Math.round(height * .23) + ')"/>' +
        '<circle cx="' + Math.round(width * .83) + '" cy="' + Math.round(height * .77) + '" r="' + Math.round(width * (.11 + pulse * .01)) + '" fill="' + theme.accentWarm + '"/>' +
        '<path d="M' + Math.round(width * .08) + ' ' + Math.round(height * .78) + ' L' + Math.round(width * .28) + ' ' + Math.round(height * .94) + ' L' + Math.round(width * .44) + ' ' + Math.round(height * .8) + '" fill="none" stroke="' + theme.accent + '" stroke-width="18" stroke-linejoin="bevel"/>' +
        '<path d="M' + diagonal.toFixed(1) + ' 0 L' + (diagonal - height * .28).toFixed(1) + ' ' + height + '" stroke="' + theme.text + '" stroke-opacity=".12" stroke-width="20"/>';
      break;
    case "ORBITAL_3D":
      motif =
        '<defs><radialGradient id="orbital-glow"><stop offset="0%" stop-color="' + theme.accent + '" stop-opacity=".30"/><stop offset="100%" stop-color="' + theme.background + '" stop-opacity="0"/></radialGradient></defs>' +
        '<circle cx="' + Math.round(width * .72 + drift) + '" cy="' + Math.round(height * .38) + '" r="' + Math.round(width * .35) + '" fill="url(#orbital-glow)"/>' +
        [0, 1, 2].map((index) => '<ellipse cx="' + Math.round(width * .72 + drift) + '" cy="' + Math.round(height * .40) + '" rx="' + Math.round(width * (.17 + index * .065)) + '" ry="' + Math.round(height * (.055 + index * .027)) + '" fill="none" stroke="' + (index === 1 ? theme.accentAlt : theme.accent) + '" stroke-width="' + (index === 0 ? 5 : 2) + '" stroke-opacity="' + (.28 + pulse * .10) + '" transform="rotate(' + (time * 7 + index * 31).toFixed(1) + ' ' + Math.round(width * .72 + drift) + ' ' + Math.round(height * .40) + ')"/>').join("") +
        '<circle cx="' + Math.round(width * .72 + drift) + '" cy="' + Math.round(height * .40) + '" r="' + Math.round(width * .035) + '" fill="' + theme.accent + '"/>' +
        '<circle cx="' + Math.round(width * (.72 + .2 * Math.cos(time * .7))) + '" cy="' + Math.round(height * (.4 + .1 * Math.sin(time * .7))) + '" r="' + Math.round(width * .013) + '" fill="' + theme.accentWarm + '"/>';
      break;
    case "MAGAZINE_COLLAGE":
      motif =
        '<rect x="' + Math.round(width * .66) + '" y="' + Math.round(height * .14) + '" width="' + Math.round(width * .28) + '" height="' + Math.round(height * .22) + '" fill="' + theme.surfaceAlt + '" stroke="' + theme.text + '" stroke-width="3" transform="rotate(4 ' + Math.round(width * .8) + ' ' + Math.round(height * .25) + ')"/>' +
        '<rect x="' + Math.round(width * .70) + '" y="' + Math.round(height * .48) + '" width="' + Math.round(width * .25) + '" height="' + Math.round(height * .18) + '" fill="' + theme.accentAlt + '" transform="rotate(-8 ' + Math.round(width * .82) + ' ' + Math.round(height * .57) + ')"/>' +
        '<rect x="' + Math.round(width * .08) + '" y="' + Math.round(height * .12) + '" width="' + Math.round(width * .025) + '" height="' + Math.round(height * .76) + '" fill="' + theme.accent + '"/>' +
        '<path d="M' + Math.round(width * .06) + ' ' + Math.round(height * .9) + ' H' + Math.round(width * .94) + '" stroke="' + theme.text + '" stroke-width="3"/>' +
        '<text x="' + Math.round(width * .92) + '" y="' + Math.round(height * .1) + '" font-family="Arial,sans-serif" font-size="' + Math.round(width * .026) + '" fill="' + theme.accent + '" text-anchor="end" letter-spacing="3">ISSUE / ' + String(sceneIndex + 1).padStart(2, "0") + '</text>';
      break;
    case "MINIMAL_MONO":
      motif =
        '<rect x="' + Math.round(width * .07) + '" y="' + Math.round(height * .08) + '" width="' + Math.round(width * .86) + '" height="' + Math.round(height * .84) + '" fill="none" stroke="' + theme.text + '" stroke-opacity=".17" stroke-width="2"/>' +
        '<path d="M' + Math.round(width * .07) + ' ' + Math.round(height * .22) + ' H' + Math.round(width * .93) + ' M' + Math.round(width * .07) + ' ' + Math.round(height * .78) + ' H' + Math.round(width * .93) + '" stroke="' + theme.text + '" stroke-opacity=".15"/>' +
        '<circle cx="' + Math.round(width * .84) + '" cy="' + Math.round(height * .18) + '" r="' + Math.round(width * (.018 + pulse * .004)) + '" fill="' + theme.accent + '"/>' +
        '<path d="M' + Math.round(width * .74) + ' ' + Math.round(height * .85) + ' H' + Math.round(width * .93) + '" stroke="' + theme.accentAlt + '" stroke-width="4"/>';
      break;
    case "LIVE_HEATMAP": {
      const radius = Math.max(14, Math.round(Math.min(width * .043, height * .024)));
      const cells = Array.from({ length: 72 }, (_, index) => {
        const row = Math.floor(index / 8);
        const column = index % 8;
        const cx = width * (.065 + column * .122 + (row % 2 ? .055 : 0));
        const cy = height * (.065 + row * .092);
        const points = Array.from({ length: 6 }, (_, pointIndex) => {
          const angle = Math.PI / 3 * pointIndex - Math.PI / 6;
          return (cx + Math.cos(angle) * radius).toFixed(1) + "," + (cy + Math.sin(angle) * radius).toFixed(1);
        }).join(" ");
        const heat = (index * 7 % 13) / 12;
        const color = index % 19 === 0 ? theme.accentWarm : heat > .58 ? theme.accent : theme.accentAlt;
        const opacity = index % 19 === 0 ? .10 + pulse * .035 : .045 + heat * .085;
        return '<polygon points="' + points + '" fill="' + color + '" fill-opacity="' + opacity.toFixed(3) + '" stroke="' + theme.muted + '" stroke-opacity=".18" stroke-width="1.5"/>';
      }).join("");
      const roads = [
        'M' + Math.round(width * .02) + ' ' + Math.round(height * .27) + ' C' + Math.round(width * .28) + ' ' + Math.round(height * .22) + ' ' + Math.round(width * .58) + ' ' + Math.round(height * .34) + ' ' + Math.round(width * .98) + ' ' + Math.round(height * .25),
        'M' + Math.round(width * .01) + ' ' + Math.round(height * .69) + ' C' + Math.round(width * .31) + ' ' + Math.round(height * .75) + ' ' + Math.round(width * .62) + ' ' + Math.round(height * .61) + ' ' + Math.round(width * .99) + ' ' + Math.round(height * .73),
        'M' + Math.round(width * .24) + ' 0 C' + Math.round(width * .32) + ' ' + Math.round(height * .28) + ' ' + Math.round(width * .21) + ' ' + Math.round(height * .63) + ' ' + Math.round(width * .36) + ' ' + height,
        'M' + Math.round(width * .76) + ' 0 C' + Math.round(width * .68) + ' ' + Math.round(height * .29) + ' ' + Math.round(width * .82) + ' ' + Math.round(height * .66) + ' ' + Math.round(width * .69) + ' ' + height,
      ].map((path) => '<path d="' + path + '" fill="none" stroke="' + theme.muted + '" stroke-opacity=".16" stroke-width="5" stroke-linecap="round"/>').join("");
      const drivers = Array.from({ length: 12 }, (_, index) => {
        const x = width * (.11 + ((index * .173 + time * .045) % .78));
        const y = height * (.14 + ((index * .137 + Math.sin(time * .7 + index) * .055 + .7) % .72));
        const radiusPulse = 5 + (index % 3) * 1.5;
        return '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (radiusPulse + 9).toFixed(1) + '" fill="none" stroke="' + theme.accent + '" stroke-opacity="' + (.12 + pulse * .14).toFixed(3) + '" stroke-width="2"/>' +
          '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + radiusPulse.toFixed(1) + '" fill="' + theme.accent + '" stroke="#FFFFFF" stroke-width="2"/>';
      }).join("");
      motif =
        '<g id="live-heatmap-atmosphere" data-grid="h3">' + roads + cells + drivers +
        '<text x="' + Math.round(width * .08) + '" y="' + Math.round(height * .12) + '" fill="' + theme.muted + '" font-family="Arial,sans-serif" font-size="' + Math.round(width * .018) + '" font-weight="700" letter-spacing="3">CITY GRID / LIVE</text>' +
        '<text x="' + Math.round(width * .92) + '" y="' + Math.round(height * .12) + '" fill="' + theme.accent + '" font-family="Arial,sans-serif" font-size="' + Math.round(width * .018) + '" font-weight="700" text-anchor="end" letter-spacing="3">H3 CELLS</text>' +
        '</g>';
      break;
    }
    default:
      motif = "";
  }

  return '<g id="template-atmosphere" data-template="' + escapeText(templateId) + '">' +
    baseRect + imageScrim + motif + '</g>';
}

function measureTemplateText(value: string, fontSize: number, letterSpacing = 0): number {
  const characters = Array.from(value);
  const width = characters.reduce((total, character) => {
    const unit = /[ilI.,'!:;|]/.test(character) ? .28
      : /[MW@%&]/.test(character) ? .88
      : /[A-Z]/.test(character) ? .66
      : /[0-9]/.test(character) ? .56
      : /[a-z]/.test(character) ? .54
      : .62;
    return total + unit * fontSize;
  }, 0);
  return Math.max(0, width + Math.max(0, characters.length - 1) * letterSpacing);
}

function wrapTemplateText(value: string, maxWidth: number, fontSize: number, letterSpacing = -1): string[] {
  const words = value.trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? current + " " + word : word;
    if (current && measureTemplateText(candidate, fontSize, letterSpacing) > maxWidth) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function createTemplateTitle(
  templateId: VisualTemplateId,
  headline: string,
  body: string | undefined,
  width: number,
  height: number,
  localFrame: number,
  fps: number,
  visualDirection = "",
): string {
  const theme = getVisualTemplate(templateId);
  const titleMotion = /TITLE_MOTION:\s*(WORD_STAGGER|TYPE_ON|POP_BURST|ROTATE_IN|FLIP_UP|SLIDE_UP)/i.exec(visualDirection)?.[1]?.toUpperCase() ?? "WORD_STAGGER";
  const typeSize = templateId === "POP_BRUTALIST" ? width * .105
    : templateId === "PAPER_CUT" || templateId === "MINIMAL_MONO" || templateId === "MAGAZINE_COLLAGE" ? width * .084
    : width * .092;
  const maxWidth = width * (templateId === "ORBITAL_3D" ? .78 : .82);
  const x = templateId === "NOIR_EDITORIAL" || templateId === "TERMINAL_GREEN" || templateId === "LIVE_HEATMAP" ? width * .09 : width * .5;
  const anchor = templateId === "NOIR_EDITORIAL" || templateId === "TERMINAL_GREEN" || templateId === "LIVE_HEATMAP" ? "start" : "middle";
  let fontSize = clamp(Math.round(Math.min(typeSize, width * .092, height * .105)), 34, 100);
  let lines = wrapTemplateText(headline, maxWidth, fontSize, -1.5);

  while (lines.length * fontSize * 1.06 > height * .255 && fontSize > 32) {
    fontSize -= 2;
    lines = wrapTemplateText(headline, maxWidth, fontSize, -1.5);
  }

  const lineHeight = Math.round(fontSize * 1.06);
  const titleTopY = Math.round(height * (templateId === "LIVE_HEATMAP" ? .225 : .245));
  const entrance = 1 - Math.pow(1 - clamp(localFrame / Math.max(1, fps * .55), 0, 1), 3);
  const baseY = titleTopY + (1 - entrance) * fontSize * .35;
  const titleBottom = titleTopY + Math.max(0, lines.length - 1) * lineHeight + fontSize * .24;

  const title = lines.map((line, index) => {
    const delay = index * Math.max(2, Math.round(fps * .07));
    const lineProgress = clamp((localFrame - delay) / Math.max(1, fps * .28), 0, 1);
    const visibleLine = titleMotion === "TYPE_ON"
      ? Array.from(line).slice(0, Math.max(1, Math.ceil(line.length * lineProgress))).join("")
      : line;
    const offset = titleMotion === "SLIDE_UP" ? (1 - lineProgress) * fontSize * .42 : (1 - lineProgress) * fontSize * .12;
    const scale = titleMotion === "POP_BURST" ? .72 + .28 * lineProgress
      : titleMotion === "FLIP_UP" ? Math.max(.06, lineProgress) : 1;
    const rotation = titleMotion === "ROTATE_IN" ? (1 - lineProgress) * -5 : 0;
    const lineWidth = measureTemplateText(line, fontSize, -1.5);
    const fit = lineWidth > maxWidth
      ? ' textLength="' + maxWidth.toFixed(1) + '" lengthAdjust="spacingAndGlyphs"'
      : "";
    return '<tspan x="' + x.toFixed(1) + '" dy="' + (index === 0 ? 0 : lineHeight) +
      '" opacity="' + lineProgress.toFixed(3) + '" transform="translate(0 ' + offset.toFixed(1) +
      ') rotate(' + rotation.toFixed(1) + ') scale(1 ' + scale.toFixed(3) + ')"' + fit + '>' +
      escapeText(visibleLine) + '</tspan>';
  }).join("");

  const marker = templateId === "LIVE_HEATMAP" ? "LIVE / CITY MAP"
    : templateId === "TERMINAL_GREEN" ? "> "
    : templateId === "NEON_CYBER" ? "// "
    : templateId === "DATA_LAB" ? "01 / "
    : templateId === "MAGAZINE_COLLAGE" ? "FEATURE / "
    : "";
  const markerMarkup = marker
    ? '<text x="' + x.toFixed(1) + '" y="' + Math.round(titleTopY - fontSize * .36) +
      '" text-anchor="' + anchor + '" fill="' + theme.accent + '" font-family="' + theme.fontFamily +
      '" font-size="' + Math.max(16, Math.round(width * .019)) +
      '" font-weight="800" letter-spacing="2.2">' + escapeText(marker) + '</text>'
    : "";

  const bodyText = body?.trim().replace(/\s+/g, " ").slice(0, 170) ?? "";
  let bodyFontSize = clamp(Math.round(width * .029), 18, 32);
  let bodyLines = bodyText ? wrapTemplateText(bodyText, maxWidth, bodyFontSize, 0) : [];
  while (bodyLines.length > 3 && bodyFontSize > 18) {
    bodyFontSize -= 1;
    bodyLines = wrapTemplateText(bodyText, maxWidth, bodyFontSize, 0);
  }
  if (bodyLines.length > 3) {
    bodyLines = [bodyLines[0] ?? "", bodyLines[1] ?? "", bodyLines.slice(2).join(" ")].filter(Boolean);
  }
  const bodyLineHeight = Math.round(bodyFontSize * 1.22);
  const bodyY = Math.max(Math.round(height * .535), Math.round(titleBottom + height * .035));
  const bodyMarkup = bodyLines.length > 0
    ? '<text x="' + x.toFixed(1) + '" y="' + bodyY + '" text-anchor="' + anchor +
      '" fill="' + theme.muted + '" font-family="' + theme.fontFamily + '" font-size="' +
      bodyFontSize + '" font-weight="500">' +
      bodyLines.map((line, index) => {
        const lineWidth = measureTemplateText(line, bodyFontSize, 0);
        const fit = lineWidth > maxWidth
          ? ' textLength="' + maxWidth.toFixed(1) + '" lengthAdjust="spacingAndGlyphs"'
          : "";
        return '<tspan x="' + x.toFixed(1) + '" dy="' + (index === 0 ? 0 : bodyLineHeight) +
          '"' + fit + '>' + escapeText(line) + '</tspan>';
      }).join("") + '</text>'
    : "";

  return '<g id="template-title" data-title-lines="' + lines.length +
    '" data-body-lines="' + bodyLines.length + '" data-title-bottom="' + titleBottom +
    '" data-body-y="' + bodyY + '" opacity="' + entrance.toFixed(3) + '">' +
    markerMarkup +
    '<text x="' + x.toFixed(1) + '" y="' + baseY.toFixed(1) + '" text-anchor="' + anchor +
    '" fill="' + theme.text + '" font-family="' + theme.fontFamily + '" font-size="' +
    fontSize.toFixed(1) + '" font-weight="' +
    (templateId === "PAPER_CUT" || templateId === "MINIMAL_MONO" ? "700" : "900") +
    '" letter-spacing="' + (templateId === "TERMINAL_GREEN" ? "0" : "-1.5") +
    '" data-title-motion="' + titleMotion + '">' + title + '</text>' + bodyMarkup + '</g>';
}

export function createTopicIcon(
  scene: RenderScene,
  width: number,
  height: number,
  localFrame: number,
  fps: number,
  templateId: VisualTemplateId,
): string {
  const theme = getVisualTemplate(templateId);
  const subject = [scene.headline, scene.body, scene.narration, scene.visualDirection]
    .filter(Boolean).join(" ").toLowerCase();
  const iconPath = templateId === "LIVE_HEATMAP"
    ? '<path d="M32 58 C22 44 12 34 12 23 C12 12 21 4 32 4 C43 4 52 12 52 23 C52 34 42 44 32 58 Z" fill="none" stroke="' + theme.accent + '" stroke-width="4"/><circle cx="32" cy="23" r="8" fill="' + theme.accentWarm + '"/>'
    : /security|cyber|threat|attack|protect|shield|firewall|malware|risk/.test(subject)
    ? '<path d="M32 5 L53 13 V29 C53 43 44 54 32 60 C20 54 11 43 11 29 V13 Z" fill="none" stroke="' + theme.accent + '" stroke-width="4" stroke-linejoin="round"/><path d="M21 32 L28 39 L44 23" fill="none" stroke="' + theme.accentAlt + '" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>'
    : /database|sql|postgres|mongo|storage|data store/.test(subject)
      ? '<ellipse cx="32" cy="14" rx="21" ry="8" fill="none" stroke="' + theme.accent + '" stroke-width="4"/><path d="M11 14 V48 C11 58 53 58 53 48 V14 M11 30 C11 40 53 40 53 30 M11 45 C11 55 53 55 53 45" fill="none" stroke="' + theme.accent + '" stroke-width="4"/>'
      : /network|node|distributed|connected|graph|pipeline/.test(subject)
        ? '<path d="M15 17 L47 14 L50 47 L17 50 Z M15 17 L50 47 M47 14 L17 50" fill="none" stroke="' + theme.accent + '" stroke-width="3"/><circle cx="15" cy="17" r="7" fill="' + theme.accentAlt + '"/><circle cx="47" cy="14" r="7" fill="' + theme.accent + '"/><circle cx="50" cy="47" r="7" fill="' + theme.accentWarm + '"/><circle cx="17" cy="50" r="7" fill="' + theme.accentAlt + '"/>'
        : /artificial intelligence|\bai\b|agent|robot|automation|machine learning/.test(subject)
          ? '<rect x="10" y="15" width="44" height="36" rx="10" fill="none" stroke="' + theme.accent + '" stroke-width="4"/><path d="M32 15 V7 M25 7 H39 M20 34 H21 M43 34 H44 M23 44 Q32 49 41 44" fill="none" stroke="' + theme.accentAlt + '" stroke-width="4" stroke-linecap="round"/><circle cx="23" cy="32" r="4" fill="' + theme.accentWarm + '"/><circle cx="41" cy="32" r="4" fill="' + theme.accentWarm + '"/>'
          : /cloud|server|hosting|vps|infrastructure/.test(subject)
            ? '<path d="M16 49 H48 C59 49 59 32 47 30 C43 16 24 13 18 27 C5 28 5 47 16 49 Z" fill="none" stroke="' + theme.accent + '" stroke-width="4" stroke-linejoin="round"/><path d="M25 36 V47 M39 36 V47" stroke="' + theme.accentAlt + '" stroke-width="4" stroke-linecap="round"/>'
            : /code|developer|programming|api|javascript|typescript/.test(subject)
              ? '<path d="M23 16 L9 32 L23 48 M41 16 L55 32 L41 48 M36 11 L28 53" fill="none" stroke="' + theme.accent + '" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>'
              : /chart|metric|growth|revenue|percentage|statistics|analytics/.test(subject)
                ? '<path d="M10 54 H55 M13 48 V35 H23 V48 M29 48 V24 H39 V48 M45 48 V12 H55 V48" fill="none" stroke="' + theme.accent + '" stroke-width="4" stroke-linejoin="round"/><path d="M13 26 L31 17 L49 21" fill="none" stroke="' + theme.accentAlt + '" stroke-width="3"/>'
                : '<path d="M32 6 L38 25 L58 32 L38 39 L32 58 L26 39 L6 32 L26 25 Z" fill="none" stroke="' + theme.accent + '" stroke-width="4" stroke-linejoin="round"/><circle cx="32" cy="32" r="6" fill="' + theme.accentWarm + '"/>';

  const size = Math.round(width * .125);
  const x = Math.round(width * .82 - size / 2);
  const y = Math.round(height * .155 - size / 2 + Math.sin(localFrame / Math.max(1, fps) * 1.2) * 6);
  const enter = 1 - Math.pow(1 - clamp(localFrame / Math.max(1, fps * .36), 0, 1), 3);
  return '<g id="topic-icon" data-topic-icon="auto" opacity="' + enter.toFixed(3) + '" transform="translate(' + x + ' ' + y + ') scale(' + (size / 64).toFixed(4) + ')">' +
    '<circle cx="32" cy="32" r="31" fill="' + theme.surface + '" fill-opacity=".94" stroke="' + theme.accent + '" stroke-width="1.5"/>' +
    '<circle cx="32" cy="32" r="25" fill="none" stroke="' + theme.accentAlt + '" stroke-opacity=".22" stroke-width="1.5" stroke-dasharray="3 5"/>' +
    iconPath + '</g>';
}

export function createTemplateDivider(templateId: VisualTemplateId, width: number, height: number, localFrame: number, fps: number): string {
  const theme = getVisualTemplate(templateId);
  const progress = 1 - Math.pow(1 - clamp(localFrame / Math.max(1, fps * .7), 0, 1), 3);
  const y = Math.round(height * .66);
  const x = Math.round(width * .08);
  const lineWidth = Math.round(width * .84 * progress);
  if (templateId === "LIVE_HEATMAP") {
    const markerX = x + lineWidth * (.5 + .5 * Math.sin((localFrame / Math.max(1, fps)) * 1.3));
    const radius = Math.max(5, Math.round(width * .009));
    return '<path d="M' + x + ' ' + y + ' H' + (x + lineWidth) + '" stroke="' + theme.accent + '" stroke-width="3" stroke-linecap="round" stroke-opacity=".55"/>' +
      '<circle cx="' + markerX.toFixed(1) + '" cy="' + y + '" r="' + radius + '" fill="' + theme.accentWarm + '" stroke="#FFFFFF" stroke-width="3"/>';
  }
  if (templateId === "NEON_CYBER") {
    return '<path d="M' + x + ' ' + y + ' H' + (x + lineWidth) + '" stroke="' + theme.accent + '" stroke-width="5" stroke-dasharray="12 9" filter="url(#template-glow)"/>';
  }
  if (templateId === "PAPER_CUT" || templateId === "POP_BRUTALIST") {
    return '<rect x="' + x + '" y="' + (y - 5) + '" width="' + lineWidth + '" height="14" fill="' + theme.accent + '" transform="rotate(-1 ' + x + ' ' + y + ')"/>';
  }
  return '<path d="M' + x + ' ' + y + ' H' + (x + lineWidth) + '" stroke="' + theme.accent + '" stroke-width="' + (templateId === "MINIMAL_MONO" ? 2 : 4) + '" stroke-linecap="round"/>';
}
