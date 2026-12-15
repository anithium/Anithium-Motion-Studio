import { z } from "zod";

export const visualTemplateIdSchema = z.enum([
  "NOIR_EDITORIAL",
  "NEON_CYBER",
  "PAPER_CUT",
  "DATA_LAB",
  "TERMINAL_GREEN",
  "CINEMA_STILL",
  "POP_BRUTALIST",
  "ORBITAL_3D",
  "MAGAZINE_COLLAGE",
  "MINIMAL_MONO",
]);

export type VisualTemplateId = z.infer<typeof visualTemplateIdSchema>;

export type VisualTemplateDefinition = {
  id: VisualTemplateId;
  name: string;
  description: string;
  direction: string;
  background: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  muted: string;
  accent: string;
  accentAlt: string;
  accentWarm: string;
  fontFamily: string;
  captionStyle: "pill" | "terminal" | "underline" | "cinema";
};

export const VISUAL_TEMPLATE_OPTIONS = [
  {
    id: "NOIR_EDITORIAL",
    name: "Noir Editorial",
    description: "High-contrast black-and-white art direction, oversized headlines and acid-yellow editorial rules.",
    direction: "Asymmetric Swiss editorial grid, huge left-aligned type, hard cuts, numbered side notes and thin yellow rules.",
    background: "#090A0C",
    surface: "#17191D",
    surfaceAlt: "#25282D",
    text: "#F7F6F1",
    muted: "#A7A9AA",
    accent: "#D9F247",
    accentAlt: "#F7F6F1",
    accentWarm: "#F28A54",
    fontFamily: "Arial,Helvetica,sans-serif",
    captionStyle: "underline",
  },
  {
    id: "NEON_CYBER",
    name: "Neon Cyber",
    description: "Electric cyan and magenta HUD graphics, dark grids, scan sweeps and luminous interface panels.",
    direction: "Full-screen cyber HUD, glowing frame corners, circuit grid, centred data readouts and energetic scan transitions.",
    background: "#060817",
    surface: "#10152B",
    surfaceAlt: "#1B2140",
    text: "#F3FAFF",
    muted: "#91A5C7",
    accent: "#00E5FF",
    accentAlt: "#FF3CAC",
    accentWarm: "#B7FF5A",
    fontFamily: "Arial,Helvetica,sans-serif",
    captionStyle: "pill",
  },
  {
    id: "PAPER_CUT",
    name: "Paper Cut",
    description: "Warm tactile paper, cobalt and vermilion blocks, cut-out shapes and print-inspired shadows.",
    direction: "Warm paper canvas, layered offset cards, cut-paper circles, imperfect geometry and bold print-shop typography.",
    background: "#F3EBDD",
    surface: "#FFF9EE",
    surfaceAlt: "#E5D8C5",
    text: "#211F1B",
    muted: "#71685F",
    accent: "#E84E3C",
    accentAlt: "#3157C8",
    accentWarm: "#E7AE37",
    fontFamily: "Georgia,serif",
    captionStyle: "pill",
  },
  {
    id: "DATA_LAB",
    name: "Data Lab",
    description: "Precision grid, technical charts, animated bars and signal-lime data highlights.",
    direction: "Analytical dashboard layout, subtle graph paper, chart axes, measured spacing, data labels and animated plotted paths.",
    background: "#101820",
    surface: "#182631",
    surfaceAlt: "#223541",
    text: "#E7F1F0",
    muted: "#9CB0B5",
    accent: "#B9F227",
    accentAlt: "#56D6C5",
    accentWarm: "#F0B86D",
    fontFamily: "Arial,Helvetica,sans-serif",
    captionStyle: "underline",
  },
  {
    id: "TERMINAL_GREEN",
    name: "Terminal Green",
    description: "Developer-console composition, monospace type, command prompts and live cursor animation.",
    direction: "A terminal window with shell prompts, syntax-highlighted tokens, blinking cursor, status indicators and code-like transitions.",
    background: "#06110B",
    surface: "#0B1B11",
    surfaceAlt: "#11281A",
    text: "#D7FFE3",
    muted: "#83B998",
    accent: "#65FF87",
    accentAlt: "#D5FF54",
    accentWarm: "#F4C95D",
    fontFamily: "monospace",
    captionStyle: "terminal",
  },
  {
    id: "CINEMA_STILL",
    name: "Cinema Still",
    description: "Image-first cinematic scenes, warm highlights, deep shadows, film framing and dramatic lower thirds.",
    direction: "Full-bleed photography, cinematic vignette, film-frame marks, restrained warm typography and slow reveal transitions.",
    background: "#100F0D",
    surface: "#1B1916",
    surfaceAlt: "#28231D",
    text: "#FFF1DC",
    muted: "#C0AD91",
    accent: "#E4A85D",
    accentAlt: "#F4E9D5",
    accentWarm: "#D96C45",
    fontFamily: "Georgia,serif",
    captionStyle: "cinema",
  },
  {
    id: "POP_BRUTALIST",
    name: "Pop Brutalist",
    description: "Cobalt, acid lime and hot orange, oversized type, chunky geometry and punchy kinetic movement.",
    direction: "Brutalist poster layout, oversized compressed headlines, thick offset blocks, starbursts and jump-cut animation.",
    background: "#2446E8",
    surface: "#1835C1",
    surfaceAlt: "#3158FF",
    text: "#FFF9E8",
    muted: "#C8D2FF",
    accent: "#D9FF39",
    accentAlt: "#FF674D",
    accentWarm: "#FFC247",
    fontFamily: "Arial Black,Arial,sans-serif",
    captionStyle: "pill",
  },
  {
    id: "ORBITAL_3D",
    name: "Orbital 3D",
    description: "Deep-violet space, dimensional spheres, orbit paths, lens-like gradients and slow parallax.",
    direction: "Dimensional orbital composition with layered ellipses, floating planets, radial light and deep-space negative space.",
    background: "#171329",
    surface: "#241E42",
    surfaceAlt: "#302857",
    text: "#F3F0FF",
    muted: "#B2A9D4",
    accent: "#A78BFA",
    accentAlt: "#70E6E0",
    accentWarm: "#FFB86B",
    fontFamily: "Arial,Helvetica,sans-serif",
    captionStyle: "pill",
  },
  {
    id: "MAGAZINE_COLLAGE",
    name: "Magazine Collage",
    description: "Editorial photo crops, overlapping headline strips, red accents, issue labels and layered paper panels.",
    direction: "Art-directed magazine spread with cropped image windows, diagonal headline strips, page numbers and bold editorial captions.",
    background: "#EFECE5",
    surface: "#FFFDF7",
    surfaceAlt: "#D8D3C8",
    text: "#171717",
    muted: "#68645E",
    accent: "#E63A35",
    accentAlt: "#2755A5",
    accentWarm: "#D8A638",
    fontFamily: "Arial,Helvetica,sans-serif",
    captionStyle: "underline",
  },
  {
    id: "MINIMAL_MONO",
    name: "Minimal Mono",
    description: "Quiet warm-grey canvas, restrained clay accents, serif typography, precise rules and generous whitespace.",
    direction: "Minimal modernist grid, large serif headline, hairline dividers, small labels and slow elegant motion.",
    background: "#E9E5DC",
    surface: "#F5F1E9",
    surfaceAlt: "#D8D1C5",
    text: "#252421",
    muted: "#77736B",
    accent: "#B66F52",
    accentAlt: "#4E6A66",
    accentWarm: "#C59B48",
    fontFamily: "Georgia,serif",
    captionStyle: "cinema",
  },
] as const satisfies readonly VisualTemplateDefinition[];

export function getVisualTemplate(id: VisualTemplateId): VisualTemplateDefinition {
  return VISUAL_TEMPLATE_OPTIONS.find((template) => template.id === id) ?? VISUAL_TEMPLATE_OPTIONS[0];
}
