export const sfxCueKinds = [
  "WHOOSH",
  "IMPACT",
  "DIGITAL",
  "GLITCH",
  "TICK",
  "RISER",
  "PULSE",
] as const;

export type SfxCueKind = (typeof sfxCueKinds)[number];

export type ProceduralSfx = {
  buffer: Buffer;
  durationSeconds: number;
};

const sampleRate = 48_000;
const channelCount = 2;
const bytesPerSample = 2;
const durations: Record<SfxCueKind, number> = {
  WHOOSH: 0.62,
  IMPACT: 0.58,
  DIGITAL: 0.2,
  GLITCH: 0.34,
  TICK: 0.09,
  RISER: 0.92,
  PULSE: 0.38,
};

function hashSeed(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createRandom(seed: number): () => number {
  let state = seed || 0x9e3779b9;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 0xffffffff * 2 - 1;
  };
}

function buildWavHeader(dataLength: number): Buffer {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + dataLength, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channelCount, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * channelCount * bytesPerSample, 28);
  header.writeUInt16LE(channelCount * bytesPerSample, 32);
  header.writeUInt16LE(bytesPerSample * 8, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(dataLength, 40);
  return header;
}

function clamp(value: number): number {
  return Math.max(-0.92, Math.min(0.92, value));
}

/** Generate short original WAV sound effects without stock samples or upload requirements. */
export function createProceduralSfx(kind: SfxCueKind, seedInput: string): ProceduralSfx {
  const durationSeconds = durations[kind];
  const sampleCount = Math.round(sampleRate * durationSeconds);
  const dataLength = sampleCount * channelCount * bytesPerSample;
  const pcm = Buffer.allocUnsafe(dataLength);
  const random = createRandom(hashSeed(seedInput + "|" + kind));
  const phases = { low: 0, high: 0, sweep: 0 };
  let noiseLow = 0;
  let peak = 0;
  const samples = new Float32Array(sampleCount);

  for (let index = 0; index < sampleCount; index += 1) {
    const t = index / sampleRate;
    const progress = index / Math.max(1, sampleCount - 1);
    const noise = random();
    noiseLow += (noise - noiseLow) * 0.08;
    const highNoise = noise - noiseLow;
    let value = 0;

    switch (kind) {
      case "WHOOSH": {
        const envelope = Math.pow(Math.sin(Math.PI * progress), 1.35);
        const sweep = Math.sin(2 * Math.PI * (145 + 210 * progress) * t);
        value = highNoise * envelope * 0.42 + sweep * envelope * 0.16;
        break;
      }
      case "IMPACT": {
        const lowEnvelope = Math.exp(-t * 7.5);
        const highEnvelope = Math.exp(-t * 28);
        phases.low += 2 * Math.PI * (48 + 24 * Math.exp(-t * 9)) / sampleRate;
        value = Math.sin(phases.low) * lowEnvelope * 0.55 + highNoise * highEnvelope * 0.28;
        break;
      }
      case "DIGITAL": {
        const pulseIndex = Math.floor(t / 0.055);
        const pulseTime = (t % 0.055) / 0.055;
        const active = pulseIndex === 0 || pulseIndex === 2 || pulseIndex === 3;
        const envelope = active ? Math.exp(-pulseTime * 10) : 0;
        const frequency = pulseIndex % 2 === 0 ? 1120 : 1680;
        phases.high += 2 * Math.PI * frequency / sampleRate;
        value = Math.sin(phases.high) * envelope * 0.22;
        break;
      }
      case "GLITCH": {
        const burst = (Math.floor(t * 30) % 4) !== 1 ? 1 : 0.12;
        const carrier = Math.sin(2 * Math.PI * (320 + 900 * progress) * t);
        const crushed = Math.round((highNoise * 0.7 + carrier * 0.3) * 7) / 7;
        value = crushed * burst * (0.45 - progress * 0.18);
        break;
      }
      case "TICK": {
        const envelope = Math.exp(-t * 95);
        phases.high += 2 * Math.PI * (3400 - 900 * progress) / sampleRate;
        value = (Math.sin(phases.high) * 0.72 + highNoise * 0.28) * envelope * 0.32;
        break;
      }
      case "RISER": {
        const frequency = 110 + 1_300 * progress * progress;
        phases.sweep += 2 * Math.PI * frequency / sampleRate;
        const envelope = Math.pow(progress, 1.15) * (1 - progress * 0.22);
        value = Math.sin(phases.sweep) * envelope * 0.24 + highNoise * envelope * 0.18;
        break;
      }
      case "PULSE": {
        const beat = Math.pow(Math.max(0, Math.sin(2 * Math.PI * 3.5 * t)), 5);
        phases.low += 2 * Math.PI * 72 / sampleRate;
        phases.high += 2 * Math.PI * 1_420 / sampleRate;
        value = Math.sin(phases.low) * 0.34 + Math.sin(phases.high) * beat * 0.16;
        break;
      }
    }

    const fadeIn = Math.min(1, t / (kind === "TICK" ? 0.001 : 0.012));
    const fadeOut = Math.min(1, (durationSeconds - t) / (kind === "TICK" ? 0.015 : 0.045));
    value = clamp(value * Math.max(0, Math.min(fadeIn, fadeOut)));
    samples[index] = value;
    peak = Math.max(peak, Math.abs(value));
  }

  const gain = peak > 0.86 ? 0.86 / peak : 1;
  for (let index = 0; index < sampleCount; index += 1) {
    const base = clamp((samples[index] ?? 0) * gain);
    const frameOffset = index * channelCount * bytesPerSample;
    const left = Math.round(base * 0.96 * 32767);
    const right = Math.round(base * (0.94 + 0.02 * Math.sin(index / sampleRate * 2 * Math.PI * 0.7)) * 32767);
    pcm.writeInt16LE(left, frameOffset);
    pcm.writeInt16LE(right, frameOffset + 2);
  }

  return {
    buffer: Buffer.concat([buildWavHeader(dataLength), pcm]),
    durationSeconds,
  };
}
