"use client";

import { useState, type FormEvent } from "react";
import type {
  GenerateStoryboardInput,
  GeneratedStoryboard,
  GeneratedStoryboardScene,
  ProjectSceneInput,
} from "@anithium/shared";
import type { ProjectScene } from "../../../lib/api/projects";
import { generateStoryboard } from "../../../lib/api/storyboard";

type Props = {
  projectId: string;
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

export function StoryboardGenerator({ projectId, existingScenes, onApply, onProduce, disabled }: Props) {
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
    const generatedScenes: ProjectSceneInput[] = draftScenes.map((scene) => ({
      title: scene.title.trim(),
      headline: scene.headline.trim(),
      body: scene.body.trim(),
      kicker: scene.kicker.trim(),
      narration: scene.narration.trim(),
      visualType: scene.visualType,
      visualBrief: [
        "MOTION_STYLE: " + motionStyle + ". MOTION_INTENSITY: " + motionIntensity + ". PRESENTER_MODE: " + presenterMode + ".",
        "BRAND_PALETTE: Midnight Navy #101B27, Slate Blue #182838, Soft White #F4F6F7, Calm Teal #75C6B5, Warm Amber #F0B86D, Soft Coral #F17D78. Use teal as the primary visual accent, amber for positive/highlight moments and coral only for warnings.",
        "LAYOUT_RULES: Official Anithium mark small in the top-left corner. Keep all primary text and visuals inside the 14%-65% vertical safe region and 7%-93% horizontal safe region. One headline hierarchy, no overlapping text, no subtitle cards, and leave the bottom 35% quiet for Instagram controls.",
        scene.visualBrief.trim(),
      ].join("\n\n").slice(0, 3000),
      durationSeconds: scene.durationSeconds,
      accentColor: "#75C6B5",
      visualLayers: [],
      assetIds: [],
    }));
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
          <p className="storyboard-intro">Build a motion-led technology reel with deliberate typography, animated shapes, visual storytelling and safe-area composition.</p>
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
