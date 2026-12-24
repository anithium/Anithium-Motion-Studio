"use client";

import { useState } from "react";
import type { ProjectAsset } from "../../../lib/api/assets";
import { getAssetContentUrl } from "../../../lib/api/assets";
import { generateProjectVoiceover, ttsStyleOptions, ttsVoiceOptions, type TtsVoice } from "../../../lib/api/speech";
import type { ProjectScene } from "../../../lib/api/projects";

type Props = {
  projectId: string;
  scenes: ProjectScene[];
  currentVoiceover: ProjectAsset | null;
  disabled?: boolean;
  onGenerated: (asset: ProjectAsset) => void;
};

export function ProjectVoiceoverGenerator({
  projectId,
  scenes,
  currentVoiceover,
  disabled = false,
  onGenerated,
}: Props) {
  const [voice, setVoice] = useState<TtsVoice>("Iapetus");
  const [style, setStyle] = useState<string>(ttsStyleOptions[0].value);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generatedAsset, setGeneratedAsset] = useState<ProjectAsset | null>(null);
  const savedVoiceover = generatedAsset ?? currentVoiceover;
  const hasNarration = scenes.some((scene) => scene.narration.trim().length > 0);

  async function handleGenerate() {
    if (!hasNarration || generating || disabled) return;
    setGenerating(true);
    setError(null);
    try {
      const result = await generateProjectVoiceover(projectId, { voice, style });
      setGeneratedAsset(result.asset);
      onGenerated(result.asset);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to generate the project voiceover.");
    } finally {
      setGenerating(false);
    }
  }

  return (
    <section className="voiceover-generator project-voiceover-panel">
      <div className="voiceover-generator-heading">
        <div>
          <span className="overline">MASTER NARRATION</span>
          <strong>One continuous voiceover for the entire video</strong>
          <p className="field-help">Combines saved scene narration in one studio-grade TTS request. Natural mode lets the selected voice speak without extra acting instructions.</p>
        </div>
        <span>ONE TTS REQUEST</span>
      </div>
      <div className="voiceover-generator-controls">
        <label className="field-label">
          Voice profile
          <select value={voice} onChange={(event) => setVoice(event.target.value as TtsVoice)} disabled={generating || disabled}>
            {ttsVoiceOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
          </select>
        </label>
        <label className="field-label">
          Delivery
          <select value={style} onChange={(event) => setStyle(event.target.value)} disabled={generating || disabled}>
            {ttsStyleOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
          </select>
        </label>
        <button className="secondary-button voiceover-generate-button" type="button"
          onClick={() => void handleGenerate()} disabled={!hasNarration || generating || disabled}>
          {generating ? "Generating full voiceover…" : savedVoiceover ? "Regenerate full voiceover" : "Generate full voiceover"}
        </button>
      </div>
      {!hasNarration && <p className="field-help">Add narration to at least one saved scene first.</p>}
      {error && <p className="voiceover-error" role="alert">{error}</p>}
      {savedVoiceover && (
        <div className="voiceover-preview">
          <span>SAVED PROJECT VOICEOVER · {savedVoiceover.originalName}{savedVoiceover.durationSeconds ? " · " + savedVoiceover.durationSeconds.toFixed(1) + "s" : ""}</span>
          <audio key={savedVoiceover.id} controls crossOrigin="use-credentials" preload="metadata" src={getAssetContentUrl(savedVoiceover.id)}>
            Your browser does not support audio playback.
          </audio>
        </div>
      )}
      <p className="field-help">This master track is rendered once across the full timeline and takes priority over per-scene audio.</p>
    </section>
  );
}
