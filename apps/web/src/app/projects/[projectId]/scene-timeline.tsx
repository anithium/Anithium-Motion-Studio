"use client";

import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { createFrameSvg } from "@anithium/renderer/svg";
import type { ProjectAudioLayerInput, ProjectVoiceoverAlignment, RenderManifest, VisualTemplateId } from "@anithium/shared";
import { getAssetContentUrl } from "../../../lib/api/assets";
import type { ProjectScene } from "../../../lib/api/projects";

type SceneTimelineProps = {
  visualTemplate: VisualTemplateId;
  scenes: ProjectScene[];
  width: number;
  height: number;
  fps: number;
  onEditScene: (scene: ProjectScene) => void;
  onReorderScenes: (sceneIds: string[]) => Promise<boolean>;
  masterVoiceoverUrl?: string | null;
  masterVoiceoverDurationSeconds?: number | null;
  masterVoiceoverAlignment?: ProjectVoiceoverAlignment | null;
  masterMusicUrl?: string | null;
  masterMusicVolume?: number;
  masterMusicFadeInSeconds?: number;
  masterMusicFadeOutSeconds?: number;
  masterAudioLayers?: Array<ProjectAudioLayerInput & { url: string }>;
  disabled?: boolean;
};

function formatDuration(totalSeconds: number): string {
  const safeSeconds = Math.max(0, totalSeconds);
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = (safeSeconds % 60).toFixed(1).padStart(4, "0");
  return `${String(minutes).padStart(2, "0")}:${seconds}`;
}

function getSceneDurationFrames(scene: ProjectScene, fps: number): number {
  return Math.max(1, Math.round(scene.durationSeconds * fps));
}

function fitSceneFramesToVoiceover(scenes: ProjectScene[], fps: number, durationSeconds?: number | null): number[] {
  const sourceFrames = scenes.map((scene) => getSceneDurationFrames(scene, fps));
  if (!durationSeconds || durationSeconds <= 0 || scenes.length === 0) return sourceFrames;
  const targetFrames = Math.max(scenes.length, Math.round(durationSeconds * fps));
  const weights = scenes.map((scene, index) => {
    const words = scene.narration.trim().split(/\s+/).filter(Boolean).length;
    return words > 0 ? words : sourceFrames[index] ?? 1;
  });
  const totalWeight = weights.reduce((sum, value) => sum + value, 0);
  const exact = weights.map((weight) => (weight / totalWeight) * targetFrames);
  const fitted = exact.map((value) => Math.max(1, Math.floor(value)));
  let difference = targetFrames - fitted.reduce((sum, value) => sum + value, 0);
  const remainders = exact.map((value, index) => ({ index, remainder: value - Math.floor(value) }))
    .sort((left, right) => right.remainder - left.remainder);
  let cursor = 0;
  while (difference > 0) {
    const target = remainders[cursor % remainders.length];
    if (target) fitted[target.index] = (fitted[target.index] ?? 1) + 1;
    cursor += 1;
    difference -= 1;
  }
  while (difference < 0) {
    const index = fitted.map((value, itemIndex) => ({ value, index: itemIndex }))
      .filter((item) => item.value > 1)
      .sort((left, right) => right.value - left.value)[0]?.index;
    if (index === undefined) break;
    fitted[index] = (fitted[index] ?? 1) - 1;
    difference += 1;
  }
  return fitted;
}

function buildPreviewCaptionSegments(narration: string, durationSeconds: number) {
  const words = narration.trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
  if (words.length === 0 || durationSeconds <= 0) return [];
  const chunks: string[][] = [];
  let current: string[] = [];
  for (const word of words) {
    current.push(word);
    if (current.length >= 5 || /[.!?]$/.test(word)) {
      chunks.push(current);
      current = [];
    }
  }
  if (current.length) chunks.push(current);
  // Match the renderer's no-Whisper fallback: each spoken word receives
  // an equal share of the voiceover duration, grouped into the same caption beats.
  const weights = chunks.map((chunk) => chunk.length);
  const totalWeight = weights.reduce((sum, value) => sum + value, 0);
  let cursor = 0;
  return chunks.map((chunk, index) => {
    const startSeconds = cursor;
    const endSeconds = index === chunks.length - 1
      ? durationSeconds
      : Math.min(durationSeconds, startSeconds + durationSeconds * (weights[index] ?? 1) / totalWeight);
    cursor = endSeconds;
    return {
      text: chunk.join(" "),
      startSeconds,
      endSeconds: Math.max(startSeconds + .04, endSeconds),
    };
  });
}

