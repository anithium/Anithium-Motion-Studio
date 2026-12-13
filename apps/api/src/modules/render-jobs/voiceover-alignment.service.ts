import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RenderManifest, RenderScene } from "@anithium/shared";

export type TimedSpeechWord = {
  text: string;
  startSeconds: number;
  endSeconds: number;
};

type SourceWord = TimedSpeechWord & { sceneIndex: number };

function parseSrtTime(value: string): number | null {
  const match = /^(\d{2}):(\d{2}):(\d{2}),(\d{3})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  const milliseconds = Number(match[4]);
  return hours * 3600 + minutes * 60 + seconds + milliseconds / 1000;
}

/** Parse Whisper's SRT output, including multi-word segments from non-word-split models. */
export function parseWhisperSrt(input: string): TimedSpeechWord[] {
  const words: TimedSpeechWord[] = [];
  const blocks = input.replace(/\r/g, "").trim().split(/\n\s*\n/);

  for (const block of blocks) {
    const lines = block.split("\n").map((line) => line.trim()).filter(Boolean);
    const timingLineIndex = lines.findIndex((line) => line.includes("-->"));
    if (timingLineIndex < 0) continue;

    const timingParts = lines[timingLineIndex]?.split("-->").map((part) => part.trim()) ?? [];
    if (timingParts.length !== 2) continue;
    const startSeconds = parseSrtTime(timingParts[0] ?? "");
    const endSeconds = parseSrtTime(timingParts[1] ?? "");
    if (startSeconds === null || endSeconds === null || endSeconds <= startSeconds) continue;

    const text = lines.slice(timingLineIndex + 1).join(" ")
      .replace(/<[^>]*>/g, "")
      .replace(/\s+/g, " ")
      .trim();
    const tokens = text.split(" ").filter(Boolean);
    if (tokens.length === 0) continue;

    const totalWeight = tokens.reduce((sum, token) => sum + Math.max(1, token.length), 0);
    let cursor = startSeconds;
    for (const [index, token] of tokens.entries()) {
      const weight = Math.max(1, token.length);
      const tokenStart = cursor;
      const tokenEnd = index === tokens.length - 1
        ? endSeconds
        : Math.min(endSeconds, tokenStart + ((endSeconds - startSeconds) * weight / totalWeight));
      words.push({
        text: token,
        startSeconds: tokenStart,
        endSeconds: Math.max(tokenStart + 0.01, tokenEnd),
      });
      cursor = tokenEnd;
    }
  }

  return words.sort((left, right) => left.startSeconds - right.startSeconds);
}

function normalizeToken(value: string): string {
  return value.toLocaleLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, "");
}

function tokenSubstitutionCost(left: string, right: string): number {
  const a = normalizeToken(left);
  const b = normalizeToken(right);
  if (a && a === b) return 0;
  if (a && b && (a.startsWith(b) || b.startsWith(a))) return 0.35;
  return 0.82;
}

function splitSourceWords(scenes: RenderScene[]): SourceWord[] {
  return scenes.flatMap((scene, sceneIndex) =>
    (scene.narration ?? "").trim().split(/\s+/).filter(Boolean).map((word) => ({
      text: word,
      startSeconds: 0,
      endSeconds: 0,
      sceneIndex,
    })),
  );
}

/**
 * Align the original scene script to local Whisper word timestamps. The
 * transcript is used for timing only; final captions keep the user's narration.
 * A bounded edit-distance pass tolerates small ASR insertions/deletions.
 */
