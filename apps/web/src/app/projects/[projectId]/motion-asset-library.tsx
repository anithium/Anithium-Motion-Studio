"use client";

import { useMemo, useState } from "react";

export type MotionAssetPresetId =
  | "network-pulse"
  | "node-constellation"
  | "data-bars"
  | "signal-wave"
  | "orbit-rings"
  | "radar-sweep"
  | "shield-scan"
  | "terminal-window"
  | "flow-arrows"
  | "metric-ring"
  | "grid-reveal"
  | "geometric-stack";

type MotionAssetCategory = "Systems" | "Data" | "Geometry" | "Editorial";

type MotionAssetPreset = {
  id: MotionAssetPresetId;
  name: string;
  category: MotionAssetCategory;
  description: string;
  tags: string[];
};

const presets: MotionAssetPreset[] = [
  { id: "network-pulse", name: "Network pulse", category: "Systems", description: "Connected nodes with a moving signal packet.", tags: ["api", "security", "network", "systems"] },
  { id: "node-constellation", name: "Node constellation", category: "Systems", description: "Orbiting points and animated connections.", tags: ["ai", "agents", "network", "systems"] },
  { id: "shield-scan", name: "Shield scan", category: "Systems", description: "Security shield with a scanning beam.", tags: ["security", "cyber", "protection"] },
  { id: "terminal-window", name: "Terminal window", category: "Systems", description: "Minimal terminal panel with live activity lines.", tags: ["code", "developer", "api"] },
  { id: "data-bars", name: "Data bars", category: "Data", description: "Staggered bars with a moving data marker.", tags: ["analytics", "metrics", "chart"] },
  { id: "signal-wave", name: "Signal waveform", category: "Data", description: "A travelling waveform and pulse markers.", tags: ["audio", "signal", "ai"] },
  { id: "metric-ring", name: "Metric ring", category: "Data", description: "A circular progress indicator with a sweep.", tags: ["progress", "percentage", "metrics"] },
  { id: "radar-sweep", name: "Radar sweep", category: "Data", description: "Rotating radar sweep with target pings.", tags: ["detection", "monitoring", "security"] },
  { id: "orbit-rings", name: "Orbit rings", category: "Geometry", description: "Layered elliptical rings with a moving satellite.", tags: ["abstract", "technology", "space"] },
  { id: "geometric-stack", name: "Geometric stack", category: "Geometry", description: "Layered dimensional shapes that assemble.", tags: ["abstract", "layers", "3d"] },
  { id: "grid-reveal", name: "Grid reveal", category: "Geometry", description: "A masked grid that builds and lights up.", tags: ["grid", "background", "technology"] },
  { id: "flow-arrows", name: "Flow arrows", category: "Editorial", description: "Directional paths for processes and step-by-step stories.", tags: ["workflow", "process", "steps"] },
];

const categories = ["All", "Systems", "Data", "Geometry", "Editorial"] as const;
const assetSources = [
  {
    name: "Pexels",
    type: "Video + photo",
    href: "https://www.pexels.com/videos/",
    licenseHref: "https://www.pexels.com/license/",
    note: "Commercial use is allowed without attribution. Check identifiable people, logos and endorsement restrictions.",
  },
  {
    name: "Mixkit",
    type: "Video + music + SFX",
    href: "https://mixkit.co/",
    licenseHref: "https://mixkit.co/license/",
    note: "Use items marked Free License only for commercial reels. Restricted License items are not suitable for commercial projects.",
  },
  {
    name: "Pixabay",
    type: "Video + music + vectors",
    href: "https://pixabay.com/",
    licenseHref: "https://pixabay.com/service/license-summary/",
    note: "Commercial use is generally allowed in a larger creative work. Do not redistribute content standalone; check trademarks and releases.",
  },
  {
    name: "SVG Repo",
    type: "SVG icons + vectors",
    href: "https://www.svgrepo.com/",
    licenseHref: "https://www.svgrepo.com/page/licensing/",
    note: "Check the individual asset licence. Avoid CC BY-NC for commercial work and retain attribution where required.",
  },
  {
    name: "LottieFiles",
    type: "Vector animations",
    href: "https://lottiefiles.com/free-animations",
    licenseHref: "https://lottiefiles.com/page/license",
    note: "Free files use the Lottie Simple License. Direct Lottie JSON import is not supported yet; export a video/GIF before uploading.",
  },
] as const;


