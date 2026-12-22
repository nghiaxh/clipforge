import type { z } from "zod";
import type { ComponentCategory, ComponentDefinition } from "@shared/types/component.js";

export class ComponentRegistry {
  private readonly components = new Map<string, ComponentDefinition>();

  register<TConfig extends z.ZodTypeAny>(def: ComponentDefinition<TConfig>): this {
    if (this.components.has(def.id)) {
      throw new Error(`Component "${def.id}" is already registered`);
    }
    this.components.set(def.id, def as unknown as ComponentDefinition);
    return this;
  }

  get(id: string): ComponentDefinition | undefined {
    return this.components.get(id);
  }

  has(id: string): boolean {
    return this.components.has(id);
  }

  list(category?: ComponentCategory): ComponentDefinition[] {
    const all = Array.from(this.components.values());
    return category ? all.filter((c) => c.category === category) : all;
  }
}