function alignSourceWords(
  sourceWords: SourceWord[],
  transcriptWords: TimedSpeechWord[],
  durationSeconds: number,
): SourceWord[] {
  if (sourceWords.length === 0 || transcriptWords.length === 0) return sourceWords;

  const rowSize = transcriptWords.length + 1;
  const cellCount = (sourceWords.length + 1) * rowSize;
  if (cellCount > 2_500_000) return sourceWords;

  const costs = new Float32Array(cellCount);
  const operations = new Uint8Array(cellCount);
  const deletionCost = 0.95;
  const insertionCost = 0.55;

  for (let i = 1; i <= sourceWords.length; i += 1) {
    costs[i * rowSize] = i * deletionCost;
    operations[i * rowSize] = 2;
  }
  for (let j = 1; j <= transcriptWords.length; j += 1) {
    costs[j] = j * insertionCost;
    operations[j] = 3;
  }

  for (let i = 1; i <= sourceWords.length; i += 1) {
    for (let j = 1; j <= transcriptWords.length; j += 1) {
      const cell = i * rowSize + j;
      const diagonal = (costs[(i - 1) * rowSize + (j - 1)] ?? 0) +
        tokenSubstitutionCost(sourceWords[i - 1]?.text ?? "", transcriptWords[j - 1]?.text ?? "");
      const deletion = (costs[(i - 1) * rowSize + j] ?? 0) + deletionCost;
      const insertion = (costs[i * rowSize + (j - 1)] ?? 0) + insertionCost;
      const minimum = Math.min(diagonal, deletion, insertion);
      costs[cell] = minimum;
      operations[cell] = minimum === diagonal ? 1 : minimum === deletion ? 2 : 3;
    }
  }

  const aligned: Array<TimedSpeechWord | undefined> = new Array(sourceWords.length);
  let i = sourceWords.length;
  let j = transcriptWords.length;
  while (i > 0 || j > 0) {
    const operation = operations[i * rowSize + j];
    if (i > 0 && j > 0 && operation === 1) {
      aligned[i - 1] = transcriptWords[j - 1];
      i -= 1;
      j -= 1;
    } else if (i > 0 && (j === 0 || operation === 2)) {
      i -= 1;
    } else if (j > 0) {
      j -= 1;
    } else {
      break;
    }
  }

  const knownIndices = aligned
    .map((word, index) => word ? index : -1)
    .filter((index) => index >= 0);

  if (knownIndices.length === 0) return sourceWords;

  const result = sourceWords.map((word, index) => {
    const current = aligned[index];
    if (current) return { ...word, startSeconds: current.startSeconds, endSeconds: current.endSeconds };

    const previousIndex = [...knownIndices].reverse().find((known) => known < index);
    const nextIndex = knownIndices.find((known) => known > index);
    if (previousIndex !== undefined && nextIndex !== undefined) {
      const previous = aligned[previousIndex]!;
      const next = aligned[nextIndex]!;
      const ratio = (index - previousIndex) / (nextIndex - previousIndex);
      const interpolated = previous.endSeconds + (next.startSeconds - previous.endSeconds) * ratio;
      return { ...word, startSeconds: interpolated, endSeconds: interpolated + 0.08 };
    }
    if (nextIndex !== undefined) {
      const next = aligned[nextIndex]!;
      const offset = (nextIndex - index) * 0.16;
      return { ...word, startSeconds: Math.max(0, next.startSeconds - offset), endSeconds: Math.max(0.04, next.startSeconds - offset + 0.12) };
    }
    const previous = aligned[previousIndex ?? knownIndices[knownIndices.length - 1]!]!;
    const offset = (index - (previousIndex ?? knownIndices[knownIndices.length - 1]!)) * 0.16;
    return { ...word, startSeconds: Math.min(durationSeconds - 0.04, previous.endSeconds + offset), endSeconds: Math.min(durationSeconds, previous.endSeconds + offset + 0.12) };
  });

  let previousEnd = 0;
  return result.map((word) => {
    const startSeconds = Math.max(previousEnd, Math.min(durationSeconds, word.startSeconds));
    const endSeconds = Math.max(startSeconds + 0.035, Math.min(durationSeconds, word.endSeconds));
    previousEnd = endSeconds;
    return { ...word, startSeconds, endSeconds };
  });
}

function buildCaptionSegments(words: SourceWord[], sceneStart: number, sceneEnd: number) {
  const segments: Array<{ text: string; startSeconds: number; endSeconds: number }> = [];
  let current: SourceWord[] = [];

  const flush = () => {
    if (current.length === 0) return;
    const first = current[0]!;
    const last = current[current.length - 1]!;
    segments.push({
      text: current.map((word) => word.text).join(" "),
      startSeconds: Math.max(0, first.startSeconds - sceneStart),
      endSeconds: Math.max(0.04, Math.min(sceneEnd - sceneStart, last.endSeconds - sceneStart)),
    });
    current = [];
  };

  for (const word of words) {
    const previous = current[current.length - 1];
    const gap = previous ? word.startSeconds - previous.endSeconds : 0;
    if (
      current.length >= 6 ||
      (previous && /[.!?]$/.test(previous.text)) ||
      (previous && gap > 0.55)
    ) {
      flush();
    }
    current.push(word);
  }
  flush();
  return segments;
}

function fitFramesToTotal(durations: number[], totalFrames: number): number[] {
  if (durations.length === 0) return [];
  const target = Math.max(durations.length, totalFrames);
  const totalDuration = durations.reduce((sum, duration) => sum + Math.max(0.04, duration), 0);
  const exact = durations.map((duration) => (Math.max(0.04, duration) / totalDuration) * target);
  const frames = exact.map((duration) => Math.max(1, Math.floor(duration)));
  let delta = target - frames.reduce((sum, value) => sum + value, 0);
  const remainders = exact
    .map((value, index) => ({ index, remainder: value - Math.floor(value) }))
    .sort((left, right) => right.remainder - left.remainder);

  let cursor = 0;
  while (delta > 0) {
    const item = remainders[cursor % remainders.length];
    if (item) frames[item.index] = (frames[item.index] ?? 1) + 1;
    cursor += 1;
    delta -= 1;
  }
  while (delta < 0) {
    const index = frames.map((value, itemIndex) => ({ value, index: itemIndex }))
      .filter((item) => item.value > 1)
      .sort((left, right) => right.value - left.value)[0]?.index;
    if (index === undefined) break;
    frames[index] = (frames[index] ?? 1) - 1;
    delta += 1;
  }
  return frames;
}

