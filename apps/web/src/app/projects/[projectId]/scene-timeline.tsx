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
  const [draggedSceneId, setDraggedSceneId] = useState<string | null>(null);
  const [dropTargetSceneId, setDropTargetSceneId] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);

  useEffect(() => {
    if (scenes.length === 0) {
      setSelectedSceneId("");
      setFrameIndex(0);
      setPlaying(false);
      return;
    }

    if (!scenes.some((scene) => scene.id === selectedSceneId)) {
      setSelectedSceneId(scenes[0]?.id ?? "");
      setFrameIndex(0);
      setPlaying(false);
    }
  }, [scenes, selectedSceneId]);

  const selectedScene = scenes.find((scene) => scene.id === selectedSceneId) ?? scenes[0];
  const frameCount = selectedScene ? getSceneDurationFrames(selectedScene, fps) : 1;
  const maxFrame = frameCount - 1;
  const frame = Math.min(frameIndex, maxFrame);
  const selectedIndex = selectedScene ? scenes.findIndex((scene) => scene.id === selectedScene.id) : -1;
  const backgroundAssignment = selectedScene?.assets.find((assignment) => assignment.asset.type === "IMAGE");
  const backgroundImageUrl = backgroundAssignment ? getAssetContentUrl(backgroundAssignment.assetId) : null;
  const totalDuration = scenes.reduce((sum, scene) => sum + scene.durationSeconds, 0);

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
  }, [selectedSceneId]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setFrameIndex((current) => (current >= maxFrame ? 0 : current + 1));
    }, Math.max(16, Math.round(1000 / fps)));
    return () => window.clearInterval(timer);
  }, [playing, maxFrame, fps]);

  const previewSource = useMemo(() => {
    if (!selectedScene) return null;

    const manifest: RenderManifest = {
      version: 1,
      width,
      height,
      fps,
      scenes: [{
        id: selectedScene.id,
        visualType: selectedScene.visualType,
        kicker: selectedScene.kicker ?? "ANITHIUM / MOTION STUDIO",
        headline: selectedScene.headline?.trim() || selectedScene.title,
        ...(selectedScene.body ? { body: selectedScene.body } : {}),
        durationFrames: frameCount,
        ...(selectedScene.accentColor ? { accentColor: selectedScene.accentColor } : {}),
      }],
    };

    const svg = createFrameSvg(manifest, frame, Boolean(backgroundImageUrl));
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }, [selectedScene, width, height, fps, frameCount, frame, backgroundImageUrl]);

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
              {backgroundImageUrl && (
                <img className="scene-preview-background" src={backgroundImageUrl} alt="" />
              )}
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
              <span>SCENE {String(selectedIndex + 1).padStart(2, "0")}</span>
              <span>{readableVisualType(selectedScene.visualType)}</span>
            </div>
          </div>

          <div className="scene-preview-controls">
            <div className="scene-preview-meta">
              <div><strong>{selectedScene.title}</strong><span>{selectedScene.durationSeconds.toFixed(1)} seconds · {fps} FPS</span></div>
              <span className="preview-timecode">{formatDuration(frame / fps)}</span>
            </div>
            <div className="preview-control-actions">
              <button className="secondary-button" type="button" onClick={() => { setFrameIndex(0); setPlaying(false); }}>Restart</button>
              <button className="primary-button" type="button" onClick={() => setPlaying((current) => !current)}>
                {playing ? "Pause preview" : "Play preview"}
              </button>
              <button className="secondary-button" type="button" onClick={() => onEditScene(selectedScene)}>Edit scene</button>
            </div>
            <label className="preview-scrubber-label">
              <span>FRAME {String(frame + 1).padStart(4, "0")} / {String(frameCount).padStart(4, "0")}</span>
              <input
                type="range"
                min={0}
                max={maxFrame}
                step={1}
                value={frame}
                onChange={(event) => { setFrameIndex(Number(event.target.value)); setPlaying(false); }}
                aria-label="Scrub selected scene preview"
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
              const active = scene.id === selectedScene.id;
              return (
                <button
                  className={`timeline-clip${active ? " is-selected" : ""}${draggedSceneId === scene.id ? " is-dragging" : ""}${dropTargetSceneId === scene.id ? " is-drop-target" : ""}`}
                  key={scene.id}
                  type="button"
                  draggable={!disabled && !reordering}
                  disabled={disabled || reordering}
                  onDragStart={(event) => handleSceneDragStart(event, scene.id)}
                  onDragOver={(event) => handleSceneDragOver(event, scene.id)}
                  onDrop={(event) => handleSceneDrop(event, scene.id)}
                  onDragEnd={clearDragState}
                  onDragLeave={() => { if (dropTargetSceneId === scene.id) setDropTargetSceneId(null); }}
                  onClick={() => { setSelectedSceneId(scene.id); setFrameIndex(0); setPlaying(false); }}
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
            <div><strong>{selectedScene.title}</strong><small>Selected scene · {selectedScene.durationSeconds.toFixed(1)} seconds</small></div>
          </div>
          <p className="timeline-help">Drag a clip onto another clip to change playback order. The new order is saved as a project version. For keyboard or touch controls, use the Move Up and Move Down actions in the scene list below.</p>
        </div>
      </div>
    </section>
  );
}

function readableVisualType(value: string): string {
  return value.toLowerCase().replaceAll("_", " ");
}
