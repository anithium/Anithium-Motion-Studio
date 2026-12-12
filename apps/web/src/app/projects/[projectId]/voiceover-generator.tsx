"use client";

import { useState } from "react";
import { getAssetContentUrl, type ProjectAsset } from "../../../lib/api/assets";
import {
  generateSceneVoiceover,
  ttsStyleOptions,
  ttsVoiceOptions,
  type TtsVoice,
} from "../../../lib/api/speech";

type SceneVoiceoverGeneratorProps = {
  projectId: string;
  sceneId: string | null;
  narration: string;
  disabled?: boolean;
  onGenerated: (asset: ProjectAsset) => void;
};

export function SceneVoiceoverGenerator({
  projectId,
  sceneId,
  narration,
  disabled = false,
  onGenerated,
}: SceneVoiceoverGeneratorProps) {
  const [voice, setVoice] = useState<TtsVoice>("Iapetus");
  const [style, setStyle] = useState<string>(ttsStyleOptions[0].value);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generatedAsset, setGeneratedAsset] = useState<ProjectAsset | null>(null);

  async function handleGenerate() {
    if (!sceneId || !narration.trim() || generating || disabled) return;
    setGenerating(true);
    setError(null);

    try {
      const result = await generateSceneVoiceover(projectId, sceneId, {
        narration,
        voice,
        style,
      });
      setGeneratedAsset(result.asset);
      onGenerated(result.asset);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to generate this voiceover.");
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div className="voiceover-generator full-field">
      <div className="voiceover-generator-heading">
        <div>
          <span className="overline">AI VOICEOVER</span>
          <strong>Turn narration into speech</strong>
        </div>
        <span>GEMINI TTS</span>
      </div>
      <div className="voiceover-generator-controls">
        <label className="field-label">
          Voice
          <select value={voice} onChange={(event) => setVoice(event.target.value as TtsVoice)} disabled={generating || disabled}>
            {ttsVoiceOptions.map((option) => (
              <option value={option.value} key={option.value}>{option.label}</option>
            ))}
          </select>
        </label>
        <label className="field-label">
          Delivery
          <select value={style} onChange={(event) => setStyle(event.target.value)} disabled={generating || disabled}>
            {ttsStyleOptions.map((option) => (
              <option value={option.value} key={option.value}>{option.label}</option>
            ))}
          </select>
        </label>
        <button
          className="secondary-button voiceover-generate-button"
          type="button"
          onClick={() => void handleGenerate()}
          disabled={!sceneId || !narration.trim() || generating || disabled}
        >
          {generating ? "Generating voice…" : generatedAsset ? "Regenerate voiceover" : "Generate voiceover"}
        </button>
      </div>
      {!sceneId && <p className="field-help">Save this scene first, then reopen it to generate a voiceover.</p>}
      {error && <p className="voiceover-error">{error}</p>}
      {generatedAsset && (
        <div className="voiceover-preview">
          <span>GENERATED AUDIO · {generatedAsset.originalName}</span>
          <audio controls preload="metadata" src={getAssetContentUrl(generatedAsset.id)}>
            Your browser does not support audio playback.
          </audio>
        </div>
      )}
      <p className="field-help">The new WAV is attached to this scene and replaces its previous audio track. Your narration is saved as a new project version.</p>
    </div>
  );
}