export function alignVoiceoverManifest(
  manifest: RenderManifest,
  transcriptWords: TimedSpeechWord[],
): RenderManifest {
  const trackDuration = manifest.voiceoverTrack?.durationSeconds;
  if (!trackDuration || trackDuration <= 0 || transcriptWords.length === 0) return manifest;

  const sourceWords = splitSourceWords(manifest.scenes);
  if (sourceWords.length === 0) return manifest;
  const alignedWords = alignSourceWords(sourceWords, transcriptWords, trackDuration);
  const byScene = manifest.scenes.map(() => [] as SourceWord[]);

  for (const word of alignedWords) byScene[word.sceneIndex]?.push(word);

  if (byScene.some((words) => words.length === 0)) return manifest;

  const boundaries = new Array<number>(manifest.scenes.length + 1).fill(0);
  boundaries[0] = 0;
  boundaries[manifest.scenes.length] = trackDuration;

  for (let index = 1; index < manifest.scenes.length; index += 1) {
    const previousWords = byScene[index - 1]!;
    const nextWords = byScene[index]!;
    const left = previousWords[previousWords.length - 1]!.endSeconds;
    const right = nextWords[0]!.startSeconds;
    const boundary = (left + right) / 2;
    boundaries[index] = Math.max(
      boundaries[index - 1]! + 0.08,
      Math.min(trackDuration - (manifest.scenes.length - index) * 0.08, boundary),
    );
  }

  const durations = manifest.scenes.map((_, index) => boundaries[index + 1]! - boundaries[index]!);
  const totalFrames = Math.max(manifest.scenes.length, Math.round(trackDuration * manifest.fps));
  const fittedFrames = fitFramesToTotal(durations, totalFrames);

  const scenes = manifest.scenes.map((scene, index) => {
    const start = boundaries[index]!;
    const end = boundaries[index + 1]!;
    const captionSegments = buildCaptionSegments(byScene[index]!, start, end);
    return {
      ...scene,
      durationFrames: fittedFrames[index] ?? scene.durationFrames,
      captionSegments,
    };
  });

  return { ...manifest, scenes };
}

function runWhisper(
  command: string,
  modelPath: string,
  audioPath: string,
  outputPrefix: string,
  threads: number,
  signal?: AbortSignal,
): Promise<void> {
  return new Promise((resolvePromise, reject) => {
    if (signal?.aborted) {
      const error = new Error("Render cancelled by user.");
      error.name = "AbortError";
      reject(error);
      return;
    }

    const child = spawn(command, [
      "-m", modelPath,
      "-f", audioPath,
      "-ml", "1",
      "-osrt",
      "-of", outputPrefix,
      "-t", String(threads),
      "-ng",
      "-np",
    ], { stdio: ["ignore", "ignore", "pipe"] });

    let stderr = "";
    let timedOut = false;
    const timeoutError = new Error("Local Whisper alignment exceeded its time limit.");
    const timeout = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
    }, 180000);
    timeout.unref();

    const onAbort = () => child.kill("SIGTERM");
    signal?.addEventListener("abort", onAbort, { once: true });

    child.stderr?.setEncoding("utf8");
    child.stderr?.on("data", (chunk: string) => { stderr = (stderr + chunk).slice(-5000); });
    child.on("error", (error) => {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", onAbort);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", onAbort);
      if (signal?.aborted) {
        const error = new Error("Render cancelled by user.");
        error.name = "AbortError";
        reject(error);
      } else if (timedOut) {
        reject(timeoutError);
      } else if (code === 0) {
        resolvePromise();
      } else {
        reject(new Error("Whisper alignment failed: " + stderr));
      }
    });

  });
}

export async function alignProjectVoiceoverLocally(
  manifest: RenderManifest,
  audioBuffer: Buffer,
  settings: { command: string; modelPath: string; threads: number; signal?: AbortSignal },
): Promise<RenderManifest> {
  if (!manifest.voiceoverTrack || !settings.command || !settings.modelPath) return manifest;

  const directory = await mkdtemp(join(tmpdir(), "anithium-whisper-align-"));
  const audioPath = join(directory, "master-voiceover.wav");
  const outputPrefix = join(directory, "alignment");
  const srtPath = outputPrefix + ".srt";

  try {
    if (settings.signal?.aborted) {
      const error = new Error("Render cancelled by user.");
      error.name = "AbortError";
      throw error;
    }
    await writeFile(audioPath, audioBuffer, { flag: "wx" });
    await runWhisper(settings.command, settings.modelPath, audioPath, outputPrefix, settings.threads, settings.signal);
    const srt = await readFile(srtPath, "utf8");
    const transcriptWords = parseWhisperSrt(srt);
    return alignVoiceoverManifest(manifest, transcriptWords);
  } catch (error) {
    if (settings.signal?.aborted || (error instanceof Error && error.name === "AbortError")) {
      const cancellation = new Error("Render cancelled by user.");
      cancellation.name = "AbortError";
      throw cancellation;
    }
    console.warn(
      "Local speech alignment was unavailable; the render will use estimated caption timing:",
      error instanceof Error ? error.message : String(error),
    );
    return manifest;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
