import type { TemplateDefinition } from "../shared/types/template.js";
import { architecturalCutawayTemplate } from "./architectural-cutaway.js";
import { mechanicalExplodedTemplate } from "./mechanical-exploded.js";
import { scientificSolarTemplate } from "./scientific-solar.js";
import { sizeComparisonTemplate } from "./size-comparison.js";
import { productShowcaseTemplate } from "./product-showcase.js";
import { dataVisualizationTemplate } from "./data-visualization.js";
import { processWorkflowTemplate } from "./process-workflow.js";
import { constructionAnimationTemplate } from "./construction-animation.js";

export class TemplateRegistry {
  private readonly templates = new Map<string, TemplateDefinition>();

  register(def: TemplateDefinition): this {
    if (this.templates.has(def.id)) {
      throw new Error(`Template "${def.id}" is already registered`);
    }
    this.templates.set(def.id, def);
    return this;
  }

  get(id: string): TemplateDefinition | undefined {
    return this.templates.get(id);
  }

  list(): TemplateDefinition[] {
    return Array.from(this.templates.values());
  }
}

let singleton: TemplateRegistry | null = null;

export function getTemplateRegistry(): TemplateRegistry {
  if (!singleton) {
    singleton = new TemplateRegistry()
      .register(architecturalCutawayTemplate)
      .register(mechanicalExplodedTemplate)
      .register(scientificSolarTemplate)
      .register(sizeComparisonTemplate)
      .register(productShowcaseTemplate)
      .register(dataVisualizationTemplate)
      .register(processWorkflowTemplate)
      .register(constructionAnimationTemplate);
  }
  return singleton;
}
