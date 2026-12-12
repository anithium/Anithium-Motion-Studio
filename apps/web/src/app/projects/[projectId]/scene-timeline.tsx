"use client";

import { useEffect, useMemo, useState, type DragEvent } from "react";
import { createFrameSvg } from "@anithium/renderer/svg";
import type { RenderManifest } from "@anithium/shared";
import { getAssetContentUrl } from "../../../lib/api/assets";
import type { ProjectScene } from "../../../lib/api/projects";

type SceneTimelineProps = {
  scenes: ProjectScene[];
  width: number;
  height: number;
  fps: number;
  onEditScene: (scene: ProjectScene) => void;
  onReorderScenes: (sceneIds: string[]) => Promise<boolean>;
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

export function SceneTimeline({ scenes, width, height, fps, onEditScene, onReorderScenes, disabled = false }: SceneTimelineProps) {
  const [selectedSceneId, setSelectedSceneId] = useState(scenes[0]?.id ?? "");
  const [frameIndex, setFrameIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [sequenceMode, setSequenceMode] = useState(false);
  const [sequencePlaying, setSequencePlaying] = useState(false);
  const [sequenceFrame, setSequenceFrame] = useState(0);
  const [draggedSceneId, setDraggedSceneId] = useState<string | null>(null);
  const [dropTargetSceneId, setDropTargetSceneId] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);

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
  const frameCount = selectedScene ? getSceneDurationFrames(selectedScene, fps) : 1;
  const maxFrame = frameCount - 1;
  const frame = Math.min(frameIndex, maxFrame);
  const selectedIndex = selectedScene ? scenes.findIndex((scene) => scene.id === selectedScene.id) : -1;
  const totalDuration = scenes.reduce((sum, scene) => sum + scene.durationSeconds, 0);
  const sequenceFrameCount = scenes.reduce((sum, scene) => sum + getSceneDurationFrames(scene, fps), 0);
  const safeSequenceFrame = Math.min(sequenceFrame, Math.max(0, sequenceFrameCount - 1));

  const sequencePosition = useMemo(() => {
    let cursor = 0;
    for (let index = 0; index < scenes.length; index += 1) {
      const scene = scenes[index];
      if (!scene) continue;
      const durationFrames = getSceneDurationFrames(scene, fps);
      if (safeSequenceFrame < cursor + durationFrames) {
        return { scene, sceneIndex: index, localFrame: safeSequenceFrame - cursor };
      }
      cursor += durationFrames;
    }
    const lastScene = scenes[scenes.length - 1];
    return lastScene
      ? { scene: lastScene, sceneIndex: scenes.length - 1, localFrame: getSceneDurationFrames(lastScene, fps) - 1 }
      : null;
  }, [scenes, fps, safeSequenceFrame]);

  const previewScene = sequenceMode ? sequencePosition?.scene ?? selectedScene : selectedScene;
  const previewSceneIndex = sequenceMode ? sequencePosition?.sceneIndex ?? selectedIndex : selectedIndex;
  const backgroundAssignment = previewScene?.assets.find((assignment) => assignment.asset.type === "IMAGE");
  const backgroundVideoAssignment = previewScene?.assets.find((assignment) => assignment.asset.type === "VIDEO");
  const backgroundImageUrl = backgroundAssignment ? getAssetContentUrl(backgroundAssignment.assetId) : null;
  const backgroundVideoUrl = backgroundVideoAssignment ? getAssetContentUrl(backgroundVideoAssignment.assetId) : null;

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
    if (!sequencePlaying) return;
    const timer = window.setInterval(() => {
      setSequenceFrame((current) => Math.min(current + 1, Math.max(0, sequenceFrameCount - 1)));
    }, Math.max(16, Math.round(1000 / fps)));
    return () => window.clearInterval(timer);
  }, [sequencePlaying, sequenceFrameCount, fps]);

  useEffect(() => {
    if (sequenceFrameCount > 0 && sequenceFrame >= sequenceFrameCount - 1) {
      setSequencePlaying(false);
    }
  }, [sequenceFrame, sequenceFrameCount]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setFrameIndex((current) => (current >= maxFrame ? 0 : current + 1));
    }, Math.max(16, Math.round(1000 / fps)));
    return () => window.clearInterval(timer);
  }, [playing, maxFrame, fps]);

  const previewSource = useMemo(() => {
    if (!selectedScene || !previewScene) return null;

    const toRenderScene = (scene: ProjectScene) => ({
      id: scene.id,
      visualType: scene.visualType,
      kicker: scene.kicker ?? "ANITHIUM / MOTION STUDIO",
      headline: scene.headline?.trim() || scene.title,
      ...(scene.body ? { body: scene.body } : {}),
      ...(scene.narration.trim() ? { narration: scene.narration } : {}),
      durationFrames: getSceneDurationFrames(scene, fps),
      ...(scene.accentColor ? { accentColor: scene.accentColor } : {}),
    });

    const manifest: RenderManifest = {
      version: 1,
      width,
      height,
      fps,
      scenes: sequenceMode ? scenes.map(toRenderScene) : [toRenderScene(selectedScene)],
    };

    const svg = createFrameSvg(manifest, sequenceMode ? safeSequenceFrame : frame, Boolean(backgroundImageUrl || backgroundVideoUrl));
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }, [scenes, selectedScene, previewScene, width, height, fps, sequenceMode, safeSequenceFrame, frame, backgroundImageUrl, backgroundVideoUrl]);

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
                  key={backgroundVideoUrl}
                  className="scene-preview-background"
                  src={backgroundVideoUrl}
                  autoPlay
                  loop
                  muted
                  playsInline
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

          <div className="scene-preview-controls">
            <div className="scene-preview-meta">
              <div><strong>{previewScene?.title ?? selectedScene.title}</strong><span>{sequenceMode ? "Full sequence" : `${selectedScene.durationSeconds.toFixed(1)} seconds`} · {fps} FPS</span></div>
              <span className="preview-timecode">{formatDuration((sequenceMode ? safeSequenceFrame : frame) / fps)}</span>
            </div>
            <div className="preview-control-actions">
              <button className="secondary-button" type="button" onClick={() => {
                setPlaying(false);
                if (sequenceMode) setSequenceFrame(0);
                else setFrameIndex(0);
              }}>Restart</button>
              <button className="primary-button" type="button" onClick={() => {
                if (sequenceMode) {
                  if (!sequencePlaying && safeSequenceFrame >= sequenceFrameCount - 1) {
                    setSequenceFrame(0);
                  }
                  setSequencePlaying(!sequencePlaying);
                  return;
                }
                setSequenceMode(false);
                setPlaying((current) => !current);
              }}>
                {sequenceMode ? (sequencePlaying ? "Pause sequence" : "Resume sequence") : (playing ? "Pause scene" : "Play scene")}
              </button>
              <button className="secondary-button" type="button" onClick={() => {
                setPlaying(false);
                if (safeSequenceFrame >= sequenceFrameCount - 1) setSequenceFrame(0);
                setSequenceMode(true);
                setSequencePlaying(true);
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
                  if (sequenceMode) {
                    setSequenceFrame(nextFrame);
                    setSequencePlaying(false);
                  } else {
                    setFrameIndex(nextFrame);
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