function AssetGlyph({ id }: { id: MotionAssetPresetId }) {
  const common = { fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  if (id === "network-pulse" || id === "node-constellation") {
    return <svg viewBox="0 0 120 76" aria-hidden="true"><g {...common} stroke="#75C6B5" strokeWidth="1.5"><path d="M18 49 42 19 76 30 101 13M18 49 63 61 101 13M42 19 63 61 76 30"/><circle cx="18" cy="49" r="4" fill="#75C6B5"/><circle cx="42" cy="19" r="4" fill="#F0B86D"/><circle cx="76" cy="30" r="4" fill="#75C6B5"/><circle cx="101" cy="13" r="4" fill="#F17D78"/><circle cx="63" cy="61" r="4" fill="#75C6B5"/></g></svg>;
  }
  if (id === "shield-scan") {
    return <svg viewBox="0 0 120 76" aria-hidden="true"><g {...common} stroke="#75C6B5" strokeWidth="2"><path d="M60 8 90 19V39Q88 58 60 68Q32 58 30 39V19Z"/><path d="M43 39 55 51 78 27" stroke="#F0B86D"/><path d="M35 33H85" stroke="#F17D78" strokeDasharray="4 4"/></g></svg>;
  }
  if (id === "terminal-window") {
    return <svg viewBox="0 0 120 76" aria-hidden="true"><g {...common}><rect x="12" y="10" width="96" height="56" rx="6" stroke="#547080" strokeWidth="1.5"/><path d="M12 24H108" stroke="#547080"/><circle cx="21" cy="17" r="2" fill="#F17D78"/><circle cx="29" cy="17" r="2" fill="#F0B86D"/><path d="m23 37 6 5-6 5M35 47H69M23 55H52" stroke="#75C6B5" strokeWidth="2"/></g></svg>;
  }
  if (id === "data-bars") {
    const heights = [22, 39, 30, 49, 35] as const;
    return <svg viewBox="0 0 120 76" aria-hidden="true"><g><path d="M12 62H108" stroke="#547080"/>{[24,40,56,72,88].map((x, i) => <rect key={x} x={x} y={58-(heights[i] ?? 20)} width="9" height={heights[i] ?? 20} rx="3" fill={i===3?"#F0B86D":"#75C6B5"} opacity=".86"/>)}</g></svg>;
  }
  if (id === "signal-wave") {
    return <svg viewBox="0 0 120 76" aria-hidden="true"><path d="M8 39H18L25 23 34 55 44 13 54 62 64 28 73 48 82 34 90 39H112" fill="none" stroke="#75C6B5" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/><circle cx="82" cy="34" r="4" fill="#F0B86D"/></svg>;
  }
  if (id === "metric-ring" || id === "orbit-rings" || id === "radar-sweep") {
    return <svg viewBox="0 0 120 76" aria-hidden="true"><g fill="none" strokeWidth="2"><circle cx="60" cy="38" r="26" stroke="#385365"/><circle cx="60" cy="38" r="18" stroke="#75C6B5" strokeDasharray={id==="radar-sweep"?"3 4":"66 48"} transform="rotate(-90 60 38)"/><circle cx="60" cy="38" r="8" stroke="#F0B86D"/><path d="M60 38 85 20" stroke="#F17D78"/></g></svg>;
  }
  if (id === "flow-arrows") {
    return <svg viewBox="0 0 120 76" aria-hidden="true"><g fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10 20H92L84 13M92 20 84 27" stroke="#75C6B5"/><path d="M10 38H72L64 31M72 38 64 45" stroke="#F0B86D"/><path d="M10 56H102L94 49M102 56 94 63" stroke="#F17D78"/></g></svg>;
  }
  if (id === "grid-reveal") {
    return <svg viewBox="0 0 120 76" aria-hidden="true"><g stroke="#547080" strokeWidth="1"><path d="M18 12V64M38 12V64M58 12V64M78 12V64M98 12V64M12 18H108M12 38H108M12 58H108"/></g><rect x="58" y="18" width="20" height="20" fill="#75C6B5" opacity=".35"/><rect x="78" y="38" width="20" height="20" fill="#F0B86D" opacity=".35"/></svg>;
  }
  return <svg viewBox="0 0 120 76" aria-hidden="true"><g fill="none" strokeWidth="2" strokeLinejoin="round"><path d="M22 49 43 13 64 49Z" stroke="#75C6B5"/><path d="M48 59 70 23 92 59Z" stroke="#F0B86D"/><path d="M66 43 83 15 100 43Z" stroke="#F17D78"/></g></svg>;
}

export function MotionAssetLibrary({
  selectedPresetId,
  onSelect,
  disabled = false,
}: {
  selectedPresetId: MotionAssetPresetId | "";
  onSelect: (preset: MotionAssetPreset | null) => void;
  disabled?: boolean;
}) {
  const [category, setCategory] = useState<(typeof categories)[number]>("All");
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const normalisedQuery = query.trim().toLowerCase();
    return presets.filter((preset) => {
      const matchesCategory = category === "All" || preset.category === category;
      const haystack = [preset.name, preset.description, preset.category, ...preset.tags].join(" ").toLowerCase();
      return matchesCategory && (!normalisedQuery || haystack.includes(normalisedQuery));
    });
  }, [category, query]);

  return (
    <section className="motion-asset-library full-field" aria-label="Built-in motion asset library">
      <div className="motion-asset-heading">
        <div><p className="overline">ORIGINAL VECTOR PACK</p><h3>Motion assets <span>12</span></h3></div>
        <span className="motion-asset-license">ANITHIUM ORIGINALS · NO STOCK LICENCE</span>
      </div>
      <p className="field-help">Choose a designed visual element. It will be animated inside this scene and saved with its visual direction.</p>
      <label className="motion-asset-search">
        <span aria-hidden="true">⌕</span>
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search networks, data, shapes…" aria-label="Search motion assets" />
      </label>
      <div className="motion-asset-categories" role="group" aria-label="Filter motion assets by category">
        {categories.map((item) => (
          <button key={item} type="button" className={category === item ? "is-active" : ""} onClick={() => setCategory(item)} disabled={disabled}>{item}</button>
        ))}
      </div>
      {filtered.length ? (
        <div className="motion-asset-grid">
          {filtered.map((preset) => (
            <article className={selectedPresetId === preset.id ? "motion-asset-card is-selected" : "motion-asset-card"} key={preset.id}>
              <div className="motion-asset-art"><AssetGlyph id={preset.id}/><span>{preset.category}</span></div>
              <div className="motion-asset-copy"><strong>{preset.name}</strong><p>{preset.description}</p></div>
              <button type="button" className="motion-asset-select" disabled={disabled} onClick={() => onSelect(preset)}>
                {selectedPresetId === preset.id ? "Selected" : "Use in scene"}
              </button>
            </article>
          ))}
        </div>
      ) : (
        <div className="asset-empty">No motion assets match that search.</div>
      )}
      {selectedPresetId && (
        <button type="button" className="text-action danger-text-action motion-asset-clear" disabled={disabled} onClick={() => onSelect(null)}>
          Remove selected motion asset
        </button>
      )}
      <details className="asset-source-directory">
        <summary>Find more assets from external libraries <span>Licence check required</span></summary>
        <div className="asset-source-grid">
          {assetSources.map((source) => (
            <article className="asset-source-card" key={source.name}>
              <div><strong>{source.name}</strong><span>{source.type}</span></div>
              <p>{source.note}</p>
              <div>
                <a href={source.href} target="_blank" rel="noreferrer">Browse assets ↗</a>
                <a href={source.licenseHref} target="_blank" rel="noreferrer">Licence ↗</a>
              </div>
            </article>
          ))}
        </div>
      </details>
    </section>
  );
}

export const MOTION_ASSET_PRESETS = presets;
