import * as THREE from "three";
import type { SceneSegment } from "@shared/schema/scene.schema.js";
import type { FrameContext } from "@shared/types/core.js";

type OverlayItem = SceneSegment["overlays"][number];

interface ActiveOverlay {
  def: OverlayItem;
  el: HTMLElement;
}

export class OverlayEngine {
  private readonly root: HTMLElement;
  private items: ActiveOverlay[] = [];
  private width = 1920;
  private height = 1080;
  private readonly projVec = new THREE.Vector3();

  constructor(root: HTMLElement) {
    this.root = root;
  }

  load(overlays: OverlayItem[], width: number, height: number): void {
    this.clear();
    this.width = width;
    this.height = height;

    for (const def of overlays) {
      const el = document.createElement("div");
      el.className = `cf-overlay cf-overlay-${def.type}`;
      el.style.position = "absolute";
      el.style.pointerEvents = "none";
      el.style.transform = "translate(-50%, -50%)";

      if (def.space === "screen" && def.position) {
        el.style.left = typeof def.position.x === "number" ? `${def.position.x}px` : def.position.x;
        el.style.top = typeof def.position.y === "number" ? `${def.position.y}px` : def.position.y;
      }

      const isToon = def.props.variant === "toon";

      if (def.type === "title") {
        if (isToon) {
          el.style.fontFamily = "'Segoe UI', 'Arial Black', system-ui, sans-serif";
          el.style.fontSize = "clamp(32px, 5.8vw, 62px)";
          el.style.fontWeight = "900";
          el.style.color = String(def.props.color ?? "#ffffff");
          el.style.textAlign = "center";
          el.style.maxWidth = "88%";
          el.style.lineHeight = "1.15";
          el.style.webkitTextStroke = "3px #18181b";
          el.style.paintOrder = "stroke fill";
          el.style.textShadow = "0 5px 0 #18181b, 0 8px 18px rgba(0,0,0,0.45)";
        } else {
          el.style.fontSize = "clamp(20px, 3vw, 44px)";
          el.style.fontWeight = "700";
          el.style.color = "#f8fafc";
          el.style.textShadow = "0 2px 12px rgba(0,0,0,0.65)";
        }
        el.textContent = String(def.props.text ?? "");
      } else if (def.type === "subtitle") {
        if (isToon) {
          el.style.fontFamily = "'Segoe UI', 'Arial Black', system-ui, sans-serif";
          el.style.fontSize = "clamp(28px, 5.2vw, 56px)";
          el.style.fontWeight = "900";
          el.style.color = String(def.props.color ?? "#ffffff");
          el.style.textAlign = "center";
          el.style.maxWidth = "86%";
          el.style.lineHeight = "1.15";
          el.style.letterSpacing = "0.02em";
          el.style.webkitTextStroke = "3.5px #18181b";
          el.style.paintOrder = "stroke fill";
          el.style.textShadow = "0 4px 0 #18181b, 0 7px 14px rgba(0,0,0,0.45)";
        } else {
          el.style.fontSize = "clamp(14px, 1.8vw, 24px)";
          el.style.color = "#e2e8f0";
          el.style.background = "rgba(15, 23, 42, 0.72)";
          el.style.padding = "6px 14px";
          el.style.borderRadius = "8px";
        }
        el.textContent = String(def.props.text ?? "");
      } else if (def.type === "label" || def.type === "callout") {
        if (isToon) {
          el.style.fontFamily = "'Segoe UI', system-ui, sans-serif";
          el.style.fontSize = "clamp(18px, 2.8vw, 30px)";
          el.style.fontWeight = "800";
          el.style.color = String(def.props.color ?? "#18181b");
          el.style.background = String(def.props.background ?? "#facc15");
          el.style.border = "3px solid #18181b";
          el.style.boxShadow = "0 4px 0 #18181b";
          el.style.padding = "6px 16px";
          el.style.borderRadius = "999px";
          el.style.whiteSpace = "nowrap";
        } else {
          el.style.fontSize = "13px";
          el.style.fontWeight = "600";
          el.style.color = "#f8fafc";
          el.style.background = "rgba(15, 23, 42, 0.82)";
          el.style.border = "1px solid rgba(56, 189, 248, 0.7)";
          el.style.padding = "4px 10px";
          el.style.borderRadius = "6px";
          el.style.whiteSpace = "nowrap";
        }
        el.textContent = String(def.props.text ?? "");
      } else if (def.type === "counter") {
        el.style.fontSize = "clamp(18px, 2.4vw, 32px)";
        el.style.fontWeight = "700";
        el.style.fontVariantNumeric = "tabular-nums";
        el.style.color = "#38bdf8";
        el.style.background = "rgba(15, 23, 42, 0.78)";
        el.style.padding = "6px 14px";
        el.style.borderRadius = "8px";
      } else if (def.type === "progress") {
        el.style.width = "60%";
        el.style.height = "6px";
        el.style.background = "rgba(148, 163, 184, 0.35)";
        el.style.borderRadius = "999px";
        el.style.overflow = "hidden";
        const bar = document.createElement("div");
        bar.className = "cf-progress-fill";
        bar.style.height = "100%";
        bar.style.width = "0%";
        bar.style.background = "#38bdf8";
        el.appendChild(bar);
      } else if (def.type === "legend") {
        el.style.fontSize = "12px";
        el.style.color = "#e2e8f0";
        el.style.background = "rgba(15, 23, 42, 0.8)";
        el.style.padding = "8px 12px";
        el.style.borderRadius = "8px";
        el.textContent = String(def.props.text ?? "");
      } else if (def.type === "image") {
        const img = document.createElement("img");
        img.src = String(def.props.src ?? "");
        img.style.maxWidth = "120px";
        img.style.display = "block";
        el.appendChild(img);
      }

      this.root.appendChild(el);
      this.items.push({ def, el });
    }
  }

  update(ctx: FrameContext, camera: THREE.Camera): void {
    for (const item of this.items) {
      const { def, el } = item;
      const active =
        ctx.timeSeconds >= def.startTime &&
        (def.endTime === undefined || ctx.timeSeconds <= def.endTime);

      el.style.display = active ? "block" : "none";
      if (!active) continue;

      if (def.space === "world" && def.worldPosition) {
        this.projVec.set(...def.worldPosition).project(camera);
        if (this.projVec.z > 1) {
          el.style.display = "none";
          continue;
        }
        const sx = (this.projVec.x * 0.5 + 0.5) * this.width;
        const sy = (-this.projVec.y * 0.5 + 0.5) * this.height;
        el.style.left = `${sx.toFixed(1)}px`;
        el.style.top = `${sy.toFixed(1)}px`;
      }

      if (def.type === "counter") {
        const from = Number(def.props.from ?? 0);
        const to = Number(def.props.to ?? 100);
        const prefix = String(def.props.prefix ?? "");
        const suffix = String(def.props.suffix ?? "");
        const val = from + (to - from) * ctx.progress;
        el.textContent = `${prefix}${Math.round(val).toLocaleString("en-US")}${suffix}`;
      } else if (def.type === "progress") {
        const bar = el.querySelector<HTMLElement>(".cf-progress-fill");
        if (bar) {
          bar.style.width = `${(ctx.progress * 100).toFixed(2)}%`;
        }
      }
    }
  }

  clear(): void {
    this.root.replaceChildren();
    this.items = [];
  }
}
