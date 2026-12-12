import { rm } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { env } from "../../config/env.js";

const renderOutputRoot = resolve(env.RENDER_OUTPUT_DIRECTORY);

export function safeRenderOutputPath(storageKey: string): string {
  const outputPath = resolve(renderOutputRoot, storageKey);
  const pathFromRoot = relative(renderOutputRoot, outputPath);

  if (
    pathFromRoot === "" ||
    pathFromRoot.startsWith("..") ||
    pathFromRoot.includes(sep + "..") ||
    isAbsolute(pathFromRoot)
  ) {
    throw new Error("The render output path is outside the configured output directory.");
  }

  return outputPath;
}

export async function removeRenderOutputFiles(storageKeys: string[]): Promise<string[]> {
  const failures: string[] = [];
  await Promise.all(storageKeys.map(async (storageKey) => {
    try {
      await rm(safeRenderOutputPath(storageKey), { force: true });
    } catch (error) {
      console.error("Unable to remove project render output:", storageKey, error);
      failures.push(storageKey);
    }
  }));
  return failures;
}
