"use client";

import { useState, type FormEvent } from "react";
import type {
  GenerateStoryboardInput,
  GeneratedStoryboard,
  GeneratedStoryboardScene,
  ProjectSceneInput,
  VisualTemplateId,
} from "@anithium/shared";
import { getVisualTemplate } from "@anithium/shared";
import type { ProjectScene } from "../../../lib/api/projects";
import { generateStoryboard } from "../../../lib/api/storyboard";

type Props = {
  projectId: string;
  visualTemplate: VisualTemplateId;
  existingScenes: ProjectScene[];
  onApply: (scenes: ProjectSceneInput[]) => Promise<boolean>;
  onProduce: (scenes: ProjectSceneInput[]) => Promise<boolean>;
  disabled: boolean;
};

const durationOptions = [15, 30, 45, 60, 90];
const motionStyleOptions: Array<{ value: GenerateStoryboardInput["motionStyle"]; label: string; description: string }> = [
  { value: "KINETIC_EDITORIAL", label: "Kinetic editorial", description: "Bold typography, masks and refined transitions" },
  { value: "TECH_EXPLAINER", label: "Tech explainer", description: "Networks, interfaces, diagrams and callouts" },
  { value: "DATA_STORY", label: "Data story", description: "Counters, charts, bars and visual comparisons" },
  { value: "ABSTRACT_TECH", label: "Abstract technology", description: "Geometric forms, particles and dimensional movement" },
];
const presenterModeOptions: Array<{ value: GenerateStoryboardInput["presenterMode"]; label: string }> = [
  { value: "NONE", label: "No character · graphics only" },
  { value: "ANIME_HOST", label: "Optional 2D animated host" },
];
const motionIntensityOptions: Array<{ value: GenerateStoryboardInput["motionIntensity"]; label: string }> = [
  { value: "CALM", label: "Calm · polished" },
  { value: "DYNAMIC", label: "Dynamic · balanced" },
  { value: "HIGH_ENERGY", label: "High energy · fast" },
];
const platformOptions: Array<{ value: GenerateStoryboardInput["platform"]; label: string }> = [
  { value: "INSTAGRAM_REELS", label: "Instagram Reels" },
  { value: "YOUTUBE_SHORTS", label: "YouTube Shorts" },
  { value: "LINKEDIN", label: "LinkedIn" },
  { value: "X", label: "X" },
  { value: "GENERAL", label: "General short video" },
];
const toneOptions: Array<{ value: GenerateStoryboardInput["tone"]; label: string }> = [
  { value: "PROFESSIONAL", label: "Professional" },
  { value: "EDUCATIONAL", label: "Educational" },
  { value: "BOLD", label: "Bold and direct" },
  { value: "STORYTELLING", label: "Storytelling" },
  { value: "PLAYFUL", label: "Playful" },
];
const languageOptions: Array<{ value: GenerateStoryboardInput["language"]; label: string }> = [
  { value: "ENGLISH", label: "English" },
  { value: "HINDI", label: "Hindi" },
  { value: "HINGLISH", label: "Hinglish" },
];

function toSceneInput(scene: ProjectScene): ProjectSceneInput {
  return {
    title: scene.title,
    headline: scene.headline ?? "",
    body: scene.body ?? "",
    kicker: scene.kicker ?? "",
    narration: scene.narration,
    visualType: scene.visualType,
    visualBrief: scene.visualBrief ?? "",
    durationSeconds: scene.durationSeconds,
    visualLayers: scene.visualLayers ?? [],
    ...(scene.accentColor ? { accentColor: scene.accentColor } : {}),
    assetIds: scene.assets
      .filter((assignment) =>
        assignment.asset.type === "IMAGE" ||
        assignment.asset.type === "VIDEO" ||
        assignment.asset.type === "AUDIO"
      )
      .map((assignment) => assignment.assetId),
  };
}


