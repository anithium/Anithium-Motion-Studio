"use client";

import { useEffect, useState } from "react";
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
  currentAudioAsset: Pick<ProjectAsset, "id" | "originalName"> | null;
  disabled?: boolean;
  onGenerated: (asset: ProjectAsset) => void;
};

export function SceneVoiceoverGenerator({
  projectId,
  sceneId,
  narration,
  currentAudioAsset,
  disabled = false,
  onGenerated,
}: SceneVoiceoverGeneratorProps) {
  const [voice, setVoice] = useState<TtsVoice>("Iapetus");
  const [style, setStyle] = useState<string>(ttsStyleOptions[0].value);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generatedAsset, setGeneratedAsset] = useState<ProjectAsset | null>(null);

  useEffect(() => {
    setGeneratedAsset(null);
    setError(null);
  }, [sceneId]);

  const previewAsset = generatedAsset ?? currentAudioAsset;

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
        <span>QUALITY-FIRST TTS</span>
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
      <p className="field-help">Natural is recommended for relaxed delivery. Choose another style only when the scene needs a specific mood.</p>
      {!sceneId && <p className="field-help">Save this scene first, then reopen it to generate a voiceover.</p>}
      {error && <p className="voiceover-error">{error}</p>}
      {previewAsset && (
        <div className="voiceover-preview">
          <span>
            SAVED VOICEOVER · {previewAsset.originalName}
            {generatedAsset?.durationSeconds
              ? " · " + generatedAsset.durationSeconds.toFixed(1) + "s"
              : ""}
          </span>
          <audio
            key={previewAsset.id}
            controls
            preload="metadata"
            src={getAssetContentUrl(previewAsset.id)}
            onLoadedMetadata={(event) => {
              const duration = event.currentTarget.duration;
              if (!Number.isFinite(duration) || duration < 0.15) {
                setError("The saved audio has no playable duration. Generate a new voiceover after checking the API connection.");
              }
            }}
            onError={() => setError("The saved WAV could not be loaded. Check the API audio response or download the file to inspect it.")}
          >
            Your browser does not support audio playback.
          </audio>
        </div>
      )}
      <p className="field-help">The new WAV is attached to this scene and replaces its previous audio track. Your narration is saved as a new project version.</p>
    </div>
  );
}
