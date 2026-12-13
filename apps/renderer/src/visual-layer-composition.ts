import type { RenderVisualLayer } from "@anithium/shared";

export type VisualLayerFrameState = {
  left: number;
  top: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
};

export function getVisualLayerFrameState(
  layer: RenderVisualLayer,
  canvasWidth: number,
  canvasHeight: number,
  localFrame: number,
  fps: number,
): VisualLayerFrameState | null {
  if (fps <= 0 || canvasWidth <= 0 || canvasHeight <= 0) return null;

  const time = localFrame / fps;
  const endSeconds = layer.startSeconds + layer.durationSeconds;
  if (time < layer.startSeconds || time >= endSeconds) return null;

  const elapsed = time - layer.startSeconds;
  const remaining = endSeconds - time;
  const enterDuration = Math.min(0.42, layer.durationSeconds * 0.28);
  const exitDuration = Math.min(0.36, layer.durationSeconds * 0.24);
  const enterProgress = Math.max(0, Math.min(1, elapsed / Math.max(0.001, enterDuration)));
  const exitProgress = Math.max(0, Math.min(1, remaining / Math.max(0.001, exitDuration)));
  const easeOut = (value: number) => 1 - Math.pow(1 - value, 3);
  const entered = easeOut(enterProgress);
  const exiting = easeOut(exitProgress);

  let scale = 1;
  let opacity = layer.opacity;
  let offsetX = 0;
  let offsetY = 0;
  let rotation = layer.rotation;

  switch (layer.entrance) {
    case "FADE":
      opacity *= entered;
      break;
    case "POP":
      scale *= 0.68 + 0.32 * entered + 0.035 * Math.sin(enterProgress * Math.PI);
      break;
    case "SCALE_IN":
      scale *= 0.58 + 0.42 * entered;
      break;
    case "SLIDE_UP":
      offsetY += (1 - entered) * canvasHeight * 0.12;
      break;
    case "SLIDE_LEFT":
      offsetX += (1 - entered) * canvasWidth * 0.12;
      break;
    case "ROTATE_IN":
      rotation -= (1 - entered) * 22;
      scale *= 0.86 + 0.14 * entered;
      break;
    case "NONE":
      break;
  }

  switch (layer.exit) {
    case "FADE":
      opacity *= exiting;
      break;
    case "SCALE_OUT":
      scale *= 0.62 + 0.38 * exiting;
      break;
    case "SLIDE_DOWN":
      offsetY += (1 - exiting) * canvasHeight * 0.1;
      break;
    case "NONE":
      break;
  }

  switch (layer.loop) {
    case "FLOAT":
      offsetY += Math.sin(elapsed * Math.PI * 2 * 0.7) * canvasHeight * 0.012;
      break;
    case "PULSE":
      scale *= 1 + Math.sin(elapsed * Math.PI * 2 * 1.1) * 0.035;
      break;
    case "ORBIT":
      offsetX += Math.cos(elapsed * Math.PI * 2 * 0.42) * canvasWidth * 0.018;
      offsetY += Math.sin(elapsed * Math.PI * 2 * 0.42) * canvasHeight * 0.018;
      break;
    case "NONE":
      break;
  }

  const width = Math.max(1, Math.min(canvasWidth, Math.round(layer.width * canvasWidth * scale)));
  const height = Math.max(1, Math.min(canvasHeight, Math.round(layer.height * canvasHeight * scale)));
  const centerX = (layer.x + layer.width / 2) * canvasWidth + offsetX;
  const centerY = (layer.y + layer.height / 2) * canvasHeight + offsetY;
  const left = Math.max(0, Math.min(canvasWidth - width, Math.round(centerX - width / 2)));
  const top = Math.max(0, Math.min(canvasHeight - height, Math.round(centerY - height / 2)));

  return {
    left,
    top,
    width,
    height,
    rotation: Math.max(-180, Math.min(180, rotation)),
    opacity: Math.max(0, Math.min(1, opacity)),
  };
}
