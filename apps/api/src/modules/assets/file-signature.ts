export type AssetKind = "IMAGE" | "VIDEO" | "AUDIO" | "FONT";

export type SupportedAssetSpec = {
  assetType: AssetKind;
  extension: string;
  maxBytes: number;
};

const MiB = 1024 * 1024;

export const supportedAssetTypes: Readonly<Record<string, SupportedAssetSpec>> = {
  "image/jpeg": { assetType: "IMAGE", extension: ".jpg", maxBytes: 25 * MiB },
  "image/png": { assetType: "IMAGE", extension: ".png", maxBytes: 25 * MiB },
  "image/webp": { assetType: "IMAGE", extension: ".webp", maxBytes: 25 * MiB },
  "image/gif": { assetType: "IMAGE", extension: ".gif", maxBytes: 25 * MiB },
  "video/mp4": { assetType: "VIDEO", extension: ".mp4", maxBytes: 100 * MiB },
  "video/webm": { assetType: "VIDEO", extension: ".webm", maxBytes: 100 * MiB },
  "audio/mpeg": { assetType: "AUDIO", extension: ".mp3", maxBytes: 50 * MiB },
  "audio/wav": { assetType: "AUDIO", extension: ".wav", maxBytes: 50 * MiB },
  "audio/x-wav": { assetType: "AUDIO", extension: ".wav", maxBytes: 50 * MiB },
  "audio/aac": { assetType: "AUDIO", extension: ".aac", maxBytes: 50 * MiB },
  "audio/mp4": { assetType: "AUDIO", extension: ".m4a", maxBytes: 50 * MiB },
  "font/woff": { assetType: "FONT", extension: ".woff", maxBytes: 10 * MiB },
  "font/woff2": { assetType: "FONT", extension: ".woff2", maxBytes: 10 * MiB },
  "font/ttf": { assetType: "FONT", extension: ".ttf", maxBytes: 10 * MiB },
  "font/otf": { assetType: "FONT", extension: ".otf", maxBytes: 10 * MiB },
};

function ascii(buffer: Buffer, start: number, end: number): string {
  return buffer.subarray(start, end).toString("ascii");
}

export function matchesFileSignature(mimeType: string, header: Buffer): boolean {
  switch (mimeType) {
    case "image/jpeg":
      return header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
    case "image/png":
      return header.length >= 8 && header.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case "image/webp":
      return header.length >= 12 && ascii(header, 0, 4) === "RIFF" && ascii(header, 8, 12) === "WEBP";
    case "image/gif":
      return header.length >= 6 && ["GIF87a", "GIF89a"].includes(ascii(header, 0, 6));
    case "video/mp4":
    case "audio/mp4":
      return header.length >= 12 && ascii(header, 4, 8) === "ftyp";
    case "video/webm":
      return header.length >= 4 && header.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
    case "audio/mpeg":
      return header.length >= 3 && (
        ascii(header, 0, 3) === "ID3" ||
        (header[0] === 0xff && header[1] !== undefined && (header[1] & 0xe0) === 0xe0)
      );
    case "audio/wav":
    case "audio/x-wav":
      return header.length >= 12 && ascii(header, 0, 4) === "RIFF" && ascii(header, 8, 12) === "WAVE";
    case "audio/aac":
      return header.length >= 2 && header[0] === 0xff && header[1] !== undefined && (header[1] & 0xf6) === 0xf0;
    case "font/woff":
      return header.length >= 4 && ascii(header, 0, 4) === "wOFF";
    case "font/woff2":
      return header.length >= 4 && ascii(header, 0, 4) === "wOF2";
    case "font/ttf":
      return header.length >= 4 && header.subarray(0, 4).equals(Buffer.from([0x00, 0x01, 0x00, 0x00]));
    case "font/otf":
      return header.length >= 4 && ascii(header, 0, 4) === "OTTO";
    default:
      return false;
  }
}

export function sanitizeOriginalFilename(value: string): string {
  const normalized = value.replaceAll("\\", "/");
  const basename = normalized.split("/").at(-1) ?? "uploaded-file";
  const cleaned = basename
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, 255);

  return cleaned || "uploaded-file";
}