function getLiveHeatmapSceneCue(subject: string): string {
  const accuracy = "Use no invented driver totals, exact coordinates or unprovided city names; preserve only values from the supplied script.";
  if (/same cell|duplicate|red light|stationary|last cell|repeat|idempotent/.test(subject)) {
    return "LIVE HEATMAP SCENE: Keep one driver marker at a traffic signal. Animate repeated GPS pings into the same H3 cell, then show the remembered last-cell check returning SAME CELL → NO COUNTER CHANGE. " + accuracy;
  }
  if (/expiry|expire|expired|offline|network|30\s*(s|sec|second)|ttl|heartbeat/.test(subject)) {
    return "LIVE HEATMAP SCENE: Show a driver's heartbeat fading on a visible 30-second TTL ring; when it expires, remove that driver's marker and decrement the cell count once. " + accuracy;
  }
  if (/old cell|new cell|moves?|moved|increment|decrement|counter/.test(subject)) {
    return "LIVE HEATMAP SCENE: Animate one driver moving between adjacent H3 cells. The previous cell counter changes by −1 and the new cell counter by +1; keep both changes visible and simultaneous. " + accuracy;
  }
  if (/kafka|queue|spike|surge|10\s*x|10x|gps update|driver app/.test(subject)) {
    return "LIVE HEATMAP SCENE: Animate GPS update packets leaving driver phones and buffering in a Kafka queue before they flow into the map pipeline; show the 10× burst only when the script mentions it. " + accuracy;
  }
  if (/redis|ram|in-memory|milliseconds|counter/.test(subject)) {
    return "LIVE HEATMAP SCENE: Show a compact Redis-in-RAM counter beside an H3 cell; animate a fast numeric change without inventing the current driver total. " + accuracy;
  }
  if (/shard|partition|city server|database|server/.test(subject)) {
    return "LIVE HEATMAP SCENE: Split the country map into separate city regions and route each region to its own server/shard. Use clean animated partition boundaries and data-routing paths. " + accuracy;
  }
  if (/h3|hexagon|neighbou?r|latitude|longitude|grid|cell/.test(subject)) {
    return "LIVE HEATMAP SCENE: Animate a latitude/longitude point snapping into an H3 hexagonal cell; when neighbours are discussed, show one centre hex with exactly six surrounding neighbours. " + accuracy;
  }
  if (/heat ?map|driver supply|stadium|concert|crowd|availability/.test(subject)) {
    return "LIVE HEATMAP SCENE: Show a city supply heat map with dense-driver cells darker and low-supply cells lighter; mark the stadium area as low driver availability when the script says so. " + accuracy;
  }
  return "LIVE HEATMAP SCENE: Keep the city map visible with subtle H3 hex boundaries, moving GPS pings and restrained live-supply pulses. " + accuracy;
}

