import type { SceneEngine } from "@engine/SceneEngine.js";
import type { QualityPreset } from "@shared/types/core.js";
import { ZodError } from "zod";
import { formatZodError, type SceneDefinition } from "@shared/schema/scene.schema.js";
import { getTemplateRegistry } from "@templates/registry.js";

export function mountPreviewUI(root: HTMLElement, engine: SceneEngine): void {
  document.body.classList.add("preview-mode");
  root.hidden = false;

  const registry = getTemplateRegistry();
  const templates = registry.list();

  let currentScene: SceneDefinition | null = null;
  let totalFrames = 60;
  let currentFrame = 0;
  let playing = false;
  let rafId = 0;

  root.innerHTML = `
    <h1>ClipForge Preview</h1>
    <label>Template
      <select id="cf-template" class="cf-select">
        ${templates.map((t) => `<option value="${t.id}">${t.name}</option>`).join("")}
      </select>
    </label>
    <label>Quality Preset
      <select id="cf-quality" class="cf-select">
        <option value="preview">preview</option>
        <option value="standard" selected>standard</option>
        <option value="high">high</option>
        <option value="cinematic">cinematic</option>
      </select>
    </label>
    <div class="cf-row">
      <button id="cf-play" class="cf-btn">Play</button>
      <button id="cf-prev" class="cf-btn">-1</button>
      <button id="cf-next" class="cf-btn">+1</button>
      <span id="cf-frame-label">0 / 0</span>
    </div>
    <input id="cf-scrubber" type="range" min="0" max="59" value="0" />
    <label>Scene JSON
      <textarea id="cf-json" class="cf-textarea"></textarea>
    </label>
    <button id="cf-apply" class="cf-btn">Apply JSON</button>
    <div role="alert" class="cf-stats"></div>
    <div id="cf-stats" class="cf-stats">Loading...</div>
  `;

  const templateSelect = root.querySelector<HTMLSelectElement>("#cf-template")!;
  const qualitySelect = root.querySelector<HTMLSelectElement>("#cf-quality")!;
  const playBtn = root.querySelector<HTMLButtonElement>("#cf-play")!;
  const prevBtn = root.querySelector<HTMLButtonElement>("#cf-prev")!;
  const nextBtn = root.querySelector<HTMLButtonElement>("#cf-next")!;
  const frameLabel = root.querySelector<HTMLSpanElement>("#cf-frame-label")!;
  const scrubber = root.querySelector<HTMLInputElement>("#cf-scrubber")!;
  const jsonArea = root.querySelector<HTMLTextAreaElement>("#cf-json")!;
  const applyBtn = root.querySelector<HTMLButtonElement>("#cf-apply")!;
  const statsEl = root.querySelector<HTMLDivElement>("#cf-stats")!;

  async function renderAt(frame: number): Promise<void> {
    currentFrame = ((frame % totalFrames) + totalFrames) % totalFrames;
    scrubber.value = String(currentFrame);
    frameLabel.textContent = `${currentFrame} / ${totalFrames - 1}`;
    const stats = await engine.renderFrame(currentFrame);
    statsEl.textContent =
      `Frame: ${currentFrame}/${totalFrames - 1}\n` +
      `Render: ${stats.frameRenderMs.toFixed(1)} ms\n` +
      `Draw calls: ${stats.drawCalls} | Tris: ${stats.triangles}\n` +
      `Geo: ${stats.geometries} | Tex: ${stats.textures}`;
  }

  const errorEl = root.querySelector<HTMLElement>('[role="alert"]')!;
  let lastQuality = qualitySelect.value;

  function showError(error: unknown): void {
    playing = false;
    playBtn.textContent = "Play";
    errorEl.textContent = error instanceof ZodError ? formatZodError(error) : String(error);
  }

  async function loadScene(build: () => SceneDefinition): Promise<void> {
    playing = false;
    playBtn.textContent = "Play";
    const controls = [templateSelect, qualitySelect, applyBtn, playBtn, prevBtn, nextBtn, scrubber];
    for (const control of controls) control.disabled = true;
    try {
      const scene = build();
      const quality = qualitySelect.value as QualityPreset;
      const info = await engine.loadScene(scene, { quality });
      totalFrames = info.totalFrames;
      scrubber.max = String(totalFrames - 1);
      await renderAt(0);
      currentScene = scene;
      lastQuality = quality;
      jsonArea.value = JSON.stringify(scene, null, 2);
      errorEl.textContent = "";
    } catch (error) {
      showError(error);
      qualitySelect.value = lastQuality;
      if (currentScene && !(error instanceof SyntaxError)) {
        const frame = currentFrame;
        const info = await engine.loadScene(currentScene, {
          quality: lastQuality as QualityPreset,
        });
        totalFrames = info.totalFrames;
        scrubber.max = String(totalFrames - 1);
        await renderAt(frame);
      }
    } finally {
      for (const control of controls) control.disabled = false;
    }
  }

  function tick(): void {
    if (!playing) return;
    void renderAt(currentFrame + 1)
      .then(() => {
        if (playing) {
          rafId = requestAnimationFrame(tick);
        }
      })
      .catch(showError);
  }

  playBtn.addEventListener("click", () => {
    playing = !playing;
    playBtn.textContent = playing ? "Pause" : "Play";
    if (playing) {
      rafId = requestAnimationFrame(tick);
    } else {
      cancelAnimationFrame(rafId);
    }
  });

  prevBtn.addEventListener("click", () => {
    playing = false;
    playBtn.textContent = "Play";
    void renderAt(currentFrame - 1).catch(showError);
  });

  nextBtn.addEventListener("click", () => {
    playing = false;
    playBtn.textContent = "Play";
    void renderAt(currentFrame + 1).catch(showError);
  });

  scrubber.addEventListener("input", () => {
    playing = false;
    playBtn.textContent = "Play";
    void renderAt(Number(scrubber.value)).catch(showError);
  });

  templateSelect.addEventListener("change", () => {
    const tpl = registry.get(templateSelect.value);
    if (tpl) {
      void loadScene(() => tpl.buildScene(tpl.defaultParams)).catch(showError);
    }
  });

  qualitySelect.addEventListener("change", () => {
    if (currentScene) {
      const scene = currentScene;
      void loadScene(() => scene).catch(showError);
    }
  });

  applyBtn.addEventListener("click", () => {
    void loadScene(() => JSON.parse(jsonArea.value)).catch(showError);
  });

  const first = templates[0];
  if (first) {
    void loadScene(() => first.buildScene(first.defaultParams)).catch(showError);
  }
}