export function SceneTimeline({
  visualTemplate,
  scenes,
  width,
  height,
  fps,
  onEditScene,
  onReorderScenes,
  masterVoiceoverUrl = null,
  masterVoiceoverDurationSeconds = null,
  masterVoiceoverAlignment = null,
  masterMusicUrl = null,
  masterMusicVolume = 0.16,
  masterMusicFadeInSeconds = 1.5,
  masterMusicFadeOutSeconds = 2,
  masterAudioLayers = [],
  disabled = false,
}: SceneTimelineProps) {
  const [selectedSceneId, setSelectedSceneId] = useState(scenes[0]?.id ?? "");
  const [frameIndex, setFrameIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [sequenceMode, setSequenceMode] = useState(false);
  const [sequencePlaying, setSequencePlaying] = useState(false);
  const [sequenceFrame, setSequenceFrame] = useState(0);
  const [draggedSceneId, setDraggedSceneId] = useState<string | null>(null);
  const [dropTargetSceneId, setDropTargetSceneId] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);
  const masterAudioRef = useRef<HTMLAudioElement>(null);
  const masterMusicRef = useRef<HTMLAudioElement>(null);
  const audioLayerRefs = useRef<Map<string, HTMLAudioElement>>(new Map());
  const sceneAudioRef = useRef<HTMLAudioElement>(null);
  const backgroundVideoRef = useRef<HTMLVideoElement>(null);
  const [previewAudioError, setPreviewAudioError] = useState<string | null>(null);

  useEffect(() => {
    if (scenes.length === 0) {
      setSelectedSceneId("");
      setFrameIndex(0);
      setPlaying(false);
      setSequencePlaying(false);
      setSequenceMode(false);
      setSequenceFrame(0);
      return;
    }

    if (!scenes.some((scene) => scene.id === selectedSceneId)) {
      setSelectedSceneId(scenes[0]?.id ?? "");
      setFrameIndex(0);
      setPlaying(false);
      setSequencePlaying(false);
      setSequenceMode(false);
    }
  }, [scenes, selectedSceneId]);

  const selectedScene = scenes.find((scene) => scene.id === selectedSceneId) ?? scenes[0];
  const selectedIndex = selectedScene ? scenes.findIndex((scene) => scene.id === selectedScene.id) : -1;
  const alignedSceneTimings = useMemo(() => {
    if (
      !masterVoiceoverAlignment ||
      masterVoiceoverAlignment.fps !== fps ||
      masterVoiceoverAlignment.scenes.length !== scenes.length
    ) return null;
    const bySceneId = new Map(masterVoiceoverAlignment.scenes.map((item) => [item.sceneId, item] as const));
    const ordered = scenes.map((scene) => bySceneId.get(scene.id));
    if (ordered.some((item, index) =>
      !item || (scenes[index]!.narration.trim().length > 0 && item.captionSegments.length === 0),
    )) return null;
    return ordered.filter((item): item is NonNullable<typeof item> => item !== undefined);
  }, [scenes, fps, masterVoiceoverAlignment]);
  const sceneFrameDurations = useMemo(
    () => alignedSceneTimings
      ? alignedSceneTimings.map((item) => item.durationFrames)
      : fitSceneFramesToVoiceover(scenes, fps, masterVoiceoverDurationSeconds),
    [alignedSceneTimings, scenes, fps, masterVoiceoverDurationSeconds],
  );
  const frameCount = selectedScene ? sceneFrameDurations[selectedIndex] ?? getSceneDurationFrames(selectedScene, fps) : 1;
  const maxFrame = frameCount - 1;
  const frame = Math.min(frameIndex, maxFrame);
  const sequenceFrameCount = sceneFrameDurations.reduce((sum, value) => sum + value, 0);
  const totalDuration = sequenceFrameCount / fps;
  const selectedStartFrame = sceneFrameDurations.slice(0, Math.max(0, selectedIndex)).reduce((sum, value) => sum + value, 0);
  const safeSequenceFrame = Math.min(sequenceFrame, Math.max(0, sequenceFrameCount - 1));

  const sequencePosition = useMemo(() => {
    let cursor = 0;
    for (let index = 0; index < scenes.length; index += 1) {
      const scene = scenes[index];
      if (!scene) continue;
      const durationFrames = sceneFrameDurations[index] ?? getSceneDurationFrames(scene, fps);
      if (safeSequenceFrame < cursor + durationFrames) {
        return { scene, sceneIndex: index, localFrame: safeSequenceFrame - cursor };
      }
      cursor += durationFrames;
    }
    const lastScene = scenes[scenes.length - 1];
    return lastScene
      ? { scene: lastScene, sceneIndex: scenes.length - 1, localFrame: getSceneDurationFrames(lastScene, fps) - 1 }
      : null;
  }, [scenes, fps, safeSequenceFrame, sceneFrameDurations]);

  const previewScene = sequenceMode ? sequencePosition?.scene ?? selectedScene : selectedScene;
  const previewSceneIndex = sequenceMode ? sequencePosition?.sceneIndex ?? selectedIndex : selectedIndex;
  const backgroundAssignment = previewScene?.assets.find((assignment) => assignment.asset.type === "IMAGE");
  const backgroundVideoAssignment = previewScene?.assets.find((assignment) => assignment.asset.type === "VIDEO");
  const backgroundImageUrl = backgroundAssignment ? getAssetContentUrl(backgroundAssignment.assetId) : null;
  const backgroundVideoUrl = backgroundVideoAssignment ? getAssetContentUrl(backgroundVideoAssignment.assetId) : null;
  const sceneAudioAssignment = previewScene?.assets.find((assignment) => assignment.asset.type === "AUDIO");
  const sceneAudioUrl = !masterVoiceoverUrl && sceneAudioAssignment
    ? getAssetContentUrl(sceneAudioAssignment.assetId)
    : null;
  const previewLocalFrame = sequenceMode ? sequencePosition?.localFrame ?? 0 : frame;
  const previewShouldPlay = sequenceMode ? sequencePlaying : playing;
  const previewGlobalSeconds = (sequenceMode ? safeSequenceFrame : selectedStartFrame + frame) / fps;

  function clearDragState() {
    setDraggedSceneId(null);
    setDropTargetSceneId(null);
  }

  function handleSceneDragStart(event: DragEvent<HTMLButtonElement>, sceneId: string) {
    if (disabled || reordering) {
      event.preventDefault();
      return;
    }

    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", sceneId);
    setDraggedSceneId(sceneId);
  }

  function handleSceneDragOver(event: DragEvent<HTMLButtonElement>, sceneId: string) {
    if (!draggedSceneId || draggedSceneId === sceneId || disabled || reordering) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setDropTargetSceneId(sceneId);
  }

  function handleSceneDrop(event: DragEvent<HTMLButtonElement>, targetSceneId: string) {
    event.preventDefault();
    const sourceSceneId = event.dataTransfer.getData("text/plain") || draggedSceneId;

    if (!sourceSceneId || sourceSceneId === targetSceneId || disabled || reordering) {
      clearDragState();
      return;
    }

    const orderedScenes = [...scenes];
    const sourceIndex = orderedScenes.findIndex((scene) => scene.id === sourceSceneId);
    const targetIndex = orderedScenes.findIndex((scene) => scene.id === targetSceneId);

    if (sourceIndex < 0 || targetIndex < 0) {
      clearDragState();
      return;
    }

    const [movedScene] = orderedScenes.splice(sourceIndex, 1);
    if (!movedScene) {
      clearDragState();
      return;
    }
    const insertionIndex = sourceIndex < targetIndex ? targetIndex - 1 : targetIndex;
    orderedScenes.splice(insertionIndex, 0, movedScene);

    setReordering(true);
    void onReorderScenes(orderedScenes.map((scene) => scene.id))
      .catch(() => false)
      .finally(() => {
        setReordering(false);
        clearDragState();
      });
  }

  useEffect(() => {
    setFrameIndex(0);
    setPlaying(false);
    setSequenceMode(false);
    setSequencePlaying(false);
  }, [selectedSceneId]);

  useEffect(() => {
    const isActive = sequenceMode ? sequencePlaying : playing;
    if (!isActive) {
      masterAudioRef.current?.pause();
      sceneAudioRef.current?.pause();
      return;
    }

    if (masterVoiceoverUrl && masterAudioRef.current) {
      const audio = masterAudioRef.current;
      const targetTime = (sequenceMode ? safeSequenceFrame : selectedStartFrame + frame) / fps;
      if (Math.abs(audio.currentTime - targetTime) > .12) audio.currentTime = targetTime;
      void audio.play().catch(() => {
        setPreviewAudioError("The project voiceover could not be played. Press Play again to enable audio.");
      });
      return;
    }

    const sceneAudio = sceneAudioRef.current;
    if (sceneAudio && sceneAudioUrl) {
      const targetTime = previewLocalFrame / fps;
      if (Math.abs(sceneAudio.currentTime - targetTime) > .18) sceneAudio.currentTime = targetTime;
      void sceneAudio.play().catch(() => {
        setPreviewAudioError("The scene audio could not be played. Press Play again to enable audio.");
      });
    }
  }, [sequenceMode, sequencePlaying, playing, masterVoiceoverUrl, sceneAudioUrl, previewScene?.id]);

  useEffect(() => {
    const audio = masterMusicRef.current;
    if (!audio || !masterMusicUrl || masterMusicVolume <= 0) {
      audio?.pause();
      return;
    }

    const fadeInMultiplier = masterMusicFadeInSeconds > 0
      ? Math.min(1, previewGlobalSeconds / masterMusicFadeInSeconds)
      : 1;
    const remainingSeconds = Math.max(0, totalDuration - previewGlobalSeconds);
    const fadeOutMultiplier = masterMusicFadeOutSeconds > 0
      ? Math.min(1, remainingSeconds / masterMusicFadeOutSeconds)
      : 1;
    audio.volume = Math.max(0, Math.min(1, masterMusicVolume * fadeInMultiplier * fadeOutMultiplier));

    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      const target = previewGlobalSeconds % audio.duration;
      if (Math.abs(audio.currentTime - target) > .35 && !previewShouldPlay) audio.currentTime = target;
    }

    if (previewShouldPlay) {
      void audio.play().catch(() => setPreviewAudioError("The background music could not be played in preview. Check the selected audio asset."));
    } else {
      audio.pause();
    }
  }, [
    masterMusicUrl,
    masterMusicVolume,
    masterMusicFadeInSeconds,
    masterMusicFadeOutSeconds,
    previewShouldPlay,
    previewGlobalSeconds,
    totalDuration,
  ]);

  useEffect(() => {
    const activeLayerIds = new Set(masterAudioLayers.map((layer) => layer.id));
    for (const [id, audio] of audioLayerRefs.current.entries()) {
      if (!activeLayerIds.has(id)) audio.pause();
    }

    for (const layer of masterAudioLayers) {
      const audio = audioLayerRefs.current.get(layer.id);
      if (!audio) continue;
      const localSeconds = previewGlobalSeconds - layer.startSeconds;
      const loadedDuration = Number.isFinite(audio.duration) && audio.duration > 0
        ? Math.min(layer.durationSeconds, audio.duration)
        : layer.durationSeconds;
      if (localSeconds < 0 || localSeconds >= loadedDuration || layer.volume <= 0) {
        audio.pause();
        continue;
      }

      const fadeInMultiplier = layer.fadeInSeconds > 0
        ? Math.min(1, localSeconds / layer.fadeInSeconds)
        : 1;
      const remainingSeconds = Math.max(0, loadedDuration - localSeconds);
      const fadeOutMultiplier = layer.fadeOutSeconds > 0
        ? Math.min(1, remainingSeconds / layer.fadeOutSeconds)
        : 1;
      audio.volume = Math.max(0, Math.min(1, layer.volume * fadeInMultiplier * fadeOutMultiplier));
      if (Math.abs(audio.currentTime - localSeconds) > .22) audio.currentTime = localSeconds;

      if (previewShouldPlay) {
        void audio.play().catch(() => setPreviewAudioError("A sound-effect layer could not be played in preview. Check the uploaded audio asset."));
      } else {
        audio.pause();
      }
    }
  }, [masterAudioLayers, previewGlobalSeconds, previewShouldPlay]);

  useEffect(() => {
    if (!sequencePlaying) return;
    let animationFrame = 0;
    let startTime = 0;
    const baseFrame = safeSequenceFrame;
    const lastFrame = Math.max(0, sequenceFrameCount - 1);
    const tick = (now: number) => {
      let nextFrame: number;
      if (masterVoiceoverUrl && masterAudioRef.current) {
        const audio = masterAudioRef.current;
        nextFrame = Math.min(lastFrame, Math.floor(audio.currentTime * fps));
        if (audio.ended || nextFrame >= lastFrame) {
          setSequenceFrame(lastFrame);
          setSequencePlaying(false);
          return;
        }
      } else {
        if (startTime === 0) startTime = now;
        nextFrame = Math.min(lastFrame, baseFrame + Math.floor(((now - startTime) * fps) / 1000));
        if (nextFrame >= lastFrame) {
          setSequenceFrame(lastFrame);
          setSequencePlaying(false);
          return;
        }
      }
      setSequenceFrame((current) => current === nextFrame ? current : nextFrame);
      animationFrame = window.requestAnimationFrame(tick);
    };
    animationFrame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(animationFrame);
  }, [sequencePlaying, masterVoiceoverUrl, fps, sequenceFrameCount]);

  useEffect(() => {
    if (!playing) return;
    let animationFrame = 0;
    let startTime = 0;
    const baseFrame = frame;
    const lastFrame = Math.max(0, maxFrame);
    const tick = (now: number) => {
      let nextFrame: number;
      if (masterVoiceoverUrl && masterAudioRef.current) {
        const globalFrame = Math.floor(masterAudioRef.current.currentTime * fps);
        nextFrame = Math.max(0, Math.min(lastFrame, globalFrame - selectedStartFrame));
        if (masterAudioRef.current.ended || globalFrame >= selectedStartFrame + lastFrame) {
          setFrameIndex(lastFrame);
          setPlaying(false);
          return;
        }
      } else {
        if (startTime === 0) startTime = now;
        nextFrame = Math.min(lastFrame, baseFrame + Math.floor(((now - startTime) * fps) / 1000));
        if (nextFrame >= lastFrame) {
          setFrameIndex(lastFrame);
          setPlaying(false);
          return;
        }
      }
      setFrameIndex((current) => current === nextFrame ? current : nextFrame);
      animationFrame = window.requestAnimationFrame(tick);
    };
    animationFrame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(animationFrame);
  }, [playing, masterVoiceoverUrl, fps, maxFrame, selectedStartFrame]);

  useEffect(() => {
    const video = backgroundVideoRef.current;
    if (!video) return;
    if (!previewShouldPlay) {
      video.pause();
      if (Number.isFinite(video.duration) && video.duration > 0) {
        const targetTime = (previewLocalFrame / fps) % video.duration;
        if (Math.abs(video.currentTime - targetTime) > .08) video.currentTime = targetTime;
      }
      return;
    }
    if (video.paused) {
      const targetTime = Number.isFinite(video.duration) && video.duration > 0
        ? (previewLocalFrame / fps) % video.duration
        : previewLocalFrame / fps;
      try { video.currentTime = targetTime; } catch { /* video metadata is not ready yet */ }
      void video.play().catch(() => undefined);
    }
  }, [backgroundVideoUrl, previewScene?.id, previewShouldPlay, previewLocalFrame, fps]);

  const previewSource = useMemo(() => {
    if (!selectedScene || !previewScene) return null;

    const toRenderScene = (scene: ProjectScene) => {
      const sceneIndex = scenes.findIndex((item) => item.id === scene.id);
      const durationFrames = sceneFrameDurations[sceneIndex] ?? getSceneDurationFrames(scene, fps);
      const alignedScene = alignedSceneTimings?.[sceneIndex];
      return {
        id: scene.id,
        visualType: scene.visualType,
        kicker: scene.kicker ?? "TECHNOLOGY / EXPLAINED",
        headline: scene.headline?.trim() || scene.title,
        ...(scene.body ? { body: scene.body } : {}),
        ...(scene.narration.trim() && !(masterVoiceoverUrl && !alignedScene) ? {
          narration: scene.narration,
          captionSegments: alignedScene?.captionSegments ?? buildPreviewCaptionSegments(scene.narration, durationFrames / fps),
        } : {}),
        ...(scene.visualBrief ? { visualDirection: scene.visualBrief } : {}),
        durationFrames,
        ...(scene.accentColor ? { accentColor: scene.accentColor } : {}),
      };
    };

    const manifest: RenderManifest = {
      version: 1,
      width,
      height,
      fps,
      visualTemplate,
      scenes: sequenceMode ? scenes.map(toRenderScene) : [toRenderScene(selectedScene)],
    };

    const svg = createFrameSvg(manifest, sequenceMode ? safeSequenceFrame : frame, Boolean(backgroundImageUrl || backgroundVideoUrl));
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }, [visualTemplate, scenes, selectedScene, previewScene, sceneFrameDurations, alignedSceneTimings, masterVoiceoverUrl, width, height, fps, sequenceMode, safeSequenceFrame, frame, backgroundImageUrl, backgroundVideoUrl]);

  if (scenes.length === 0 || !selectedScene) {
    return (
      <section className="motion-editor-panel">
        <div className="timeline-empty">
          <span className="overline">SCENE PREVIEW / TIMELINE</span>
          <strong>No scenes to preview</strong>
          <p>Add a scene to start building the sequence.</p>
        </div>
      </section>
    );
  }

  return (
    <section className="motion-editor-panel">
      <div className="section-heading-row motion-editor-heading">
        <div>
          <p className="overline">MOTION EDITOR / LIVE PREVIEW</p>
          <h2>Scene timeline <span>{String(scenes.length).padStart(2, "0")}</span></h2>
        </div>
        <div className="timeline-total">
          <span>SEQUENCE DURATION</span>
          <strong>{formatDuration(totalDuration)}</strong>
        </div>
      </div>

      <div className="motion-editor-layout">
        <div className="scene-preview-column">
          <div className="scene-preview-stage">
            <div className="scene-preview-canvas" style={{ aspectRatio: `${width} / ${height}` }}>
              {backgroundVideoUrl ? (
                <video
                  ref={backgroundVideoRef}
                  key={backgroundVideoUrl}
                  className="scene-preview-background"
                  src={backgroundVideoUrl}
                  loop
                  muted
                  playsInline
                  preload="auto"
                  aria-hidden="true"
                />
              ) : backgroundImageUrl ? (
                <img className="scene-preview-background" src={backgroundImageUrl} alt="" />
              ) : null}
              {previewSource && (
                <img
                  className="scene-preview-render"
                  src={previewSource}
                  alt={`Frame preview for ${selectedScene.title}`}
                  draggable={false}
                />
              )}
            </div>
            <div className="scene-preview-overlay">
              <span>SCENE {String(previewSceneIndex + 1).padStart(2, "0")} / {String(scenes.length).padStart(2, "0")}</span>
              <span>{readableVisualType(previewScene?.visualType ?? selectedScene.visualType)}</span>
            </div>
          </div>

          <audio ref={masterAudioRef} src={masterVoiceoverUrl ?? undefined} preload="auto" crossOrigin="use-credentials" />
          <audio ref={masterMusicRef} src={masterMusicUrl ?? undefined} preload="auto" loop crossOrigin="use-credentials" />
          {masterAudioLayers.map((layer) => (
            <audio
              key={layer.id}
              ref={(element) => {
                if (element) audioLayerRefs.current.set(layer.id, element);
                else audioLayerRefs.current.delete(layer.id);
              }}
              src={layer.url}
              preload="auto"
              crossOrigin="use-credentials"
            />
          ))}
          <audio ref={sceneAudioRef} key={sceneAudioUrl ?? "no-scene-audio"} src={sceneAudioUrl ?? undefined} preload="auto" crossOrigin="use-credentials" />
          {previewAudioError && <p className="timeline-help">{previewAudioError}</p>}
          {masterVoiceoverUrl && !alignedSceneTimings && (
            <p className="timeline-help">Word-level preview sync is not available for this saved voiceover yet. Regenerate the master voiceover after the local Whisper aligner is installed; the preview will then use the saved audio timestamps.</p>
          )}
          <div className="scene-preview-controls">
            <div className="scene-preview-meta">
              <div><strong>{previewScene?.title ?? selectedScene.title}</strong><span>{sequenceMode ? "Full sequence" : `${(frameCount / fps).toFixed(1)} seconds`} · {fps} FPS</span></div>
              <span className="preview-timecode">{formatDuration((sequenceMode ? safeSequenceFrame : frame) / fps)}</span>
            </div>
            <div className="preview-control-actions">
              <button className="secondary-button" type="button" onClick={() => {
                setPlaying(false);
                setSequencePlaying(false);
                masterAudioRef.current?.pause();
                masterMusicRef.current?.pause();
                sceneAudioRef.current?.pause();
                if (sequenceMode) {
                  setSequenceFrame(0);
                  if (masterVoiceoverUrl && masterAudioRef.current) masterAudioRef.current.currentTime = 0;
                } else {
                  setFrameIndex(0);
                  if (masterVoiceoverUrl && masterAudioRef.current) {
                    masterAudioRef.current.currentTime = selectedStartFrame / fps;
                  }
                }
              }}>Restart</button>
              <button className="primary-button" type="button" onClick={() => {
                if (sequenceMode) {
                  if (!sequencePlaying && safeSequenceFrame >= sequenceFrameCount - 1) setSequenceFrame(0);
                  if (sequencePlaying) {
                    masterAudioRef.current?.pause();
                    masterMusicRef.current?.pause();
                    sceneAudioRef.current?.pause();
                  } else if (masterVoiceoverUrl && masterAudioRef.current) {
                    const startFrame = safeSequenceFrame >= sequenceFrameCount - 1 ? 0 : safeSequenceFrame;
                    masterAudioRef.current.currentTime = startFrame / fps;
                    void masterAudioRef.current.play().catch(() => setPreviewAudioError("The project voiceover could not be played. Press Play again to enable audio."));
                  } else if (sceneAudioRef.current) {
                    sceneAudioRef.current.currentTime = previewLocalFrame / fps;
                    void sceneAudioRef.current.play().catch(() => setPreviewAudioError("The scene audio could not be played. Press Play again to enable audio."));
                  }
                  setSequencePlaying(!sequencePlaying);
                  return;
                }
                setSequenceMode(false);
                if (playing) {
                  masterAudioRef.current?.pause();
                  masterMusicRef.current?.pause();
                  sceneAudioRef.current?.pause();
                } else if (masterVoiceoverUrl && masterAudioRef.current) {
                  masterAudioRef.current.currentTime = (selectedStartFrame + frame) / fps;
                  void masterAudioRef.current.play().catch(() => setPreviewAudioError("The project voiceover could not be played. Press Play again to enable audio."));
                } else if (sceneAudioRef.current) {
                  sceneAudioRef.current.currentTime = frame / fps;
                  void sceneAudioRef.current.play().catch(() => setPreviewAudioError("The scene audio could not be played. Press Play again to enable audio."));
                }
                setPlaying(!playing);
              }}>
                {sequenceMode ? (sequencePlaying ? "Pause sequence" : "Resume sequence") : (playing ? "Pause scene" : "Play scene")}
              </button>
              <button className="secondary-button" type="button" onClick={() => {
                setPlaying(false);
                const startFrame = safeSequenceFrame >= sequenceFrameCount - 1 ? 0 : safeSequenceFrame;
                setSequenceFrame(startFrame);
                setSequenceMode(true);
                setSequencePlaying(true);
                if (masterVoiceoverUrl && masterAudioRef.current) {
                  masterAudioRef.current.currentTime = startFrame / fps;
                  void masterAudioRef.current.play().catch(() => setPreviewAudioError("The project voiceover could not be played. Press Play sequence again."));
                } else if (sceneAudioRef.current) {
                  sceneAudioRef.current.currentTime = previewLocalFrame / fps;
                  void sceneAudioRef.current.play().catch(() => setPreviewAudioError("The scene audio could not be played. Press Play sequence again."));
                }
              }}>{sequenceMode ? "Restart sequence" : "Play sequence"}</button>
              <button className="secondary-button" type="button" onClick={() => onEditScene(previewScene ?? selectedScene)}>Edit scene</button>
            </div>
            <label className="preview-scrubber-label">
              <span>{sequenceMode ? "SEQUENCE" : "SCENE"} FRAME {String((sequenceMode ? safeSequenceFrame : frame) + 1).padStart(4, "0")} / {String(sequenceMode ? sequenceFrameCount : frameCount).padStart(4, "0")}</span>
              <input
                type="range"
                min={0}
                max={Math.max(0, (sequenceMode ? sequenceFrameCount : frameCount) - 1)}
                step={1}
                value={sequenceMode ? safeSequenceFrame : frame}
                onChange={(event) => {
                  const nextFrame = Number(event.target.value);
                  setPlaying(false);
                  setSequencePlaying(false);
                  masterAudioRef.current?.pause();
                  sceneAudioRef.current?.pause();
                  if (sequenceMode) {
                    setSequenceFrame(nextFrame);
                    if (masterVoiceoverUrl && masterAudioRef.current) masterAudioRef.current.currentTime = nextFrame / fps;
                  } else {
                    setFrameIndex(nextFrame);
                    if (masterVoiceoverUrl && masterAudioRef.current) masterAudioRef.current.currentTime = (selectedStartFrame + nextFrame) / fps;
                  }
                }}
                aria-label={sequenceMode ? "Scrub full sequence preview" : "Scrub selected scene preview"}
              />
            </label>
          </div>
        </div>

        <div className="timeline-column">
          <div className="timeline-column-heading">
            <div><span className="overline">EDITABLE SEQUENCE</span><strong>Scenes in playback order</strong></div>
            <span>{reordering ? "Saving order…" : disabled ? "Reordering unavailable" : "Drag clips to reorder"}</span>
          </div>
          <div className="timeline-ruler">
            <span>00:00</span>
            <span>{formatDuration(totalDuration / 2)}</span>
            <span>{formatDuration(totalDuration)}</span>
          </div>
          <div className="timeline-track" role="group" aria-label="Scene timeline">
            {scenes.map((scene, index) => {
              const active = scene.id === (sequenceMode ? previewScene?.id : selectedScene.id);
              return (
                <button
                  className={`timeline-clip${active ? " is-selected" : ""}${sequenceMode && sequencePlaying && active ? " is-sequence-playing" : ""}${draggedSceneId === scene.id ? " is-dragging" : ""}${dropTargetSceneId === scene.id ? " is-drop-target" : ""}`}
                  key={scene.id}
                  type="button"
                  draggable={!disabled && !reordering}
                  disabled={disabled || reordering}
                  onDragStart={(event) => handleSceneDragStart(event, scene.id)}
                  onDragOver={(event) => handleSceneDragOver(event, scene.id)}
                  onDrop={(event) => handleSceneDrop(event, scene.id)}
                  onDragEnd={clearDragState}
                  onDragLeave={() => { if (dropTargetSceneId === scene.id) setDropTargetSceneId(null); }}
                  onClick={() => {
                    setSelectedSceneId(scene.id);
                    setFrameIndex(0);
                    setPlaying(false);
                    setSequencePlaying(false);
                    setSequenceMode(false);
                  }}
                  style={{ flexGrow: Math.max(1, scene.durationSeconds), flexBasis: 0 }}
                  aria-pressed={active}
                  aria-label={`Select scene ${index + 1}: ${scene.title}`}
                >
                  <span>SCENE {String(index + 1).padStart(2, "0")}</span>
                  <strong>{scene.title}</strong>
                  <small>{scene.durationSeconds.toFixed(1)}s · {readableVisualType(scene.visualType)}</small>
                </button>
              );
            })}
          </div>
          <div className="timeline-selected-note">
            <span className="timeline-live-dot" />
            <div><strong>{previewScene?.title ?? selectedScene.title}</strong><small>{sequenceMode ? `Sequence scene ${previewSceneIndex + 1} of ${scenes.length}` : `Selected scene · ${selectedScene.durationSeconds.toFixed(1)} seconds`}</small></div>
          </div>
          <p className="timeline-help">Play sequence to review every scene continuously, or Play scene to inspect the selected clip. Drag clips to change playback order; keyboard and touch users can use Move Up and Move Down below.</p>
        </div>
      </div>
    </section>
  );
}

function readableVisualType(value: string): string {
  return value.toLowerCase().replaceAll("_", " ");
}
