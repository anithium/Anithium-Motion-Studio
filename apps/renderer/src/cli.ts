import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { renderManifestSchema } from "@anithium/shared";
import { renderVideo } from "./render-video.js";

async function main() {
  const [inputArgument, outputArgument] = process.argv.slice(2);

  if (!inputArgument || !outputArgument) {
    console.error("Usage: pnpm --filter @anithium/renderer exec tsx src/cli.ts <manifest.json> <output.mp4>");
    process.exitCode = 1;
    return;
  }

  const inputPath = resolve(inputArgument);
  const outputPath = resolve(outputArgument);
  const raw = JSON.parse(await readFile(inputPath, "utf8")) as unknown;
  const manifest = renderManifestSchema.parse(raw);

  const result = await renderVideo(manifest, {
    outputPath,
    concurrency: Number(process.env.RENDER_CONCURRENCY ?? 4),
    onProgress: (completed, total) => {
      const percentage = Math.round((completed / total) * 100);
      process.stdout.write(`\rRendering frames: ${completed}/${total} (${percentage}%)`);
    },
  });

  process.stdout.write(`\nVideo exported: ${result.outputPath}\n`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
