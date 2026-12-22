import fs from "node:fs/promises";
import path from "node:path";
import { ZodError } from "zod";
import {
  formatZodError,
  parseSceneDefinition,
  type SceneDefinition,
} from "../../shared/schema/scene.schema.js";

export async function loadAndValidateSceneFile(filePath: string): Promise<SceneDefinition> {
  const resolved = path.resolve(filePath);
  const raw = await fs.readFile(resolved, "utf8");
  const json: unknown = JSON.parse(raw);
  return parseSceneDefinition(json);
}

export async function runValidate(filePath: string): Promise<number> {
  try {
    const scene = await loadAndValidateSceneFile(filePath);
    const totalFrames = Math.round(scene.video.durationSeconds * scene.video.fps);
    console.log(`VALID: ${filePath}`);
    console.log(`  Title:      ${scene.metadata.title}`);
    console.log(`  Resolution: ${scene.video.width}x${scene.video.height} @ ${scene.video.fps}fps`);
    console.log(`  Duration:   ${scene.video.durationSeconds}s (${totalFrames} frames)`);
    console.log(`  Quality:    ${scene.render.quality}`);
    console.log(`  Seed:       ${scene.seed}`);
    return 0;
  } catch (err) {
    if (err instanceof ZodError) {
      console.error(`INVALID SCENE: ${filePath}\n${formatZodError(err)}`);
      return 1;
    }
    console.error(
      `ERROR validating ${filePath}: ${err instanceof Error ? err.message : String(err)}`,
    );
    return 1;
  }
}
