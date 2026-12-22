import type { z } from "zod";
import type { SceneDefinition } from "../schema/scene.schema.js";

export interface TemplateDefinition<
  TParams extends z.ZodType<Record<string, unknown>> = z.ZodType<Record<string, unknown>>,
> {
  id: string;
  name: string;
  category: string;
  description: string;
  illustrative?: boolean;
  paramsSchema: TParams;
  defaultParams: z.infer<TParams>;
  presets?: Record<string, Partial<z.infer<TParams>>>;
  buildScene: (params: z.infer<TParams>) => SceneDefinition;
}
