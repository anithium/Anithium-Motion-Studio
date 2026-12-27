import { getVisualTemplate, type RenderManifest, type RenderScene, type VisualTemplateId } from "@anithium/shared";
import { escapeXml } from "./escape.js";
import { createBrandMark, createKineticNarration, createMotionGraphicsBed, createParticleField, createPresenterCharacter, createSceneTransition } from "./reel-composition.js";
import { createTemplateBackground, createTemplateDivider, createTemplateTitle, createTopicIcon } from "./template-composition.js";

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


function wrappedTextBlock(
  value: string,
  x: number,
  y: number,
  maxWidth: number,
  fontSize: number,
  fill: string,
  anchor: "start" | "middle" | "end" = "start",
  fontFamily = "Arial,sans-serif",
  maxLines = 2,
): string {
  const measure = (line: string, size: number) => Array.from(line).reduce((sum, character) => {
    const unit = /[ilI.,'!:;|]/.test(character) ? .28
      : /[MW@%&]/.test(character) ? .88
      : /[A-Z]/.test(character) ? .66
      : /[0-9]/.test(character) ? .56
      : /[a-z]/.test(character) ? .54
      : .62;
    return sum + unit * size;
  }, 0);
  const wrap = (size: number) => {
    const lines: string[] = [];
    let current = "";
    for (const word of value.trim().replace(/\s+/g, " ").split(" ").filter(Boolean)) {
      const candidate = current ? current + " " + word : word;
      if (current && measure(candidate, size) > maxWidth) {
        lines.push(current);
        current = word;
      } else current = candidate;
    }
    if (current) lines.push(current);
    return lines;
  };

  let size = fontSize;
  let lines = wrap(size);
  while (lines.length > maxLines && size > 15) {
    size -= 1;
    lines = wrap(size);
  }
  const lineHeight = Math.round(size * 1.24);
  const markup = lines.map((line, index) => {
    const lineWidth = measure(line, size);
    const fit = lineWidth > maxWidth
      ? ' textLength="' + maxWidth.toFixed(1) + '" lengthAdjust="spacingAndGlyphs"'
      : "";
    return '<tspan x="' + x + '" dy="' + (index === 0 ? 0 : lineHeight) + '"' + fit + '>' +
      escapeXml(line) + '</tspan>';
  }).join("");
  return '<text x="' + x + '" y="' + y + '" fill="' + fill + '" font-family="' + fontFamily +
    '" font-size="' + size + '" font-weight="500" text-anchor="' + anchor +
    '" data-line-count="' + lines.length + '">' + markup + '</text>';
}

function primaryHeadline(
  value: string,
  x: number,
  y: number,
  canvasWidth: number,
  anchor: "start" | "middle" | "end" = "start",
  fill = "#F4F6F7",
  fontFamily = "Arial,sans-serif",
): string {
  const maxWidth = Math.round(canvasWidth * .78);
  let size = clamp(Math.round(canvasWidth * .056), 36, 64);
  const words = value.trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
  const measure = (line: string) => Array.from(line).reduce((sum, character) => {
    const widths: Record<string, number> = {
      A:.667,B:.667,C:.722,D:.722,E:.611,F:.556,G:.778,H:.722,I:.278,J:.5,K:.667,L:.556,M:.833,
      N:.722,O:.778,P:.611,Q:.778,R:.667,S:.611,T:.611,U:.722,V:.667,W:.944,X:.667,Y:.667,Z:.611,
      a:.556,b:.611,c:.5,d:.611,e:.556,f:.333,g:.611,h:.611,i:.278,j:.278,k:.556,l:.278,m:.889,
      n:.611,o:.611,p:.611,q:.611,r:.389,s:.5,t:.333,u:.611,v:.556,w:.778,x:.556,y:.556,z:.5,
    };
    return sum + (widths[character] ?? .58) * size;
  }, 0);
  const buildLines = () => {
    const lines: string[] = [];
    let current = "";
    for (const word of words) {
      const candidate = current ? current + " " + word : word;
      if (current && measure(candidate) > maxWidth) {
        lines.push(current);
        current = word;
      } else current = candidate;
    }
    if (current) lines.push(current);
    return lines;
  };
  let lines = buildLines();
  while (lines.length > 2 && size > 24) {
    size -= 2;
    lines = buildLines();
  }

  const lineHeight = Math.round(size * 1.12);
  const tspans = lines.slice(0, 2).map((line, index) =>
    '<tspan x="' + x + '" dy="' + (index === 0 ? 0 : lineHeight) + '" textLength="' +
    Math.min(maxWidth, Math.max(1, measure(line))).toFixed(1) + '" lengthAdjust="spacingAndGlyphs">' +
    escapeXml(line) + "</tspan>",
  ).join("");

  return '<text x="' + x + '" y="' + y + '" fill="' + fill + '" font-family="' + fontFamily + '" ' +
    'font-size="' + size + '" font-weight="750" text-anchor="' + anchor + '" letter-spacing="-.8">' +
    tspans + "</text>";
}

function createKineticVisual(
  scene: RenderScene,
  width: number,
  height: number,
  localFrame: number,
  fps: number,
  templateId: VisualTemplateId,
): string {
  return '<g id="visual-kinetic-typography" data-template="' + templateId + '">' +
    createTemplateTitle(templateId, scene.headline, scene.body, width, height, localFrame, fps, scene.visualDirection ?? "") +
    createTemplateDivider(templateId, width, height, localFrame, fps) + "</g>";
}


function hexagonPolygonPoints(cx: number, cy: number, radius: number): string {
  return Array.from({ length: 6 }, (_, index) => {
    const angle = Math.PI / 3 * index - Math.PI / 6;
    return (cx + Math.cos(angle) * radius).toFixed(1) + "," +
      (cy + Math.sin(angle) * radius).toFixed(1);
  }).join(" ");
}

function createLiveHeatmapInterface(scene: RenderScene, width: number, height: number, localFrame: number, fps: number, templateId: VisualTemplateId): string {
  const theme = getVisualTemplate(templateId);
  const subject = [scene.headline, scene.body, scene.narration, scene.visualDirection].filter(Boolean).join(" ").toLowerCase();
  const stadiumFocus = /stadium|concert|venue|crowd/.test(subject);
  const mapX = Math.round(width * .075);
  const mapY = Math.round(height * .405);
  const mapWidth = Math.round(width * .85);
  const mapHeight = Math.round(height * .285);
  const radius = Math.max(18, Math.round(Math.min(width * .045, height * .027)));
  const centers: Array<{ x: number; y: number; index: number }> = [];
  const cells = Array.from({ length: 36 }, (_, index) => {
    const row = Math.floor(index / 9);
    const column = index % 9;
    const cx = mapX + mapWidth * .07 + column * radius * 1.9 + (row % 2 ? radius * .9 : 0);
    const cy = mapY + mapHeight * .17 + row * radius * 1.52;
    centers.push({ x: cx, y: cy, index });
    const heat = (index * 7 % 11) / 10;
    const lowSupply = stadiumFocus && [19, 20, 28, 29].includes(index);
    const fill = lowSupply ? theme.accentWarm : heat > .58 ? theme.accent : theme.accentAlt;
    const opacity = lowSupply ? .14 : .10 + heat * .18;
    return '<polygon points="' + hexagonPolygonPoints(cx, cy, radius) + '" fill="' + fill +
      '" fill-opacity="' + opacity.toFixed(3) + '" stroke="' + theme.muted +
      '" stroke-opacity=".45" stroke-width="2"/>';
  }).join("");
  const roads = [
    'M' + (mapX + 10) + ' ' + (mapY + mapHeight * .35) + ' C' + (mapX + mapWidth * .3) + ' ' + (mapY + mapHeight * .18) + ' ' + (mapX + mapWidth * .65) + ' ' + (mapY + mapHeight * .48) + ' ' + (mapX + mapWidth - 8) + ' ' + (mapY + mapHeight * .28),
    'M' + (mapX + 5) + ' ' + (mapY + mapHeight * .77) + ' C' + (mapX + mapWidth * .3) + ' ' + (mapY + mapHeight * .62) + ' ' + (mapX + mapWidth * .62) + ' ' + (mapY + mapHeight * .88) + ' ' + (mapX + mapWidth - 10) + ' ' + (mapY + mapHeight * .68),
    'M' + (mapX + mapWidth * .35) + ' ' + (mapY + 6) + ' C' + (mapX + mapWidth * .28) + ' ' + (mapY + mapHeight * .4) + ' ' + (mapX + mapWidth * .43) + ' ' + (mapY + mapHeight * .64) + ' ' + (mapX + mapWidth * .34) + ' ' + (mapY + mapHeight - 6),
  ].map((path) => '<path d="' + path + '" fill="none" stroke="#FFFFFF" stroke-opacity=".9" stroke-width="5" stroke-linecap="round"/>').join("");
  const time = localFrame / Math.max(1, fps);
  const driverDots = Array.from({ length: 13 }, (_, index) => {
    const cell = centers[(index * 5 + 3) % centers.length]!;
    if (stadiumFocus && [19, 20, 28, 29].includes(cell.index)) return "";
    const angle = time * (index % 2 === 0 ? .55 : -.42) + index;
    const x = cell.x + Math.cos(angle) * radius * .23;
    const y = cell.y + Math.sin(angle) * radius * .2;
    const pulse = .5 + .5 * Math.sin(time * 2.2 + index);
    return '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (radius * (.18 + pulse * .055)).toFixed(1) +
      '" fill="' + theme.accent + '" stroke="#FFFFFF" stroke-width="2"/>' +
      '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (radius * (.36 + pulse * .11)).toFixed(1) +
      '" fill="none" stroke="' + theme.accent + '" stroke-opacity="' + (.14 + pulse * .18).toFixed(2) + '" stroke-width="2"/>';
  }).join("");
  const stadiumTag = stadiumFocus
    ? '<rect x="' + (mapX + mapWidth * .53) + '" y="' + (mapY + mapHeight * .78) + '" width="' + (mapWidth * .34) +
      '" height="34" rx="17" fill="' + theme.accentWarm + '" fill-opacity=".16" stroke="' + theme.accentWarm + '"/>' +
      text(mapX + mapWidth * .70, mapY + mapHeight * .78 + 23, "STADIUM / LOW SUPPLY", { fill: theme.text, size: 14, weight: 800, anchor: "middle", spacing: 1.2 })
    : "";
  const timeLabel = text(mapX + 20, mapY + mapHeight + 36, "LIVE GPS PINGS", { fill: theme.muted, size: 14, weight: 700, spacing: 1.5 });
  const legend = '<circle cx="' + (mapX + mapWidth * .63) + '" cy="' + (mapY + mapHeight + 31) + '" r="7" fill="' + theme.accentWarm + '"/>' +
    text(mapX + mapWidth * .63 + 15, mapY + mapHeight + 36, "FEWER", { fill: theme.muted, size: 13, weight: 700, spacing: 1 }) +
    '<circle cx="' + (mapX + mapWidth * .80) + '" cy="' + (mapY + mapHeight + 31) + '" r="7" fill="' + theme.accent + '"/>' +
    text(mapX + mapWidth * .80 + 15, mapY + mapHeight + 36, "MORE", { fill: theme.muted, size: 13, weight: 700, spacing: 1 });
  return '<g id="live-heatmap-map" data-map-mode="' + (stadiumFocus ? "stadium-scarcity" : "driver-supply") + '">' +
    primaryHeadline(scene.headline, width * .5, Math.round(height * .30), width, "middle", theme.text, theme.fontFamily) +
    wrappedTextBlock(scene.body ?? "Driver locations resolve into live H3 cell supply.", width * .5, Math.round(height * .365), width * .78, 18, theme.muted, "middle", theme.fontFamily, 2) +
    '<rect x="' + mapX + '" y="' + mapY + '" width="' + mapWidth + '" height="' + mapHeight + '" rx="28" fill="' + theme.surface +
      '" stroke="' + theme.muted + '" stroke-opacity=".6" stroke-width="2"/>' +
    roads + cells + driverDots + stadiumTag + timeLabel + legend + '</g>';
}

function createLiveHeatmapFlowVisual(scene: RenderScene, width: number, height: number, localFrame: number, fps: number, templateId: VisualTemplateId): string {
  const theme = getVisualTemplate(templateId);
  const subject = [scene.headline, scene.body, scene.narration, scene.visualDirection].filter(Boolean).join(" ").toLowerCase();
  let stages: string[];
  if (/same cell|duplicate|red light|stationary|last cell|repeat|idempotent/.test(subject)) {
    stages = ["DRIVER ID", "LAST KNOWN CELL", "SAME CELL", "COUNT UNCHANGED"];
  } else if (/expiry|expire|expired|offline|network|30\s*(s|sec|second)|ttl|heartbeat/.test(subject)) {
    stages = ["DRIVER HEARTBEAT", "30s TTL", "EXPIRE DRIVER", "REMOVE FROM COUNT"];
  } else if (/old cell|new cell|moves?|moved|increment|decrement/.test(subject)) {
    stages = ["OLD CELL", "COUNT −1", "NEW CELL", "COUNT +1"];
  } else if (/kafka|queue|spike|surge|10\s*x|10x|gps update|driver app/.test(subject)) {
    stages = ["DRIVER APP", "KAFKA QUEUE", "H3 HEX CELL", "REDIS COUNTER"];
  } else if (/redis|counter|ram|in-memory/.test(subject)) {
    stages = ["GPS UPDATE", "OLD CELL −1", "NEW CELL +1", "REDIS / RAM"];
  } else if (/shard|partition|city server|database/.test(subject)) {
    stages = ["CITY REGION A", "SHARD / SERVER 01", "CITY REGION B", "SHARD / SERVER 02"];
  } else if (/h3|hexagon|neighbou?r|latitude|longitude|grid|cell/.test(subject)) {
    stages = ["LATITUDE + LONGITUDE", "MAP TO H3", "ONE HEX CELL", "SIX NEIGHBOURS"];
  } else {
    stages = ["DRIVER APP", "KAFKA QUEUE", "H3 HEX CELL", "REDIS COUNTER"];
  }
  const firstY = Math.round(height * .425);
  const boxHeight = Math.round(height * .052);
  const gap = Math.round(height * .026);
  const boxX = Math.round(width * .13);
  const boxWidth = Math.round(width * .74);
  const time = localFrame / Math.max(1, fps);
  const pathLength = boxHeight + gap;
  const segment = ((time * .58) % 1) * (stages.length - 1);
  const activeIndex = Math.min(stages.length - 1, Math.floor(segment + .18));
  const nodes = stages.map((label, index) => {
    const y = firstY + index * pathLength;
    const active = index === activeIndex;
    const fill = active ? theme.accent : theme.surfaceAlt;
    const opacity = active ? .16 : .92;
    const node = '<rect x="' + boxX + '" y="' + y + '" width="' + boxWidth + '" height="' + boxHeight +
      '" rx="18" fill="' + fill + '" fill-opacity="' + opacity + '" stroke="' + (active ? theme.accent : theme.muted) +
      '" stroke-opacity="' + (active ? ".95" : ".42") + '" stroke-width="' + (active ? "3" : "1.5") + '"/>';
    return node +
      text(boxX + 28, y + boxHeight * .64, "0" + (index + 1), { fill: theme.accent, size: 16, weight: 800, spacing: 1 }) +
      text(width * .5, y + boxHeight * .64, label, { fill: theme.text, size: Math.round(width * .025), weight: 800, anchor: "middle", spacing: 1.1 });
  }).join("");
  const centerX = Math.round(width * .5);
  const lineTop = firstY + boxHeight;
  const lineBottom = firstY + (stages.length - 1) * pathLength;
  const movingY = firstY + boxHeight + segment * pathLength;
  const connectors = '<path d="M' + centerX + ' ' + lineTop + ' V' + lineBottom + '" stroke="' + theme.accentAlt +
    '" stroke-width="4" stroke-opacity=".35" stroke-dasharray="8 12"/>' +
    '<circle cx="' + centerX + '" cy="' + movingY.toFixed(1) + '" r="9" fill="' + theme.accentWarm +
    '" stroke="#FFFFFF" stroke-width="3"/>';
  return '<g id="live-heatmap-flow" data-active-stage="' + activeIndex + '">' +
    primaryHeadline(scene.headline, width * .5, Math.round(height * .295), width, "middle", theme.text, theme.fontFamily) +
    wrappedTextBlock(scene.body ?? "Each update is processed once and reflected in its cell counter.", width * .5, Math.round(height * .36), width * .78, 18, theme.muted, "middle", theme.fontFamily, 2) +
    connectors + nodes +
    text(width * .5, Math.round(height * .735), "EVENT → CELL → COUNTER", { fill: theme.muted, size: 16, weight: 700, anchor: "middle", spacing: 2.4 }) +
    "</g>";
}

function createLiveHeatmapObject(scene: RenderScene, width: number, height: number, localFrame: number, fps: number, templateId: VisualTemplateId): string {
  const theme = getVisualTemplate(templateId);
  const subject = [scene.headline, scene.body, scene.narration].filter(Boolean).join(" ").toLowerCase();
  const cx = width * .5;
  const cy = height * .545;
  const radius = Math.max(34, Math.round(width * .078));
  const ring = radius * 1.76;
  const time = localFrame / Math.max(1, fps);
  const cells = Array.from({ length: 7 }, (_, index) => {
    const angle = index === 0 ? 0 : (index - 1) * Math.PI / 3 - Math.PI / 2;
    const centerX = index === 0 ? cx : cx + Math.cos(angle) * ring;
    const centerY = index === 0 ? cy : cy + Math.sin(angle) * ring;
    const active = index === 0 || index - 1 === Math.floor(time * .7) % 6;
    const fill = index === 0 ? theme.accent : index % 2 === 0 ? theme.accentAlt : theme.surfaceAlt;
    const opacity = index === 0 ? .20 : active ? .25 : .9;
    const polygon = '<polygon points="' + hexagonPolygonPoints(centerX, centerY, radius) + '" fill="' + fill +
      '" fill-opacity="' + opacity + '" stroke="' + (active ? theme.accent : theme.muted) +
      '" stroke-opacity="' + (active ? ".95" : ".65") + '" stroke-width="' + (active ? "4" : "2") + '"/>';
    const ping = index > 0 && active
      ? '<circle cx="' + centerX.toFixed(1) + '" cy="' + centerY.toFixed(1) + '" r="' + (radius * (.18 + .04 * Math.sin(time * 2))).toFixed(1) + '" fill="' + theme.accentWarm + '"/>'
      : "";
    return polygon + ping;
  }).join("");
  const body = scene.body ?? (subject.includes("six") ? "One H3 cell has six equally spaced neighbours." : "A driver location maps into one H3 hexagon.");
  return '<g id="live-heatmap-h3" data-neighbour-count="6">' +
    primaryHeadline(scene.headline, width * .5, Math.round(height * .30), width, "middle", theme.text, theme.fontFamily) +
    '<circle cx="' + cx + '" cy="' + cy + '" r="' + (ring + radius * 1.25) + '" fill="none" stroke="' + theme.accentAlt + '" stroke-opacity=".28" stroke-width="2" stroke-dasharray="6 12"/>' +
    cells +
    text(cx, cy + 8, "H3", { fill: theme.text, size: 36, weight: 900, anchor: "middle", spacing: 1 }) +
    text(cx, Math.round(height * .735), "1 CELL  /  6 EQUIDISTANT NEIGHBOURS", { fill: theme.muted, size: 15, weight: 800, anchor: "middle", spacing: 1.6 }) +
    wrappedTextBlock(body, cx, Math.round(height * .775), width * .78, 17, theme.muted, "middle", theme.fontFamily, 2) +
    "</g>";
}

function createInterfaceVisual(scene: RenderScene, width: number, height: number, localFrame: number, fps: number, templateId: VisualTemplateId): string {
  if (templateId === "LIVE_HEATMAP") return createLiveHeatmapInterface(scene, width, height, localFrame, fps, templateId);
  const theme = getVisualTemplate(templateId);
  const accent = scene.accentColor ?? theme.accent;
  const x = Math.round(width * 0.09);
  const y = Math.round(height * 0.40);
  const w = Math.round(width * 0.82);
  const h = Math.round(height * 0.20);
  const activeRow = Math.floor(localFrame / Math.max(1, Math.round(fps * 0.45))) % 4;
  const body = scene.body ? scene.body.toUpperCase() : "SYSTEM OVERVIEW";
  const rows = [0, 1, 2, 3].map((row) => {
    const rowY = y + Math.round(h * 0.31) + row * Math.round(h * 0.135);
    const barWidth = Math.round(w * (0.32 + (((row + 2) * 17) % 35) / 100));
    const active = row === activeRow;
    return '<rect x="' + (x + 32) + '" y="' + (rowY - 24) + '" width="' + (w - 64) +
      '" height="38" rx="8" fill="' + (active ? accent : theme.surfaceAlt) + '" fill-opacity="' +
      (active ? ".16" : "1") + '" stroke="' + (active ? accent : theme.muted) + '" stroke-opacity="' +
      (active ? ".8" : ".4") + '"/>' +
      '<circle cx="' + (x + 56) + '" cy="' + (rowY - 5) + '" r="6" fill="' + (active ? accent : "#65717e") + '"/>' +
      '<rect x="' + (x + 78) + '" y="' + (rowY - 11) + '" width="' + barWidth +
      '" height="12" rx="6" fill="' + (active ? "#e3eaf1" : "#84909d") + '" fill-opacity="' +
      (active ? ".95" : ".55") + '"/>';
  }).join("");

  return '<g id="visual-animated-interface" data-active-row="' + activeRow + '">' +
    primaryHeadline(scene.headline, width / 2, Math.round(height * 0.31), width, "middle", theme.text, theme.fontFamily) +
    '<text x="' + x + '" y="' + (y - 26) + '" fill="' + accent +
    '" font-family="' + theme.fontFamily + '" font-size="17" letter-spacing="4">LIVE SYSTEM / INTERFACE</text>' +
    '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h +
    '" rx="18" fill="' + theme.surface + '" stroke="' + theme.muted + '" stroke-opacity=".7" stroke-width="2"/>' +
    '<path d="M' + x + " " + (y + 54) + " H" + (x + w) + '" stroke="#303a46"/>' +
    '<circle cx="' + (x + 30) + '" cy="' + (y + 28) + '" r="6" fill="#b9c4cf"/>' +
    '<circle cx="' + (x + 52) + '" cy="' + (y + 28) + '" r="6" fill="#65717e"/>' +
    '<circle cx="' + (x + 74) + '" cy="' + (y + 28) + '" r="6" fill="#65717e"/>' +
    text(x + 104, y + 36, "SYSTEM STATUS", { size: 17, weight: 700, spacing: 1.5 }) +
    text(x + 32, y + 104, escapeXml(body), { fill: theme.muted, size: 15, spacing: 2 }) +
    rows +
    '<rect x="' + (x + 32) + '" y="' + (y + h - 32) + '" width="' + Math.round((w - 64) * ((activeRow + 1) / 4)) +
    '" height="4" rx="2" fill="' + accent + '"/></g>';
}

function createDataGraphVisual(
  scene: RenderScene,
  width: number,
  height: number,
  localFrame: number,
  fps: number,
  templateId: VisualTemplateId,
  presetId: string,
): string {
  const theme = getVisualTemplate(templateId);
  const accent = scene.accentColor ?? theme.accent;
  const progress = 1 - Math.pow(1 - clamp(localFrame / Math.max(1, fps * .62), 0, 1), 3);
  const title = primaryHeadline(scene.headline, width / 2, Math.round(height * .32), width, "middle", theme.text, theme.fontFamily);
  const label = text(width / 2, Math.round(height * .39), "ILLUSTRATIVE VISUAL / NO INVENTED METRICS", { fill: theme.muted, size: Math.round(width * .017), anchor: "middle", spacing: 2 });
  if (presetId === "metric-ring") {
    const cx = width / 2;
    const cy = Math.round(height * .57);
    const radius = Math.round(width * .13);
    const circumference = Math.PI * 2 * radius;
    const progressValue = .72;
    return '<g id="visual-metric-ring" data-visual-preset="metric-ring">' + title + label +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + radius + '" fill="none" stroke="' + theme.surfaceAlt + '" stroke-width="28"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + radius + '" fill="none" stroke="' + accent + '" stroke-width="28" stroke-linecap="round" stroke-dasharray="' + (circumference * progressValue * progress).toFixed(1) + ' ' + circumference.toFixed(1) + '" transform="rotate(-90 ' + cx + ' ' + cy + ')"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + Math.round(radius * .62) + '" fill="' + theme.surface + '"/>' +
      '<path d="M' + (cx - radius * .35) + ' ' + cy + ' H' + (cx + radius * .35) + '" stroke="' + theme.accentAlt + '" stroke-width="5" stroke-linecap="round"/>' +
      text(cx, cy + radius * 1.55, "SIGNAL / ACTIVE", { fill: theme.muted, size: 16, anchor: "middle", spacing: 3 }) + "</g>";
  }
  if (presetId === "signal-wave") {
    const left = width * .14;
    const graphWidth = width * .72;
    const centerY = height * .58;
    const points = Array.from({ length: 44 }, (_, index) => {
      const t = index / 43;
      const y = centerY + Math.sin(t * Math.PI * 5 + localFrame / fps * 2.7) * height * (.025 + .012 * Math.sin(t * Math.PI));
      return { x: left + t * graphWidth, y };
    });
    const pathData = points.map((point, index) => (index === 0 ? "M" : "L") + point.x.toFixed(1) + " " + point.y.toFixed(1)).join(" ");
    const active = points[Math.min(points.length - 1, Math.floor((localFrame / fps * .45 % 1) * (points.length - 1)))]!;
    return '<g id="visual-signal-chart" data-visual-preset="signal-wave">' + title + label +
      [0,1,2,3].map((index) => '<path d="M' + left + ' ' + (height * (.46 + index * .08)) + ' H' + (left + graphWidth) + '" stroke="' + theme.muted + '" stroke-opacity=".18" stroke-dasharray="4 10"/>').join("") +
      '<path d="' + pathData + '" fill="none" stroke="' + accent + '" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="' + pathData + '" fill="none" stroke="' + theme.text + '" stroke-width="2" stroke-dasharray="4 16" opacity=".8"/>' +
      '<circle cx="' + active.x.toFixed(1) + '" cy="' + active.y.toFixed(1) + '" r="12" fill="' + theme.accentWarm + '"/>' +
      '<circle cx="' + active.x.toFixed(1) + '" cy="' + active.y.toFixed(1) + '" r="25" fill="none" stroke="' + theme.accentWarm + '" stroke-opacity=".5" stroke-width="3"/></g>';
  }

  const baseline = Math.round(height * .66);
  const graphTop = Math.round(height * .47);
  const chartX = Math.round(width * .17);
  const chartWidth = Math.round(width * .66);
  const values = [.38, .62, .49, .78, .57];
  const gap = chartWidth / values.length;
  const bars = values.map((value, index) => {
    const delay = index * Math.round(fps * .08);
    const reveal = 1 - Math.pow(1 - clamp((localFrame - delay) / Math.max(1, fps * .45), 0, 1), 3);
    const barWidth = gap * .48;
    const barHeight = (baseline - graphTop) * value * reveal;
    const x = chartX + gap * index + (gap - barWidth) / 2;
    const y = baseline - barHeight;
    return '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + barWidth.toFixed(1) + '" height="' + barHeight.toFixed(1) + '" rx="' + Math.round(barWidth * .15) + '" fill="' + (index === 4 ? theme.accentWarm : index === 2 ? theme.accentAlt : accent) + '" opacity=".94"/>' +
      '<circle cx="' + (x + barWidth / 2).toFixed(1) + '" cy="' + y.toFixed(1) + '" r="5" fill="' + theme.text + '"/>' +
      text(x + barWidth / 2, baseline + 28, "0" + (index + 1), { fill: theme.muted, size: 14, anchor: "middle", spacing: 1 });
  }).join("");
  const markerX = chartX + chartWidth * ((localFrame / fps * .16) % 1);
  return '<g id="visual-data-chart" data-visual-preset="data-bars">' + title + label +
    [0,1,2].map((index) => '<path d="M' + chartX + ' ' + (graphTop + index * (baseline - graphTop) / 2) + ' H' + (chartX + chartWidth) + '" stroke="' + theme.muted + '" stroke-opacity=".18" stroke-dasharray="4 9"/>').join("") +
    bars +
    '<path d="M' + markerX.toFixed(1) + ' ' + graphTop + ' V' + (baseline + 8) + '" stroke="' + theme.text + '" stroke-width="2" stroke-dasharray="4 8" opacity=".45"/></g>';
}

function createDiagramVisual(scene: RenderScene, width: number, height: number, localFrame: number, fps: number, templateId: VisualTemplateId): string {
  if (templateId === "LIVE_HEATMAP") return createLiveHeatmapFlowVisual(scene, width, height, localFrame, fps, templateId);
  const theme = getVisualTemplate(templateId);
  const accent = scene.accentColor ?? theme.accent;
  const presetId = /ASSET_PRESET:\s*([a-z-]+)/i.exec(scene.visualDirection ?? "")?.[1]?.toLowerCase() ?? "";
  if (presetId === "data-bars" || presetId === "metric-ring" || presetId === "signal-wave") {
    return createDataGraphVisual(scene, width, height, localFrame, fps, templateId, presetId);
  }
  const centerY = Math.round(height * 0.56);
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
    const fill = active ? accent : theme.surfaceAlt;
    return '<rect x="' + (cx - nodeHalfWidth) + '" y="' + (centerY - 42) +
      '" width="' + (nodeHalfWidth * 2) + '" height="84" rx="14" fill="' + fill + '" fill-opacity="' +
      (active ? ".22" : "1") + '" stroke="' + (active ? accent : "#536170") +
      '" stroke-width="' + (active ? "3" : "1.5") + '"/>' +
      '<circle cx="' + cx + '" cy="' + (centerY - 13) + '" r="5" fill="' + (active ? accent : theme.muted) + '"/>' +
      text(cx, centerY + 20, label, { fill: theme.text, size: nodeLabelSize, weight: 700, anchor: "middle", spacing: 1 });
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
  const body = scene.body ?? "A step-by-step system flow";

  return '<g id="visual-diagram" data-active-node="' + activeNode + '">' +
    text(width / 2, Math.round(height * 0.27), "SYSTEM FLOW / " + String(activeNode + 1).padStart(2, "0") + " OF 04", { fill: accent, size: 19, anchor: "middle", spacing: 4 }) +
    primaryHeadline(scene.headline, width / 2, Math.round(height * 0.35), width, "middle", theme.text, theme.fontFamily) +
    wrappedTextBlock(body, width / 2, Math.round(height * 0.445), width * 0.78, 20, theme.muted, "middle", theme.fontFamily, 2) +
    connectors + nodes +
    text(width / 2, Math.round(height * 0.66), "CONNECTED / VERIFIED / CONTROLLED", { fill: theme.muted, size: 15, anchor: "middle", spacing: 3 }) +
    "</g>";
}

function createObjectVisual(scene: RenderScene, width: number, height: number, localFrame: number, fps: number, templateId: VisualTemplateId): string {
  if (templateId === "LIVE_HEATMAP") return createLiveHeatmapObject(scene, width, height, localFrame, fps, templateId);
  const theme = getVisualTemplate(templateId);
  const accent = scene.accentColor ?? theme.accent;
  const cx = Math.round(width * 0.5);
  const cy = Math.round(height * 0.405);
  const radius = Math.round(Math.min(width, height) * 0.14);
  const angle = ((localFrame / Math.max(1, fps * 5)) * 360).toFixed(2);
  const drift = Math.sin((localFrame / Math.max(1, fps)) * 1.7) * 18;
  const body = scene.body ?? "OBJECT / MOTION STUDY";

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
    '<polygon points="' + hexagon + '" fill="' + theme.surface + '" stroke="' + accent + '" stroke-width="4"/>' +
    '<path d="M' + cx + " " + (cy - radius) + " V" + (cy + radius) +
    " M" + (cx - radius * 0.86) + " " + (cy - radius * 0.5) + " L" +
    (cx + radius * 0.86) + " " + (cy + radius * 0.5) +
    " M" + (cx + radius * 0.86) + " " + (cy - radius * 0.5) + " L" +
    (cx - radius * 0.86) + " " + (cy + radius * 0.5) +
    '" fill="none" stroke="' + accent + '" stroke-opacity=".75" stroke-width="2"/>' +
    '<circle cx="' + cx + '" cy="' + cy + '" r="' + Math.round(radius * 0.19) + '" fill="' + accent + '"/>' +
    "</g></g>" +
    primaryHeadline(scene.headline, cx, Math.round(height * 0.52), width, "middle", theme.text, theme.fontFamily) +
    wrappedTextBlock(body, cx, Math.round(height * 0.635), width * 0.78, 18, theme.muted, "middle", theme.fontFamily, 2) +
    "</g>";
}

function createImageVisual(scene: RenderScene, width: number, height: number, templateId: VisualTemplateId): string {
  const theme = getVisualTemplate(templateId);
  const accent = scene.accentColor ?? theme.accent;
  return '<g id="visual-image-frame">' +
    text(80, Math.round(height * 0.24), "VISUAL / ASSET FRAME", { fill: accent, size: 18, spacing: 5 }) +
    primaryHeadline(scene.headline, 80, Math.round(height * 0.32), width, "start", theme.text, theme.fontFamily) +
    (scene.body ? wrappedTextBlock(scene.body, 80, Math.round(height * 0.445), width * 0.78, 20, theme.muted, "start", theme.fontFamily, 2) : "") +
    '<path d="M80 ' + Math.round(height * 0.51) + " H" + (width - 80) + '" stroke="' + accent + '" stroke-opacity=".7" stroke-width="3"/></g>';
}

function createVideoVisual(scene: RenderScene, width: number, height: number, templateId: VisualTemplateId): string {
  const theme = getVisualTemplate(templateId);
  const accent = scene.accentColor ?? theme.accent;
  const titleY = Math.round(height * 0.40);
  return '<g id="visual-video-overlay">' +
    '<rect x="56" y="' + Math.round(height * 0.26) + '" width="' + (width - 112) +
    '" height="' + Math.round(height * 0.34) + '" rx="20" fill="' + theme.surface + '" fill-opacity=".90"/>' +
    text(88, Math.round(height * 0.32), "SOURCE FOOTAGE", { fill: accent, size: 17, spacing: 4 }) +
    primaryHeadline(scene.headline, 88, titleY, width, "start", theme.text, theme.fontFamily) +
    (scene.body ? wrappedTextBlock(scene.body, 88, Math.round(height * 0.515), width * 0.76, 19, theme.muted, "start", theme.fontFamily, 2) : "") +
    "</g>";
}


function createCaptionVisual(scene: RenderScene, width: number, height: number, localFrame: number, fps: number, templateId: VisualTemplateId): string {
  return createKineticNarration(scene, width, height, localFrame, fps, templateId);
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


function applySceneMaskReveal(
  scene: RenderScene,
  visualMarkup: string,
  width: number,
  height: number,
  localFrame: number,
  fps: number,
): string {
  const mode = /MASK_REVEAL:\s*(CIRCLE|DIAGONAL|SPLIT|STRIPES)/i.exec(scene.visualDirection ?? "")?.[1]?.toUpperCase() ?? "NONE";
  if (mode === "NONE") return visualMarkup;

  const durationFrames = Math.max(1, Math.round(fps * .62));
  if (localFrame >= durationFrames) return visualMarkup;
  const rawProgress = clamp(localFrame / durationFrames, 0, 1);
  const progress = 1 - Math.pow(1 - rawProgress, 3);
  let maskShape = "";

  if (mode === "CIRCLE") {
    const radius = Math.hypot(width, height) * .5 * progress;
    maskShape = '<circle cx="' + (width / 2) + '" cy="' + (height / 2) + '" r="' + radius.toFixed(1) + '"/>';
  } else if (mode === "DIAGONAL") {
    const topEdge = -width * .18 + width * 1.36 * progress;
    const bottomEdge = topEdge + width * .18;
    maskShape = '<polygon points="0,0 ' + topEdge.toFixed(1) + ',0 ' +
      bottomEdge.toFixed(1) + ',' + height + ' 0,' + height + '"/>';
  } else if (mode === "SPLIT") {
    const revealWidth = width * progress;
    maskShape = '<rect x="' + ((width - revealWidth) / 2).toFixed(1) + '" y="0" width="' +
      revealWidth.toFixed(1) + '" height="' + height + '"/>';
  } else if (mode === "STRIPES") {
    const stripeCount = 12;
    const stripeWidth = width / stripeCount;
    maskShape = Array.from({ length: stripeCount }, (_, index) => {
      const delay = index / stripeCount * .58;
      const stripeProgress = clamp((rawProgress * 1.58 - delay) / .92, 0, 1);
      const reveal = 1 - Math.pow(1 - stripeProgress, 3);
      return '<rect x="' + (index * stripeWidth).toFixed(1) + '" y="0" width="' +
        (stripeWidth * reveal).toFixed(1) + '" height="' + height + '"/>';
    }).join("");
  }

  return '<defs><clipPath id="scene-entry-mask" clipPathUnits="userSpaceOnUse">' + maskShape + '</clipPath></defs>' +
    '<g id="scene-mask-reveal" data-mask-reveal="' + mode + '" clip-path="url(#scene-entry-mask)">' +
    visualMarkup + "</g>";
}

export function createFrameSvg(manifest: RenderManifest, frame: number, hasBackgroundImage = false): string {
  const active = getActiveScene(manifest, frame);
  const { scene, sceneIndex, localFrame } = active;
  const { width, height, fps } = manifest;
  const templateId = manifest.visualTemplate ?? "NOIR_EDITORIAL";
  const theme = getVisualTemplate(templateId);
  const accent = !scene.accentColor || scene.accentColor.toLowerCase() === "#75c6b5"
    ? theme.accent
    : scene.accentColor;
  const themedScene: RenderScene = { ...scene, accentColor: accent };

  let visual = "";
  switch (themedScene.visualType) {
    case "ANIMATED_INTERFACE":
      visual = createInterfaceVisual(themedScene, width, height, localFrame, fps, templateId);
      break;
    case "DIAGRAM":
      visual = createDiagramVisual(themedScene, width, height, localFrame, fps, templateId);
      break;
    case "OBJECT_ANIMATION":
      visual = createObjectVisual(themedScene, width, height, localFrame, fps, templateId);
      break;
    case "IMAGE":
      visual = createImageVisual(themedScene, width, height, templateId);
      break;
    case "VIDEO":
      visual = hasBackgroundImage
        ? createVideoVisual(themedScene, width, height, templateId)
        : '<g id="visual-video-placeholder">' +
          text(80, Math.round(height * 0.43), "VIDEO SOURCE REQUIRED", { fill: accent, size: 20, spacing: 5 }) +
          primaryHeadline(themedScene.headline, 80, Math.round(height * 0.53), width, "start", theme.text, theme.fontFamily) +
          text(80, Math.round(height * 0.60), "Select a video clip from the project media library.", { fill: theme.muted, size: 22 }) +
          "</g>";
      break;
    default:
      visual = createKineticVisual(themedScene, width, height, localFrame, fps, templateId);
  }

  const backdrop = createTemplateBackground(templateId, width, height, localFrame, fps, sceneIndex, hasBackgroundImage);
  const presenter = themedScene.visualType === "KINETIC_TYPOGRAPHY" &&
    /PRESENTER_MODE:\s*ANIME_HOST/i.test(themedScene.visualDirection ?? "") &&
    themedScene.narration?.trim()
    ? createPresenterCharacter(width, height, localFrame, fps, themedScene)
    : "";
  const motionBed = themedScene.visualType === "KINETIC_TYPOGRAPHY" && !presenter
    ? createMotionGraphicsBed(themedScene, width, height, localFrame, fps, templateId)
    : "";
  const particleField = createParticleField(themedScene, width, height, localFrame, fps, templateId);
  const topicIcon = themedScene.visualType === "KINETIC_TYPOGRAPHY" && !presenter
    ? createTopicIcon(themedScene, width, height, localFrame, fps, templateId)
    : "";
  const maskedVisual = applySceneMaskReveal(themedScene, visual + presenter, width, height, localFrame, fps);

  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height +
    '" viewBox="0 0 ' + width + " " + height + '">' +
    '<defs>' +
    '<filter id="template-glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="8" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter>' +
    '<linearGradient id="reel-base" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0%" stop-color="' + theme.background + '"/><stop offset="58%" stop-color="' + theme.surface + '"/><stop offset="100%" stop-color="' + theme.background + '"/>' +
    '</linearGradient>' +
    '<radialGradient id="reel-cyan-glow" cx="78%" cy="39%" r="62%">' +
    '<stop offset="0%" stop-color="' + theme.accent + '" stop-opacity=".24"/><stop offset="100%" stop-color="' + theme.background + '" stop-opacity="0"/>' +
    '</radialGradient>' +
    '<radialGradient id="reel-coral-glow" cx="12%" cy="66%" r="48%">' +
    '<stop offset="0%" stop-color="' + theme.accentAlt + '" stop-opacity=".12"/><stop offset="100%" stop-color="' + theme.background + '" stop-opacity="0"/>' +
    '</radialGradient>' +
    '</defs>' +
    backdrop +
    '<rect width="100%" height="100%" fill="url(#reel-cyan-glow)"/>' +
    '<rect width="100%" height="100%" fill="url(#reel-coral-glow)"/>' +
    particleField +
    motionBed +
    topicIcon +
    createBrandMark(width, height, theme.accent) +
    maskedVisual +
    createCaptionVisual(themedScene, width, height, localFrame, fps, templateId) +
    createSceneTransition(themedScene, width, height, localFrame, fps, templateId) +
    "</svg>";
}