export function StoryboardGenerator({ projectId, visualTemplate, existingScenes, onApply, onProduce, disabled }: Props) {
  const template = getVisualTemplate(visualTemplate);
  const [sourceType, setSourceType] = useState<GenerateStoryboardInput["sourceType"]>("TOPIC");
  const [topic, setTopic] = useState("");
  const [sourceScript, setSourceScript] = useState("");
  const [objective, setObjective] = useState("Explain the topic clearly and make the key idea memorable.");
  const [audience, setAudience] = useState("Technology-aware social media audience");
  const [platform, setPlatform] = useState<GenerateStoryboardInput["platform"]>("INSTAGRAM_REELS");
  const [targetDurationSeconds, setTargetDurationSeconds] = useState(30);
  const [language, setLanguage] = useState<GenerateStoryboardInput["language"]>("HINGLISH");
  const [tone, setTone] = useState<GenerateStoryboardInput["tone"]>("PROFESSIONAL");
  const [motionStyle, setMotionStyle] = useState<GenerateStoryboardInput["motionStyle"]>("KINETIC_EDITORIAL");
  const [motionIntensity, setMotionIntensity] = useState<GenerateStoryboardInput["motionIntensity"]>("DYNAMIC");
  const [presenterMode, setPresenterMode] = useState<GenerateStoryboardInput["presenterMode"]>("NONE");
  const [callToAction, setCallToAction] = useState("Follow ANITHIUM for practical technology insights.");
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [producing, setProducing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [storyboard, setStoryboard] = useState<GeneratedStoryboard | null>(null);
  const [model, setModel] = useState("");
  const [draftScenes, setDraftScenes] = useState<GeneratedStoryboardScene[]>([]);
  const [replaceExisting, setReplaceExisting] = useState(false);

  async function handleGenerate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const input: GenerateStoryboardInput = {
        sourceType,
        topic: sourceType === "TOPIC" ? topic : "",
        sourceScript: sourceType === "SCRIPT" ? sourceScript : "",
        objective, audience, platform, targetDurationSeconds, language, tone, motionStyle, motionIntensity, presenterMode, callToAction,
      };
      const result = await generateStoryboard(projectId, input);
      setStoryboard(result.storyboard);
      setDraftScenes(result.storyboard.scenes);
      setModel(result.model);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to generate the storyboard.");
    } finally {
      setLoading(false);
    }
  }

  function updateScene(index: number, patch: Partial<GeneratedStoryboardScene>) {
    setDraftScenes((current) => current.map((scene, sceneIndex) =>
      sceneIndex === index ? { ...scene, ...patch } : scene,
    ));
  }

  function buildNextScenes(): ProjectSceneInput[] | null {
    if (!draftScenes.length) return null;
    const baseScenes = replaceExisting ? [] : existingScenes.map(toSceneInput);
    const motionPresets = [
      "network-pulse", "node-constellation", "data-bars", "signal-wave",
      "orbit-rings", "radar-sweep", "shield-scan", "terminal-window",
      "flow-arrows", "metric-ring", "grid-reveal", "geometric-stack",
    ] as const;
    const transitions = ["LIGHT_SWEEP", "WIPE", "GLITCH", "ZOOM"] as const;
    const masks = ["DIAGONAL", "CIRCLE", "SPLIT", "STRIPES"] as const;
    const titleMotions = ["WORD_STAGGER", "TYPE_ON", "POP_BURST", "SLIDE_UP"] as const;
    const particles = ["DIGITAL", "DUST", "SPARKS"] as const;
    const templateAccents = [template.accent, template.accentAlt, template.accentWarm] as const;
    const generatedScenes: ProjectSceneInput[] = draftScenes.map((scene, index) => {
      const lowerVisual = [scene.title, scene.headline, scene.body, scene.narration, scene.visualBrief].join(" ").toLowerCase();
      const liveHeatmapCue = visualTemplate === "LIVE_HEATMAP" ? getLiveHeatmapSceneCue(lowerVisual) : "";
      const selectedPreset = scene.visualType === "DIAGRAM"
        ? (index % 3 === 0 ? "flow-arrows" : index % 3 === 1 ? "data-bars" : "metric-ring")
        : scene.visualType === "ANIMATED_INTERFACE"
          ? (index % 3 === 0 ? "terminal-window" : index % 3 === 1 ? "network-pulse" : "radar-sweep")
          : scene.visualType === "OBJECT_ANIMATION"
            ? (index % 2 === 0 ? "orbit-rings" : "geometric-stack")
            : /security|threat|attack|protect|shield|risk/.test(lowerVisual)
              ? "shield-scan"
              : /chart|data|metric|growth|number|percentage|statistic/.test(lowerVisual)
                ? "data-bars"
                : motionPresets[(index * 5 + scene.title.length) % motionPresets.length]!;
      const transition = transitions[index % transitions.length]!;
      const mask = masks[(index + 1) % masks.length]!;
      const titleMotion = titleMotions[(index + 2) % titleMotions.length]!;
      const particle = particles[(index + 1) % particles.length]!;
      return {
        title: scene.title.trim(),
        headline: scene.headline.trim(),
        body: scene.body.trim(),
        kicker: scene.kicker.trim(),
        narration: scene.narration.trim(),
        visualType: scene.visualType,
        visualBrief: [
          "MOTION_STYLE: " + motionStyle + ". MOTION_INTENSITY: " + motionIntensity + ". PRESENTER_MODE: " + presenterMode + ".",
          "TEMPLATE: " + template.name + " (" + visualTemplate + "). " + template.direction,
          "BRAND_PALETTE: background " + template.background + "; surface " + template.surface + "; text " + template.text + "; primary accent " + template.accent + "; secondary accent " + template.accentAlt + "; highlight " + template.accentWarm + ". Use this selected palette consistently.",
          liveHeatmapCue,
          "ASSET_PRESET: " + selectedPreset,
          "SCENE_TRANSITION: " + transition,
          "TITLE_MOTION: " + titleMotion,
          "MASK_REVEAL: " + mask,
          "PARTICLE_MODE: " + particle,
          "LAYOUT_RULES: Keep the main headline in the upper 60% with a strong size hierarchy. Reserve a dedicated animated lower-third caption panel for spoken narration. Keep text inside 7%-93% horizontal safe margins and avoid overlapping image subjects.",
          scene.visualBrief.trim(),
        ].filter(Boolean).join("\n\n").slice(0, 3000),
        durationSeconds: scene.durationSeconds,
        accentColor: templateAccents[index % templateAccents.length]!,
        visualLayers: [],
        assetIds: [],
      };
    });
    const nextScenes = [...baseScenes, ...generatedScenes];
    if (nextScenes.length > 40) {
      setError("A project can contain up to 40 scenes. Replace the current scenes or reduce the storyboard.");
      return null;
    }
    return nextScenes;
  }

  function resetDraft() {
    setStoryboard(null);
    setDraftScenes([]);
    setTopic("");
    setSourceScript("");
  }

  async function handleApply() {
    const nextScenes = buildNextScenes();
    if (!nextScenes) return;
    setApplying(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await onApply(nextScenes);
      if (saved) {
        setNotice(replaceExisting ? "Storyboard saved. Existing scenes were replaced." : "Storyboard added to the project timeline.");
        resetDraft();
      }
    } finally {
      setApplying(false);
    }
  }

  async function handleProduce() {
    const nextScenes = buildNextScenes();
    if (!nextScenes) return;
    setProducing(true);
    setError(null);
    setNotice(null);
    try {
      const produced = await onProduce(nextScenes);
      if (produced) {
        setNotice("Scenes saved, one continuous voiceover generated, and the MP4 render was queued.");
        resetDraft();
      }
    } finally {
      setProducing(false);
    }
  }

  return (
    <section className="storyboard-panel">
      <div className="section-heading-row storyboard-heading">
        <div>
          <p className="overline">AI PRODUCTION ASSISTANT</p>
          <h2>Kinetic Reel Studio <span>GEMINI</span></h2>
          <p className="storyboard-intro">Build a motion-led reel with deliberate typography, animated vector graphics and visual storytelling. Current art direction: <strong>{template.name}</strong> — {template.description}</p>
        </div>
        <span className="storyboard-index">01 / PLAN</span>
      </div>

      <form className="storyboard-form" onSubmit={handleGenerate}>
        <div className="storyboard-source-toggle" role="group" aria-label="Storyboard input type">
          <button className={sourceType === "TOPIC" ? "source-mode-button is-active" : "source-mode-button"}
            type="button" aria-pressed={sourceType === "TOPIC"} onClick={() => setSourceType("TOPIC")}>Generate from topic</button>
          <button className={sourceType === "SCRIPT" ? "source-mode-button is-active" : "source-mode-button"}
            type="button" aria-pressed={sourceType === "SCRIPT"} onClick={() => setSourceType("SCRIPT")}>Use my complete script</button>
        </div>
        {sourceType === "TOPIC" ? (
          <label className="field-label storyboard-topic-field">
            Video topic or brief
            <textarea required minLength={8} maxLength={1200} rows={3} value={topic}
              onChange={(event) => setTopic(event.target.value)}
              placeholder="Example: How indirect prompt injection can manipulate AI agents, and three safeguards developers should implement." />
          </label>
        ) : (
          <label className="field-label storyboard-topic-field">
            Complete narration script
            <textarea required minLength={30} maxLength={6000} rows={6} value={sourceScript}
              onChange={(event) => setSourceScript(event.target.value)}
              placeholder="Paste your finished script. Motion Studio will divide it into scenes without inventing extra claims." />
            <span className="field-help">{sourceScript.length.toLocaleString("en-IN")} / 6,000 characters · Scene narration follows your script.</span>
          </label>
        )}
        <div className="storyboard-fields-grid">
          <label className="field-label">Platform
            <select value={platform} onChange={(event) => setPlatform(event.target.value as GenerateStoryboardInput["platform"])}>
              {platformOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
            </select>
          </label>
          <label className="field-label">Target duration
            <select value={targetDurationSeconds} onChange={(event) => setTargetDurationSeconds(Number(event.target.value))}>
              {durationOptions.map((duration) => <option value={duration} key={duration}>{duration} seconds</option>)}
            </select>
          </label>
          <label className="field-label">Motion graphics style
            <select value={motionStyle} onChange={(event) => setMotionStyle(event.target.value as GenerateStoryboardInput["motionStyle"])}>
              {motionStyleOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
            </select>
            <span className="field-help">{motionStyleOptions.find((option) => option.value === motionStyle)?.description}</span>
          </label>
          <label className="field-label">Motion intensity
            <select value={motionIntensity} onChange={(event) => setMotionIntensity(event.target.value as GenerateStoryboardInput["motionIntensity"])}>
              {motionIntensityOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
            </select>
          </label>
          <label className="field-label">Presenter
            <select value={presenterMode} onChange={(event) => setPresenterMode(event.target.value as GenerateStoryboardInput["presenterMode"])}>
              {presenterModeOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
            </select>
          </label>
          <label className="field-label">Language
            <select value={language} onChange={(event) => setLanguage(event.target.value as GenerateStoryboardInput["language"])}>
              {languageOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
            </select>
          </label>
          <label className="field-label">Tone
            <select value={tone} onChange={(event) => setTone(event.target.value as GenerateStoryboardInput["tone"])}>
              {toneOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
            </select>
          </label>
          <label className="field-label">Target audience
            <input maxLength={300} value={audience} onChange={(event) => setAudience(event.target.value)} />
          </label>
          <label className="field-label">Objective
            <input maxLength={500} value={objective} onChange={(event) => setObjective(event.target.value)} />
          </label>
          <label className="field-label storyboard-wide-field">Call to action
            <input maxLength={180} value={callToAction} onChange={(event) => setCallToAction(event.target.value)} />
          </label>
        </div>
        {error && <p className="storyboard-error" role="alert">{error}</p>}
        {notice && <p className="storyboard-notice" role="status">{notice}</p>}
        <div className="storyboard-form-footer">
          <span>Generated scenes include motion direction, safe-area layout rules and the selected colour palette. Review before production.</span>
          <button className="primary-button" type="submit" disabled={loading || disabled || (sourceType === "TOPIC" ? topic.trim().length < 8 : sourceScript.trim().length < 30)}>
            {loading ? "Generating storyboard…" : "✦ Generate script & scenes"}
          </button>
        </div>
      </form>

      {storyboard && (
        <div className="storyboard-result">
          <div className="storyboard-result-header">
            <div>
              <p className="overline">GENERATED DRAFT · {model}</p>
              <h3>{storyboard.title}</h3>
              <p>{storyboard.summary}</p>
            </div>
            <span className="storyboard-duration">{draftScenes.reduce((sum, scene) => sum + scene.durationSeconds, 0)}s</span>
          </div>
          <div className="storyboard-hook"><span>OPENING HOOK</span><strong>{storyboard.hook}</strong></div>
          <details className="storyboard-script">
            <summary>View complete narration script</summary>
            <p>{storyboard.script}</p>
          </details>
          <div className="storyboard-scene-list">
            {draftScenes.map((scene, index) => (
              <article className="storyboard-scene-card" key={index}>
                <div className="storyboard-scene-top">
                  <span>SCENE {String(index + 1).padStart(2, "0")}</span><span>{scene.durationSeconds}s</span>
                </div>
                <label className="field-label">Scene title
                  <input value={scene.title} maxLength={120} onChange={(event) => updateScene(index, { title: event.target.value })} />
                </label>
                <label className="field-label">On-screen headline
                  <input value={scene.headline} maxLength={160} onChange={(event) => updateScene(index, { headline: event.target.value })} />
                </label>
                <label className="field-label">Supporting text
                  <input value={scene.body} maxLength={240} onChange={(event) => updateScene(index, { body: event.target.value })} />
                </label>
                <label className="field-label">Narration
                  <textarea rows={3} maxLength={1200} value={scene.narration} onChange={(event) => updateScene(index, { narration: event.target.value })} />
                </label>
                <label className="field-label">Visual direction
                  <textarea rows={2} maxLength={3000} value={scene.visualBrief} onChange={(event) => updateScene(index, { visualBrief: event.target.value })} />
                </label>
                <div className="storyboard-scene-controls">
                  <label className="field-label">Visual style
                    <select value={scene.visualType} onChange={(event) => updateScene(index, { visualType: event.target.value as GeneratedStoryboardScene["visualType"] })}>
                      <option value="KINETIC_TYPOGRAPHY">Kinetic typography</option>
                      <option value="ANIMATED_INTERFACE">Animated interface</option>
                      <option value="DIAGRAM">Diagram</option>
                      <option value="OBJECT_ANIMATION">Object animation</option>
                    </select>
                  </label>
                  <label className="field-label">Duration (seconds)
                    <input type="number" min={1} max={120} value={scene.durationSeconds}
                      onChange={(event) => updateScene(index, { durationSeconds: Number(event.target.value) || 1 })} />
                  </label>
                </div>
              </article>
            ))}
          </div>
          <div className="storyboard-apply-row">
            <label className="storyboard-replace-toggle">
              <input type="checkbox" checked={replaceExisting} onChange={(event) => setReplaceExisting(event.target.checked)} />
              <span>Replace existing scenes ({existingScenes.length})</span>
            </label>
            <button className="secondary-button" type="button" onClick={resetDraft} disabled={applying || producing}>Discard draft</button>
            <button className="secondary-button" type="button" onClick={() => void handleApply()}
              disabled={applying || producing || disabled || draftScenes.length === 0 || draftScenes.some((scene) => !scene.title.trim() || !scene.headline.trim() || !scene.narration.trim())}>
              {applying ? "Saving scenes…" : replaceExisting ? "Save scenes only" : "Add scenes only"}
            </button>
            <button className="primary-button" type="button" onClick={() => void handleProduce()}
              disabled={applying || producing || disabled || draftScenes.length === 0 || draftScenes.some((scene) => !scene.title.trim() || !scene.headline.trim() || !scene.narration.trim())}>
              {producing ? "Producing video…" : "✦ Auto-produce MP4"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
