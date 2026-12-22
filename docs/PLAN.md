# ClipForge: Kế hoạch phát triển (Development Plan)

> Trạng thái: Đã duyệt (bắt đầu triển khai theo từng milestone, có commit theo từng giai đoạn).
> Khảo sát môi trường thực tế (2026-12-22): Máy cục bộ chạy Windows với `Node.js v26.15.1` (Active LTS), `npm 11.21.3`, `FFmpeg 9.1-full_build`, và cấu hình dual-GPU (`Intel UHD Graphics` + `NVIDIA GeForce GTX 1650`).

---

## 1. Phạm vi dự án (Project Scope)

### Mục tiêu
Xây dựng **ClipForge**: một engine tạo video 3D theo quy trình (procedural) và lập trình được (programmable), dùng chung cho nhiều lĩnh vực nội dung. Engine nhận đầu vào là file JSON mô tả scene có kiểm định schema, kết hợp các 3D component tái sử dụng, geometry procedural, animation track xác định (deterministic), overlay 2D/3D, audio/caption và xuất ra video MP4 hoàn chỉnh.

### Trong phạm vi MVP (In Scope)
- Một core engine duy nhất phục vụ tất cả 8 nhóm nội dung (không tách renderer riêng cho từng nhóm).
- Định dạng scene JSON có version, kiểm định bằng Zod, hỗ trợ fragment tái sử dụng, tham chiếu component/asset và tham số template.
- Component Registry cho 11 nhóm thành phần cốt lõi, mở rộng không cần sửa core engine.
- 8 template mẫu hoàn chỉnh hoạt động trên cùng một pipeline (xem mục 10).
- Ứng dụng preview tối giản trên trình duyệt (Vite + Vanilla TypeScript) phục vụ kiểm tra frame, tham số, camera, chất lượng render.
- CLI (`clipforge`) gồm 6 lệnh: `doctor`, `templates`, `validate`, `preview`, `render`, `batch`.
- Pipeline render offline bằng Playwright + Chromium + FFmpeg xuất MP4 (H.264 + AAC) và chuỗi ảnh (image sequence).
- Hệ thống quản lý asset cục bộ có manifest, license, attribution và cache.
- Bộ kiểm thử tự động (Vitest + kiểm thử tích hợp Playwright/FFmpeg).

### Ngoài phạm vi MVP (Out of Scope)
- Không xây dựng phần mềm dựng phim đầy đủ (timeline editor kéo thả, keyframe curve editor).
- Không dùng React, Remotion, Blender, Python, Unity, Unreal Engine.
- Không tích hợp cơ sở dữ liệu, microservices, hàng đợi phân tán hay hạ tầng cloud.
- Không xây dựng hệ thống plugin động nạp từ bên thứ ba (dynamic plugin marketplace/sandbox).
- Không tích hợp trực tiếp AI vào core engine (chỉ thiết kế biên mở rộng độc lập ở giai đoạn sau).
- Không mô phỏng vật lý nặng (CFD, FEM, cloth/fluid simulation chính xác khoa học); ưu tiên hiệu ứng procedural minh họa.

---

## 2. Yêu cầu chức năng và phi chức năng

### Yêu cầu chức năng (Functional Requirements)
1. **Scene & Validation**: Nạp, resolve template/fragment/asset và validate JSON scene bằng Zod; báo lỗi rõ đường dẫn field sai; từ chối mọi code thực thi tùy ý trong JSON.
2. **Geometry & Materials**: Tạo primitive, parametric, procedural, extrusion, tube, terrain, CSG (`three-bvh-csg`), cross-section, cutaway và nạp GLB/glTF; hỗ trợ PBR, texture, HDRI, transparent, emissive, custom GLSL shader và material preset.
3. **Deterministic Animation**: Đánh giá toàn bộ trạng thái scene tại bất kỳ `frameIndex` nào theo công thức `t = frameIndex / fps` với PRNG có `seed`. Hỗ trợ keyframe, timeline GSAP, transform, camera, material/shader uniform, visibility, exploded view, path following, particle và scene transition.
4. **Effects & Overlays**: Cung cấp hiệu ứng minh họa (rain, water, flow, particles, smoke, dust, highlight, arrow, motion trail, section plane, exploded assembly) và overlay 2D screen-space / 3D world-space (title, subtitle, technical label, callout, arrow, dimension, counter, progress, legend, chart, table, image, animated text).
5. **Camera & Rendering**: Hỗ trợ perspective, orthographic, isometric, orbit, dolly, tracking, close-up, custom path; render PBR, HDRI, soft shadow, AO, tone mapping, AA, color grading, bloom, DoF với 4 preset (`preview`, `standard`, `high`, `cinematic`).
6. **Audio & Captions**: Ghép narration, BGM, SFX với thời điểm chính xác, volume, fade in/out và đồng bộ phụ đề (SRT/ASS hoặc burn-in) qua FFmpeg.
7. **Offline Export & CLI**: Xuất video dọc (`1080x1920`), ngang (`1920x1080`), vuông (`1080x1080`) hoặc tùy chỉnh; 24/30/60 FPS; MP4 H.264/AAC hoặc image sequence; hỗ trợ báo cáo tiến độ, hủy tác vụ, resume job, dọn file tạm và chẩn đoán GPU.

### Yêu cầu phi chức năng (Non-Functional Requirements)
- **Determinism**: Cùng `scene.json` + `frameIndex` + `seed` trong cùng môi trường (OS/GPU/Chromium/driver) phải tạo ra kết quả hình ảnh nhất quán.
- **Portability**: Chạy ổn định trên Windows và Linux (cả máy có GPU rời lẫn máy headless dùng SwiftShader).
- **Consumer GPU Friendly**: Chạy mượt trên GPU phổ thông 4 GB VRAM (như GTX 1650) không bị OOM hay WebGL context lost.
- **Resource Hygiene**: Giải phóng đầy đủ `BufferGeometry`, `Material`, `Texture`, `RenderTarget` và đóng trình duyệt/tiến trình FFmpeg sạch sẽ kể cả khi lỗi hoặc hủy giữa chừng.
- **Offline Integrity**: Không tải tài nguyên từ internet trong lúc render frame offline.
- **Strict TypeScript**: Bật `strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true` (hoặc tương đương), không dùng `any` bừa bãi.

---

## 3. Kiến trúc và ranh giới module

Kiến trúc tách biệt hoàn toàn giữa **Shared Core (thuần TypeScript, không phụ thuộc DOM/Node)**, **Browser Runtime (Three.js + WebGL + Overlay)** và **Node.js Orchestrator (CLI + Asset resolver + Playwright + FFmpeg)**.

```mermaid
flowchart TB
    subgraph Node["Node.js Orchestrator (CLI & Offline Pipeline)"]
        CLI["CLI (doctor, templates, validate, preview, render, batch)"]
        TMPL["Template Compiler & Fragment Resolver"]
        ASSET_N["Asset Manifest & Local HTTP Asset Server"]
        PW["Playwright Controller (Chromium + GPU Flags)"]
        FF["FFmpeg Encoder & Audio/Caption Composer"]
        JOB["Job State, Resume & Render Report"]
    end

    subgraph Shared["Shared Core (Isomorphic TS)"]
        SCHEMA["Zod Scene Schema (v1)"]
        PRNG["Seeded PRNG & Math/Curve Utils"]
        TYPES["Core Interfaces & Presets"]
    end

    subgraph Browser["Browser Runtime (Vite + Vanilla TS)"]
        ENGINE["Scene Engine & Lifecycle"]
        REG["Component Registry"]
        GEO["Geometry & CSG Engine"]
        MAT["Material & Shader Engine"]
        ANIM["Deterministic Animation Engine (GSAP + Evaluators)"]
        FX["Effects Engine"]
        CAM["Camera Engine"]
        REND["Rendering Engine (Three.js + postprocessing)"]
        OVR["Overlay Engine (2D DOM/Canvas + 3D World)"]
        UI["Minimal Preview UI (Dev Only)"]
    end

    CLI --> TMPL --> SCHEMA
    CLI --> ASSET_N
    CLI --> PW
    PW <-->|"window.__CLIPFORGE__ API + Local Vite/Static Server"| ENGINE
    PW -->|"PNG Frames (Image Sequence)"| FF
    JOB --> PW
    JOB --> FF
    ENGINE --> REG
    ENGINE --> GEO
    ENGINE --> MAT
    ENGINE --> ANIM
    ENGINE --> FX
    ENGINE --> CAM
    ENGINE --> REND
    ENGINE --> OVR
    UI -.->|"Dev preview mode"| ENGINE
```

### Quy tắc ranh giới module
- `src/shared/**`: Không import `fs`, `path`, `child_process`, `window`, `document`, `three`. Dùng chung cho cả Node và Browser.
- `src/engine/**`: Chỉ chạy trong môi trường trình duyệt (hoặc môi trường có WebGL/DOM). Không chứa logic đọc file cục bộ hay gọi FFmpeg.
- `src/node/**`: Chỉ chạy trong Node.js. Phục vụ file tĩnh qua HTTP local server (bind `127.0.0.1` với port động) để Chromium nạp asset cục bộ an toàn không vướng CORS `file://`.
- `src/components/**` và `src/templates/**`: Đăng ký vào `ComponentRegistry` / `TemplateRegistry`. Không được tự tạo `WebGLRenderer`, `EffectComposer` hay vòng lặp render riêng.
- `src/preview/**`: Giao diện dev tối giản bọc quanh `src/engine`. Khi chạy offline render (`?mode=render`), không mount Preview UI để tiết kiệm bộ nhớ và đảm bảo khung hình sạch 100%.

---

## 4. Đánh giá công nghệ (Technology Evaluation)

### Stack bắt buộc (Core Stack)
| Công nghệ | Vai trò | Đánh giá & Lưu ý kỹ thuật |
| :--- | :--- | :--- |
| **Node.js LTS** | Runtime cho CLI & pipeline | Dùng Node 26 LTS (máy cục bộ đang chạy `v26.15.1`, hỗ trợ tới 2029) hoặc tối thiểu Node 22 LTS. Có sẵn `node:util` `parseArgs`, `fs/promises`, `crypto`. |
| **TypeScript (strict)** | Ngôn ngữ chính | TypeScript 5.x/7.x (khuyến nghị kiểm tra tương thích Vite/Vitest khi cài; giữ strict mode toàn dự án). |
| **Vite (Vanilla TS)** | Dev server & bundler | Build nhanh, hỗ trợ import `.glsl` bằng `?raw`, HMR tốt cho Preview UI và build bundle tĩnh sạch cho Playwright render. |
| **Three.js** | 3D engine | Phiên bản `0.188.x` (MIT). Hệ sinh thái mạnh nhất cho WebGL, hỗ trợ tốt GLTF, PBR, PMREM HDRI, clipping planes. |
| **GSAP** | Timeline & easing | Từ bản `3.13+` (hiện `3.15.1`), toàn bộ core và bonus plugins miễn phí cho cả mục đích thương mại. **Lưu ý license**: Standard "No Charge" License của Webflow **cấm** dùng GSAP để tạo công cụ visual no-code/low-code animation builder cạnh tranh với Webflow. ClipForge là engine lập trình/JSON, không xây visual animation editor nên phù hợp license. Cần giữ lưu ý này cho roadmap tương lai. |
| **GLSL** | Custom shader | Viết shader trực tiếp cho hiệu ứng nước, dòng chảy, mặt cắt, highlight, particle. Đóng gói file `.vert`/`.frag` nhập qua Vite `?raw`. |
| **postprocessing (pmndrs)** | Post-processing pipeline | Bản `6.39.x` (Zlib license). Gộp nhiều hiệu ứng vào ít render pass hơn `THREE.EffectComposer`, hiệu năng tốt hơn trên GPU 4 GB VRAM. Hỗ trợ Bloom, ToneMapping, Vignette, SMAA, DoF, Color Grading (LUT/BrightnessContrast/HueSaturation). |
| **three-mesh-bvh** | Tăng tốc raycast & BVH | Bản `0.9.x` (MIT). Cần thiết làm nền cho `three-bvh-csg` và các phép tính va chạm/bề mặt nếu cần. |
| **three-bvh-csg** | Boolean CSG (Union/Sub/Intersect) | Bản `0.0.19` (MIT). Tạo mặt cắt kiến trúc, đục lỗ cửa sổ/đường ống nhanh trên CPU; cần cache geometry sau khi tính CSG, không chạy CSG mỗi frame nếu hình học tĩnh. |
| **Playwright + Chromium** | Headless browser rendering | Bản `1.66.x` (Apache-2.0). Dùng `--headless=new` + ANGLE flags theo OS để khai thác GPU thật hoặc fallback SwiftShader. |
| **FFmpeg** | Mã hóa video & trộn audio/caption | Máy cục bộ có `FFmpeg 9.1`. Dùng `libx264`, `yuv420p`, `aac`, `filter_complex` cho multi-track audio và `subtitles` filter (hoặc mux soft-sub). |
| **Zod** | Schema validation & type inference | Bản `4.x` (MIT). Sinh TypeScript type trực tiếp từ schema, báo lỗi cấu trúc rõ ràng, hỗ trợ JSON Schema export (hữu ích cho AI sau này). |
| **Vitest** | Unit & integration testing | Bản `5.x` (MIT). Tích hợp trực tiếp cấu hình Vite, chạy nhanh, hỗ trợ snapshot và mocking. |

### Công nghệ tùy chọn (Optional Technologies Evaluation)
| Công nghệ | Trạng thái hiện tại | Khuyến nghị cho ClipForge |
| :--- | :--- | :--- |
| **WebGPU (`WebGPURenderer` + TSL)** | Đã tích hợp sẵn trong `three@0.188.x` với fallback WebGL2. Tuy nhiên `pmndrs/postprocessing` v6 chủ yếu tối ưu cho WebGL2, và WebGPU trên headless Linux/CI vẫn cần flag `--enable-unsafe-webgpu` và driver Vulkan ổn định. | **Chưa dùng ở MVP**. Khởi đầu bằng `WebGLRenderer` + GLSL + `postprocessing` để đảm bảo ổn định cross-platform. Thiết kế interface `IRenderBackend` mỏng để có thể thêm `WebGPURenderer` ở Phase 2. |
| **Rapier (`@dimforge/rapier3d-compat`)** | Bản `0.21.0` (Apache-2.0), WASM nhanh, hỗ trợ deterministic simulation khi dùng fixed timestep. | **Chưa đưa vào MVP**. 8 template MVP đều giải quyết tốt và nhẹ hơn bằng procedural animation. Đưa vào roadmap cho các scene rơi tự do/va chạm cứng. |
| **three-gpu-pathtracer** | Bản `0.0.31` (MIT), xây trên `three-mesh-bvh`, hỗ trợ WebGPU và progressive accumulation. | **Không dùng ở MVP** (tốn VRAM và thời gian render mỗi frame cao trên GTX 1650 khi render 30-60 FPS). Đánh giá làm backend cho chế độ `Cinematic` offline ở roadmap. |
| **glTF Transform (`@gltf-transform/core`, `cli`)** | Bản `4.5.1` (MIT). Rất tốt để nén Draco/Meshopt, resize texture, kiểm tra lỗi GLB trước khi đưa vào thư viện asset. | **Khuyến nghị dùng làm công cụ tiền xử lý asset (dev/build tool)** ở giai đoạn sau MVP hoặc script hỗ trợ `asset:optimize`, không cần nhúng vào runtime trình duyệt. |
| **AI Providers (OpenAI / Gemini / Anthropic / TTS)** | API trả về Structured Outputs (JSON Schema) rất ổn định. | **Tách hoàn toàn khỏi core**. Thiết kế module mở rộng `extensions/ai` ở giai đoạn sau: sinh kịch bản -> sinh `scene.json` khớp Zod Schema -> sinh audio TTS + timestamp phụ đề. |

### Đánh giá bổ sung về Ambient Occlusion
`pmndrs/postprocessing` có sẵn `SSAOEffect`, nhưng `n8ao` (CC0-1.0, tương thích trực tiếp `N8AOPostPass` với `postprocessing`) cho chất lượng AO ổn định hơn theo thời gian (ít nhấp nháy giữa các frame video) và không cần bật thêm NormalPass thủ công. **Đề xuất**: dùng `n8ao` cho preset `high` và `cinematic` (kèm `SMAAEffect` vì MSAA không hoạt động trực tiếp với AO pass), hoặc giữ `SSAOEffect` mặc định nếu muốn giảm tối đa số lượng dependency.

---

## 5. Lựa chọn thư viện (Dependency Selection)

Tất cả phiên bản sẽ được khóa chính xác qua `package-lock.json` và dùng semver bảo thủ (`~` hoặc exact cho các package đồ họa hay thay đổi API như `three`, `three-bvh-csg`).

### Runtime Dependencies (`dependencies`)
- `three`: `~0.188.0` (MIT) - Core 3D rendering.
- `postprocessing`: `~6.39.0` (Zlib) - EffectComposer, Bloom, SMAA, ToneMapping, DoF, Color Grading.
- `n8ao`: `^1.9.x` (CC0-1.0) - Optional, cân nhắc dùng cho AO ổn định trên preset `high`/`cinematic`.
- `three-mesh-bvh`: `~0.9.x` (MIT) - Peer dependency cho `three-bvh-csg`.
- `three-bvh-csg`: `0.0.19` (MIT, pin exact vì 0.0.x) - Boolean CSG cho cutaway và mechanical parts.
- `gsap`: `~3.15.0` (Standard No-Charge License) - Timeline sequencing và easing curves.
- `zod`: `^4.x` (MIT) - Validate scene JSON, component config, template params, asset manifest.

### Node/CLI & Dev Dependencies (`devDependencies` / CLI runtime)
- `playwright`: `^1.66.0` (Apache-2.0) - Điều khiển Chromium headless (chỉ cài trình duyệt `chromium`).
- `vite`: `^8.x` (MIT) - Dev server và bundler cho browser runtime.
- `typescript`: `^5.x` hoặc `^7.x` (Apache-2.0) - Chọn bản tương thích đầy đủ với `vite`, `vitest`, `@types/three` tại thời điểm `npm init`.
- `@types/three`: Khớp minor với `three` (MIT).
- `@types/node`: Khớp Node LTS (MIT).
- `vitest`: `^5.x` (MIT) - Test runner.
- `tsx`: `^4.x` (MIT) - Chạy CLI TypeScript trực tiếp khi dev, biên dịch ra `dist/` khi release.
- **CLI argument parsing**: Dùng sẵn `node:util` (`parseArgs`) của Node.js chuẩn thay vì cài thêm framework CLI (theo nguyên tắc tối giản).
- **Color/progress terminal**: Tự viết helper ANSI nhẹ (20 dòng) thay vì kéo thêm nhiều package nhỏ.

> **Kiểm tra tương thích khi khởi tạo**: Khi chạy `npm install`, bắt buộc kiểm tra peer dependencies giữa `three`, `postprocessing`, `three-mesh-bvh`, `three-bvh-csg` và `typescript`. Nếu `postprocessing` hoặc `three-bvh-csg` yêu cầu minor cụ thể của `three`, pin `three` về bản peer hỗ trợ ổn định nhất.

---

## 6. Cấu trúc thư mục (Directory Structure)

```text
clipforge/
├── docs/
│   ├── PLAN.md                      # Tài liệu kế hoạch phát triển này
│   └── SCENE_FORMAT.md              # Đặc tả chi tiết schema v1 (viết ở Milestone 1)
├── assets/
│   ├── manifest.json                # Asset registry có license, attribution, hash
│   ├── models/                      # File .glb/.gltf cục bộ
│   ├── textures/                    # PBR textures (albedo, normal, roughness)
│   ├── hdri/                        # File .hdr/.exr môi trường ánh sáng
│   ├── fonts/                       # Font cục bộ cho overlay & caption
│   ├── audio/                       # Narration, BGM, SFX mẫu
│   └── images/                      # Logo, biểu đồ tĩnh, ảnh overlay
├── scenes/                          # Các file scene.json mẫu dùng để test & demo
├── src/
│   ├── shared/                      # Code dùng chung Node + Browser (không DOM/FS)
│   │   ├── schema/
│   │   │   ├── scene.schema.ts      # Zod schema gốc (v1)
│   │   │   ├── geometry.schema.ts
│   │   │   ├── material.schema.ts
│   │   │   ├── animation.schema.ts
│   │   │   ├── overlay.schema.ts
│   │   │   ├── audio.schema.ts
│   │   │   └── render.schema.ts
│   │   ├── types/
│   │   │   ├── core.ts              # SceneDefinition, FrameContext, RenderReport
│   │   │   ├── component.ts         # ComponentDefinition, ComponentInstance
│   │   │   └── template.ts          # TemplateDefinition
│   │   ├── prng.ts                  # Mulberry32 / Xoshiro128** seeded PRNG
│   │   ├── math.ts                  # Interpolation, easing, spline helpers
│   │   └── presets.ts               # Quality presets (preview/standard/high/cinematic)
│   ├── engine/                      # Browser 3D Engine (Three.js + WebGL)
│   │   ├── SceneEngine.ts           # Lifecycle, scene graph, seekToFrame(i)
│   │   ├── ResourceTracker.ts       # Theo dõi & dispose GPU resources
│   │   ├── AssetLoader.ts           # GLTF, Texture, RGBE/EXR loader + cache
│   │   ├── GeometryEngine.ts        # Primitive, parametric, extrusion, tube, terrain, CSG
│   │   ├── MaterialEngine.ts        # PBR, presets, custom GLSL shaders
│   │   ├── AnimationEngine.ts       # Deterministic timeline (GSAP paused + custom evaluators)
│   │   ├── EffectsEngine.ts         # Rain, water, flow, particles, arrows, section planes
│   │   ├── CameraEngine.ts          # Perspective/Ortho/Iso + orbit/dolly/track/path
│   │   ├── RenderingEngine.ts       # WebGLRenderer + postprocessing + quality presets
│   │   ├── OverlayEngine.ts         # 2D screen-space DOM/SVG + 3D world projection
│   │   ├── shaders/                 # File .vert / .frag GLSL tái sử dụng
│   │   └── runtimeBridge.ts         # Gắn window.__CLIPFORGE__ cho Playwright điều khiển
│   ├── components/                  # Component Registry + 11 nhóm component
│   │   ├── registry.ts
│   │   ├── geometry/
│   │   ├── architecture/
│   │   ├── mechanical/
│   │   ├── environment/
│   │   ├── scientific/
│   │   ├── charts/
│   │   ├── materials/
│   │   ├── effects/
│   │   ├── overlays/
│   │   ├── cameras/
│   │   └── lighting/
│   ├── templates/                   # Template Registry + 8 MVP templates
│   │   ├── registry.ts
│   │   ├── fragments/               # Scene fragments dùng chung (studio lighting, grid...)
│   │   ├── architectural-cutaway.ts
│   │   ├── mechanical-exploded.ts
│   │   ├── scientific-solar.ts
│   │   ├── size-comparison.ts
│   │   ├── product-showcase.ts
│   │   ├── data-visualization.ts
│   │   ├── process-workflow.ts
│   │   └── construction-animation.ts
│   ├── preview/                     # Minimal Browser Preview App (Vite entry)
│   │   ├── index.html
│   │   ├── main.ts                  # Phân nhánh ?mode=render vs Preview UI
│   │   ├── PreviewApp.ts            # Controls: template, JSON, scrubber, camera, stats
│   │   └── styles.css
│   └── node/                        # Node.js Orchestrator & CLI
│       ├── cli.ts                   # Entry point `clipforge`
│       ├── commands/
│       │   ├── doctor.ts
│       │   ├── templates.ts
│       │   ├── validate.ts
│       │   ├── preview.ts
│       │   ├── render.ts
│       │   └── batch.ts
│       ├── pipeline/
│       │   ├── RenderPipeline.ts    # Điều phối 11 bước render offline
│       │   ├── LocalServer.ts       # Serve browser bundle + assets qua 127.0.0.1
│       │   ├── BrowserRenderer.ts   # Playwright launch, GPU flags, frame capture
│       │   ├── FfmpegComposer.ts    # Ghép PNG -> MP4, mix audio, burn/mux captions
│       │   ├── JobManager.ts        # Checkpoint/resume, cancellation, cleanup, report
│       │   └── GpuDiagnostics.ts    # Đọc WebGL_debug_renderer_info & FFmpeg capabilities
│       └── assets/
│           └── AssetManager.ts      # Validate manifest, kiểm tra file tồn tại & license
├── tests/
│   ├── unit/                        # Schema, PRNG, timeline, template generation
│   ├── integration/                 # Playwright render, determinism check, FFmpeg encode
│   └── fixtures/                    # Scene JSON nhỏ, asset test nhẹ
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## 7. Core Interfaces và Data Models

Các interface cốt lõi được thiết kế theo hướng composition, rõ vòng đời và tách bạch giữa dữ liệu (JSON) và thực thể runtime (Three.js).

```ts
// src/shared/types/core.ts
export type QualityPreset = "preview" | "standard" | "high" | "cinematic";

export interface FrameContext {
  frameIndex: number;       // 0 .. totalFrames - 1
  totalFrames: number;
  fps: number;
  timeSeconds: number;      // frameIndex / fps (exact deterministic time)
  progress: number;         // frameIndex / Math.max(1, totalFrames - 1)
  seed: number;             // Scene root seed
  width: number;
  height: number;
}

export interface EngineStats {
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  frameRenderMs: number;
  shaderCompileMs: number;
}

export interface RenderReport {
  jobId: string;
  sceneVersion: string;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  resolution: { width: number; height: number };
  fps: number;
  totalFrames: number;
  renderedFrames: number;
  skippedResumedFrames: number;
  qualityPreset: QualityPreset;
  gpuInfo: {
    vendor: string;
    renderer: string;
    backend: "hardware-gpu" | "swiftshader" | "unknown";
  };
  outputPath: string;
  avgFrameMs: number;
  warnings: string[];
}
```

```ts
// src/shared/types/component.ts
import type { z } from "zod";
import type * as THREE from "three";

export type ComponentCategory =
  | "geometry" | "architecture" | "mechanical" | "environment"
  | "scientific" | "charts" | "materials" | "effects"
  | "overlays" | "cameras" | "lighting";

export interface ComponentContext {
  scene: THREE.Scene;
  assets: AssetLoader;
  materials: MaterialEngine;
  geometries: GeometryEngine;
  tracker: ResourceTracker;
  createRng: (salt: string) => () => number;
}

export interface ComponentInstance {
  object3D?: THREE.Object3D;
  update?: (ctx: FrameContext) => void;
  dispose: () => void;
}

export interface ComponentDefinition<TConfig extends z.ZodTypeAny = z.ZodTypeAny> {
  id: string;                      // e.g. "architecture.house-shell"
  category: ComponentCategory;
  schema: TConfig;
  create: (config: z.infer<TConfig>, ctx: ComponentContext) => Promise<ComponentInstance> | ComponentInstance;
}
```

```ts
// src/shared/types/template.ts
import type { z } from "zod";

export interface TemplateDefinition<TParams extends z.ZodTypeAny = z.ZodTypeAny> {
  id: string;                      // e.g. "architectural-cutaway"
  name: string;
  category: string;
  description: string;
  paramsSchema: TParams;
  defaultParams: z.infer<TParams>;
  presets?: Record<string, Partial<z.infer<TParams>>>;
  buildScene: (params: z.infer<TParams>) => SceneDefinition;
}
```

```ts
// Hợp đồng giao tiếp Node (Playwright) <-> Browser (runtimeBridge.ts)
export interface ClipForgeBrowserAPI {
  loadScene(scene: SceneDefinition, options: { quality: QualityPreset }): Promise<{
    totalFrames: number;
    shaderCompileMs: number;
    gpuInfo: { vendor: string; renderer: string };
  }>;
  renderFrame(frameIndex: number): Promise<EngineStats>;
  dispose(): Promise<void>;
}
```

---

## 8. Scene Schema (Định dạng JSON có version)

### Nguyên tắc thiết kế
- Có trường `schemaVersion: "1.0"` ở cấp cao nhất để nâng cấp schema về sau không làm gãy file cũ.
- Validate 100% bằng Zod trước khi chạy preview hoặc render.
- **Tuyệt đối không chứa biểu thức JS, `eval`, `new Function`, hay đường dẫn file tự do ngoài thư mục asset cho phép.**
- Hỗ trợ 4 cơ chế tái sử dụng ngay trong cấu trúc dữ liệu:
  1. `template`: Tham chiếu tới một template + `params` để sinh scene.
  2. `fragments`: Khối scene con có thể include vào nhiều scene (VD: studio lighting rig, ground grid).
  3. `component`: Entity gọi theo `componentId` + `props` (validate bằng schema riêng của component đó).
  4. `assets`: Khai báo `assetId` tham chiếu tới `assets/manifest.json` hoặc đường dẫn tương đối đã qua kiểm duyệt.

### Cấu trúc tổng quan `scene.json` (v1.0)
```json
{
  "schemaVersion": "1.0",
  "metadata": {
    "title": "Architectural Rainwater Cutaway",
    "description": "Underground piping and water tank visualization",
    "category": "architectural-cutaway"
  },
  "video": {
    "width": 1920,
    "height": 1080,
    "fps": 30,
    "durationSeconds": 12
  },
  "seed": 42,
  "render": {
    "quality": "standard",
    "background": "#0f172a",
    "hdriAssetId": "hdri.studio-soft",
    "toneMapping": "aces",
    "exposure": 1.0,
    "shadows": true,
    "postprocessing": {
      "ao": true,
      "bloom": { "enabled": false, "intensity": 0.4, "threshold": 0.9 },
      "dof": { "enabled": false, "focusDistance": 10, "aperture": 0.02 },
      "colorGrading": { "contrast": 0.05, "saturation": 0.05 }
    }
  },
  "assets": [
    { "id": "hdri.studio-soft", "type": "hdri", "ref": "studio-soft" }
  ],
  "materials": [
    { "id": "mat.concrete", "preset": "concrete", "color": "#94a3b8", "roughness": 0.85 }
  ],
  "fragments": ["fragment.three-point-studio"],
  "scenes": [
    {
      "id": "main",
      "startTime": 0,
      "duration": 12,
      "transitionIn": { "type": "fade", "duration": 0.5 },
      "camera": {
        "type": "perspective",
        "fov": 40,
        "position": [12, 8, 12],
        "target": [0, 1, 0]
      },
      "lights": [
        { "id": "sun", "type": "directional", "intensity": 2.2, "position": [10, 18, 8], "castShadow": true }
      ],
      "entities": [
        {
          "id": "house",
          "component": "architecture.cutaway-house",
          "transform": { "position": [0, 0, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1] },
          "props": { "width": 6, "depth": 5, "cutawayPlane": 0.5 }
        }
      ],
      "effects": [
        { "id": "rain", "component": "effects.rain-field", "props": { "count": 800, "area": [14, 14] } }
      ],
      "animations": [
        {
          "target": "camera",
          "property": "orbitAngle",
          "keyframes": [
            { "time": 0, "value": 0, "ease": "power2.inOut" },
            { "time": 12, "value": 0.78 }
          ]
        }
      ],
      "overlays": [
        {
          "id": "title-1",
          "space": "screen",
          "type": "title",
          "startTime": 0.5,
          "endTime": 4.0,
          "position": { "x": "50%", "y": "10%" },
          "props": { "text": "Rainwater Harvesting System" }
        }
      ]
    }
  ],
  "audio": {
    "tracks": [
      { "id": "bgm", "assetId": "audio.ambient-bed", "startTime": 0, "volume": 0.25, "fadeIn": 1.0, "fadeOut": 1.5 }
    ]
  },
  "captions": [
    { "startTime": 0.5, "endTime": 3.5, "text": "Rainwater flows from the roof into the underground tank." }
  ]
}
```

### Mở rộng có kiểm soát
- Schema dùng `z.discriminatedUnion` cho geometry, light, camera, overlay, effect và transition.
- Trường `props` của `component` được validate 2 bước: bước 1 kiểm tra là `Record<string, unknown>` hợp lệ (JSON-safe), bước 2 đối chiếu đúng `ComponentDefinition.schema` trong `ComponentRegistry`.

---

## 9. Component Registry

### Cơ chế đăng ký (Không cần plugin infrastructure phức tạp)
- `ComponentRegistry` là một lớp đơn giản (Map `id -> ComponentDefinition`) đăng ký tĩnh qua hàm `registerBuiltinComponents(registry)`.
- Nhà phát triển muốn thêm component mới chỉ cần tạo file trong `src/components/<category>/`, export `ComponentDefinition` và gọi `registry.register(def)`. Không cần sửa `SceneEngine` hay `RenderingEngine`.
- Khi khởi tạo entity, `SceneEngine` tra cứu `registry.get(entity.component)`, validate `props` qua Zod, gọi `create()`, gắn `object3D` vào scene graph, lưu `update` vào danh sách tick xác định và đăng ký `dispose` vào `ResourceTracker`.

### Danh sách 11 nhóm component ban đầu cho MVP
1. `geometry`: `primitive-box`, `primitive-cylinder`, `extruded-profile`, `tube-path`, `csg-boolean`, `glb-model`.
2. `architecture`: `cutaway-house`, `terrain-slice`, `structural-column-grid`, `floor-slab`, `roof-frame`.
3. `mechanical`: `gear-wheel`, `shaft-assembly`, `bolt-ring`, `housing-shell`, `exploded-group`.
4. `environment`: `studio-backdrop`, `ground-grid`, `sky-dome`, `orbit-starfield`.
5. `scientific`: `celestial-body`, `orbit-ring`, `molecule-or-field-lines`.
6. `charts`: `bar-chart-3d`, `axis-frame`, `data-pedestal`.
7. `materials`: preset material factory (`concrete`, `brushed-metal`, `glass`, `matte-plastic`, `water-surface`, `emissive-accent`).
8. `effects`: `rain-field`, `flow-particles`, `water-level`, `animated-arrow`, `motion-trail`, `highlight-outline`, `section-plane`, `smoke-puff`.
9. `overlays`: `title-card`, `subtitle-bar`, `technical-label-3d`, `callout-line`, `dimension-ruler`, `numeric-counter`, `progress-bar`, `legend-box`, `mini-table`, `image-badge`.
10. `cameras`: `orbit-rig`, `dolly-rig`, `tracking-rig`, `isometric-rig`, `spline-path-rig`.
11. `lighting`: `three-point-studio`, `sun-sky-rig`, `product-rim-rig`.

---

## 10. Template Architecture và 8 MVP Demonstration Templates

### Nguyên tắc kiến trúc Template
- Một template là một hàm thuần (pure function): `(params) => SceneDefinition`.
- Template không bao giờ chạm trực tiếp vào Three.js, WebGL hay FFmpeg. Nó chỉ ghép các `component`, `fragment`, `material`, `animation`, `overlay`, `audio` thành một `SceneDefinition` hợp lệ đã được Zod kiểm định.
- Mọi template đều có: `paramsSchema`, `defaultParams`, ít nhất 2 `presets` (VD: `short-vertical-9x16` và `landscape-16x9`), chạy được không cần AI và tái sử dụng tối đa component chung.

### Kế hoạch chi tiết 8 MVP Demonstration Templates

| # | Template ID | Mục tiêu trình diễn | Component tái sử dụng chính | Tham số cấu hình mẫu |
| :- | :--- | :--- | :--- | :--- |
| 1 | `architectural-cutaway` | Nhà cắt lớp, nền đất ngầm, đường ống, bể chứa nước, mưa rơi và dòng nước chảy vào bể | `cutaway-house`, `terrain-slice`, `tube-path`, `water-level`, `rain-field`, `flow-particles`, `technical-label-3d` | `rainIntensity`, `tankFillRatio`, `cutawayDepth`, `aspectRatio` |
| 2 | `mechanical-exploded` | Cụm chi tiết cơ khí (vỏ, bánh răng, trục, bulông) tách lớp, xoay, gắn nhãn và lắp lại | `exploded-group`, `gear-wheel`, `shaft-assembly`, `housing-shell`, `bolt-ring`, `callout-line`, `orbit-rig` | `explodeDistance`, `gearTeeth`, `showReassembly`, `accentColor` |
| 3 | `scientific-solar` | Hệ mặt trời (hoặc mô hình quỹ đạo hành tinh) với quỹ đạo chuyển động xác định và nhãn giải thích | `celestial-body`, `orbit-ring`, `orbit-starfield`, `motion-trail`, `technical-label-3d`, `spline-path-rig` | `planetCount`, `orbitSpeedScale`, `showTrails`, `cameraMode` |
| 4 | `size-comparison` | Sắp xếp nhiều đối tượng theo kích thước cấu hình, có thước đo động và camera trượt dọc theo hàng | `primitive-box` / `glb-model`, `ground-grid`, `dimension-ruler`, `numeric-counter`, `dolly-rig` | `items[]` (`name`, `heightMeters`, `color`), `unit`, `spacing` |
| 5 | `product-showcase` | Trình diễn sản phẩm từ model GLB cục bộ, camera xoay, đổi biến thể vật liệu, ánh sáng rim và highlight tính năng | `glb-model`, `studio-backdrop`, `product-rim-rig`, `highlight-outline`, `callout-line`, `orbit-rig` | `modelAssetId`, `materialVariants[]`, `featureCallouts[]`, `turntableSpeed` |
| 6 | `data-visualization` | Biểu đồ cột 3D động theo dataset JSON, bộ đếm số, trục tọa độ và nhãn | `bar-chart-3d`, `axis-frame`, `numeric-counter`, `legend-box`, `title-card`, `isometric-rig` | `dataset[]` (`label`, `value`, `color`), `title`, `unit`, `staggerSeconds` |
| 7 | `process-workflow` | Chuỗi các bước kết nối nhau bằng mũi tên động, hạt chuyển động thể hiện luồng xử lý và mô tả | `primitive-box` / `data-pedestal`, `animated-arrow`, `flow-particles`, `technical-label-3d`, `progress-bar` | `stages[]` (`title`, `description`, `color`), `layout` (`linear`/`grid`) |
| 8 | `construction-animation` | Quá trình dựng công trình theo từng giai đoạn (móng -> cột -> sàn -> tường -> mái) bằng procedural geometry | `terrain-slice`, `structural-column-grid`, `floor-slab`, `roof-frame`, `section-plane`, `progress-bar`, `orbit-rig` | `floors`, `baysX`, `baysZ`, `stageDuration` |

> **Giữ phạm vi gọn cho MVP**: Mỗi scene mẫu dài mặc định 8-12 giây ở 30 FPS (240-360 frame) để việc test render offline diễn ra trong vài chục giây trên GTX 1650, đồng thời hỗ trợ đổi `durationSeconds` và `fps` (24/30/60) bất kỳ.

---

## 11. Deterministic Animation (Hoạt ảnh xác định)

Để mọi frame có thể tái tạo chính xác từ `(scene.json, frameIndex, seed)` mà không phụ thuộc thời gian thực (`Date.now()`, `performance.now()`, `requestAnimationFrame` delta):

1. **Clock hoàn toàn rời rạc**:
   - Không có `dt` tích lũy từ vòng lặp real-time trong chế độ render.
   - Tại frame `i`, `timeSeconds = i / fps`. Mọi hệ thống (GSAP, shader, particle, camera, overlay) đều đọc duy nhất `FrameContext.timeSeconds` và `FrameContext.frameIndex`.
2. **GSAP Paused Master Timeline**:
   - Khởi tạo `gsap.ticker.lagSmoothing(0)` và tắt tự chạy bằng `const master = gsap.timeline({ paused: true })`.
   - Toàn bộ keyframe track được biên dịch vào `master` với thời điểm tuyệt đối.
   - Khi cần render frame `i`, chỉ gọi `master.time(timeSeconds, false)` (hoặc `master.totalTime(timeSeconds)`). GSAP sẽ tính trạng thái chính xác tại giây đó dù nhảy cóc từ frame 0 tới frame 250 hay chạy ngược.
3. **Seeded PRNG cho mọi yếu tố ngẫu nhiên**:
   - Cấm gọi `Math.random()` trong `src/engine/`, `src/components/`, `src/templates/`. (Thêm lint/test kiểm tra).
   - Dùng `Mulberry32` khởi tạo từ `hash(scene.seed, componentId, salt)`.
4. **Stateless Procedural Particles & Effects**:
   - Hạt mưa, hạt dòng chảy, khói, bụi **không** dùng tích phân trạng thái theo frame trước (`pos += vel * dt`).
   - Thay vào đó, tính trực tiếp theo hàm đóng của thời gian: `phase = fract(initialOffset + timeSeconds * speed)` và nội suy vị trí trên đường cong/thể tích. Nhờ đó, nhảy tới bất kỳ frame nào (khi scrub hoặc resume job render) đều cho đúng vị trí hạt.
5. **Custom Shader Uniforms**:
   - Truyền trực tiếp `uTime = frameContext.timeSeconds` và `uSeed = scene.seed` vào shader.
6. **Scene Transitions**:
   - Tính hệ số pha trộn `alpha = clamp((time - transStart) / transDuration, 0, 1)` theo thời gian tuyệt đối.

---

## 12. Rendering Pipeline (Offline Playwright + Chromium + FFmpeg)

### Quy trình 11 bước
1. **Load & Validate**: Đọc `scene.json` (hoặc biên dịch từ template + params), validate bằng Zod, giải quyết `fragments` và kiểm tra schema từng component.
2. **Resolve & Preload Assets**: Kiểm tra mọi `assetId` tồn tại cục bộ qua `AssetManager`, kiểm tra license/manifest, khởi động `LocalServer` (HTTP `127.0.0.1:<randomPort>`) phục vụ bundle browser và thư mục `assets/`.
3. **Initialize Rendering Environment**: Khởi chạy Chromium qua Playwright với bộ cờ GPU phù hợp OS (hoặc SwiftShader nếu máy không có GPU), đặt viewport đúng `width x height` và `deviceScaleFactor: 1`, mở URL `/?mode=render`.
4. **Compile & Prepare Shaders**: Gọi `window.__CLIPFORGE__.loadScene(scene, { quality })`. Engine nạp toàn bộ GLB/texture/HDRI, chờ `document.fonts.ready`, chạy `renderer.compileAsync(scene, camera)` (hoặc `compile`) và render 1 warm-up frame để tránh giật/đen ở frame 0.
5. **Initialize Animation Timeline**: Xây dựng GSAP paused timeline và kiểm tra tổng số frame `totalFrames = Math.round(durationSeconds * fps)`.
6. **Render Each Frame**: Vòng lặp `frameIndex = startFrame .. totalFrames - 1`. Nếu chế độ `--resume` bật và file `frame_000123.png` đã tồn tại và hợp lệ (size > 0), bỏ qua frame đó. Gọi `window.__CLIPFORGE__.renderFrame(frameIndex)` (bên trong chờ WebGL flush + overlay DOM layout 2 frame hoặc `requestAnimationFrame` đồng bộ).
7. **Capture Rendered Frames**: Chụp viewport bằng `page.screenshot({ path, type: "png", animations: "disabled" })` (chụp được cả WebGL canvas lẫn 2D HTML/SVG overlay).
8. **Encode Video**: Gọi FFmpeg đọc chuỗi `frame_%06d.png` với `-framerate <fps>`, mã hóa `libx264`, `-pix_fmt yuv420p`, `-crf <theo quality>`, `-movflags +faststart`.
9. **Compose Audio & Captions**: Nếu có audio tracks, xây dựng `-filter_complex` (`adelay`, `volume`, `afade`, `amix`) mã hóa `aac`. Nếu có captions, tạo file `.srt`/`.ass` tạm thời để burn-in (hoặc mux soft subtitle tùy cấu hình).
10. **Export Final Video**: Ghi ra file đích (`.mp4`) theo cơ chế atomic (ghi file `.tmp.mp4` rồi rename) và giữ lại image sequence nếu người dùng chọn `--keep-frames` hoặc `--format sequence`.
11. **Generate Render Report & Cleanup**: Ghi `render-report.json` (thời gian, FPS trung bình, GPU info, warnings), đóng browser, tắt local server và dọn thư mục tạm trong khối `finally` (kể cả khi nhận `SIGINT`/`SIGTERM`).

### Đánh giá tối ưu hóa tương lai: Direct Frame Streaming tới FFmpeg
- **MVP**: Dùng **image sequence (PNG trên đĩa)**. Lý do: hỗ trợ resume job tự nhiên khi crash giữa chừng, dễ debug từng frame lỗi, không sợ tắc pipe backpressure khi FFmpeg chậm hơn GPU.
- **Tương lai (Post-MVP)**: Bổ sung chế độ `--stream-pipe` truyền PNG/raw buffer trực tiếp qua `stdin` của FFmpeg (`-f image2pipe -vcodec png -i -`) để giảm I/O ổ cứng cho video dài (long-form 10-30 phút).

### Hỗ trợ vận hành
- **Progress**: Thanh tiến độ + ETA + tốc độ ms/frame trên CLI.
- **Cancellation**: Bắt `SIGINT`/`SIGTERM`, dừng vòng lặp render an toàn, lưu trạng thái checkpoint và đóng Chromium/FFmpeg không để zombie process.
- **Resumable Jobs**: Lưu `job.json` (hash của `scene.json` + cấu hình render) trong thư mục tạm `.clipforge-tmp/<jobId>/`. Nếu chạy lại với `--resume <jobId>` và hash khớp, tiếp tục từ frame chưa hoàn thành.
- **GPU Diagnostics**: Lệnh `clipforge doctor` kiểm tra Node, FFmpeg (codecs `libx264`, `aac`), Chromium binary, WebGL2 renderer string và cảnh báo nếu đang rơi về SwiftShader.

---

## 13. Visual Quality Strategy

### Chiến lược hình ảnh
- **Color Management**: Bật `renderer.outputColorSpace = THREE.SRGBColorSpace` và `THREE.ColorManagement.enabled = true`. Sử dụng `ACESFilmicToneMapping` (hoặc `AgXToneMapping` có sẵn trong Three.js mới, rất đẹp cho highlight sáng không bị bệt màu).
- **Lighting**: Kết hợp HDRI qua `PMREMGenerator` làm ánh sáng môi trường + 1-2 đèn định hướng tạo bóng đổ mềm (`PCFSoftShadowMap`), tránh cảnh bị phẳng.
- **Post-Processing Order** (`pmndrs/postprocessing`):
  `RenderPass` -> `N8AOPostPass` (hoặc `SSAOEffect`) -> `EffectPass(DepthOfField, Bloom, ToneMapping, ColorGrading, SMAA)`.
  *Lưu ý*: Khi dùng AO, tắt MSAA trên EffectComposer và dùng `SMAAEffect` ở cuối để tránh lỗi depth buffer.
- **Distinguishing Illustrative vs Scientific**: Tài liệu hóa rõ trong metadata của template/effect xem hiệu ứng là minh họa (illustrative, VD: hạt mưa procedural) hay mô phỏng chính xác (chưa có ở MVP).

### 4 Preset Chất lượng Render

| Preset | Resolution Scale | Shadow Map | Antialiasing | Ambient Occlusion | Bloom / DoF / Grading | FFmpeg CRF | Mục đích |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `preview` | `0.5x` (hoặc `720p` cap) | Off / `512` | Off / FXAA | Off | Off | `26` (`veryfast`) | Xem nhanh bố cục, test animation, CI smoke test |
| `standard` | `1.0x` | `1024` PCFSoft | SMAA (Low) | Off / nhẹ | Color grading nhẹ | `20` (`medium`) | Mặc định cho sản xuất nhanh, GPU 4 GB VRAM |
| `high` | `1.0x` | `2048` PCFSoft | SMAA (High) | Bật (half-res) | Bloom + Grading | `17` (`slow`) | Xuất bản chuyên nghiệp YouTube/Shorts |
| `cinematic` | `1.25x` supersample (tùy VRAM) | `4096` PCFSoft | SMAA (Ultra) | Bật (full-res) | Bloom + DoF + Grading | `14` (`slow`) | Cảnh quay cận sản phẩm/kiến trúc chất lượng cao |

---

## 14. Asset Management

- **Các loại asset hỗ trợ**: GLB/glTF (`models/`), PNG/JPG/WebP/KTX2 (`textures/`, `images/`), HDR/EXR (`hdri/`), WOFF2/TTF (`fonts/`), WAV/MP3/OGG (`audio/`).
- **Manifest (`assets/manifest.json`)**: Validate bằng Zod. Mỗi asset khai báo:
  - `id`, `type`, `path` (tương đối trong `assets/`), `license` (VD: `CC0-1.0`, `CC-BY-4.0`, `MIT`), `author`, `sourceUrl`, `attribution` (bắt buộc nếu license yêu cầu), `sha256` (tùy chọn để kiểm tra toàn vẹn).
- **Chính sách Offline**:
  - `AssetLoader` chỉ chấp nhận URL nội bộ từ `LocalServer` (`/assets/...`).
  - Trong `BrowserRenderer`, chặn mọi request ra internet (route abort cho mọi host khác `127.0.0.1` / `localhost`) để đảm bảo tuyệt đối không tải asset ngoài trong lúc render offline.
- **Caching & Resource Disposal**:
  - `AssetLoader` cache GLTF/Texture/HDRI theo `assetId` trong suốt phiên chạy để nhiều entity cùng dùng chung texture/geometry gốc (clone mesh, share geometry & material khi không đổi uniform).
  - Mọi tài nguyên tạo mới đều qua `ResourceTracker.track()` và giải phóng sạch khi đổi scene hoặc kết thúc job.

---

## 15. Cross-Platform Compatibility (Windows & Linux)

| Khía cạnh | Windows (VD: máy dev hiện tại) | Linux (Desktop / Server / CI) | Giải pháp trong ClipForge |
| :--- | :--- | :--- | :--- |
| **Chromium GPU Flags** | `--ignore-gpu-blocklist --use-gl=angle --use-angle=d3d11` | GPU thật: `--ignore-gpu-blocklist --use-angle=vulkan --enable-features=Vulkan --disable-vulkan-surface` (hoặc `gl-egl`). Không GPU: `--use-angle=swiftshader --enable-unsafe-swiftshader` | Tự nhận diện `process.platform` trong `BrowserRenderer.ts`, cho phép ghi đè qua cờ CLI `--gpu-backend auto|d3d11|vulkan|egl|swiftshader`. |
| **Dual-GPU Laptop (Intel + NVIDIA GTX 1650)** | Chromium có thể mặc định chọn Intel UHD thay vì GTX 1650 | PRIME offload (`__NV_PRIME_RENDER_OFFLOAD=1`) | `clipforge doctor` in rõ tên GPU đang dùng qua `WEBGL_debug_renderer_info` và hướng dẫn chỉnh Windows Graphics Settings (High Performance cho Chromium) nếu phát hiện đang chạy trên iGPU. |
| **File Paths & Line Endings** | `\` vs `/` và CRLF | `/` và LF | Chuẩn hóa đường dẫn nội bộ dùng `path.posix` cho URL/asset ref và `path.resolve` cho filesystem; không nối chuỗi bằng `/` cứng khi truyền cho FFmpeg trên Windows (escape đúng cho FFmpeg `subtitles` filter trên Windows vì dấu `:` trong ổ đĩa `C:\`). |
| **Fonts cho Overlay & Captions** | Bộ font hệ thống khác Linux | Thiếu font Windows gây lệch layout overlay | Đóng gói tối thiểu 1-2 font mã nguồn mở (VD: Inter, JetBrains Mono - OFL) ngay trong `assets/fonts/` và load qua `@font-face` cục bộ + truyền `fontsdir` cho FFmpeg. |
| **FFmpeg Discovery** | Scoop/Chocolatey/PATH | apt/dnf/PATH | Kiểm tra `ffmpeg` trong `PATH` hoặc biến môi trường `CLIPFORGE_FFMPEG_PATH` trong `clipforge doctor`. |

---

## 16. Testing Strategy

Sử dụng **Vitest** cho unit/schema/template tests và **Playwright + FFmpeg** cho integration/e2e tests.

1. **Unit Tests (`tests/unit/`)**:
   - **Schema validation**: Test các `scene.json` hợp lệ và các case lỗi (thiếu field, sai version, chứa cấu trúc không hợp lệ, `fps <= 0`).
   - **PRNG & Math**: Kiểm tra `seed` giống nhau sinh chuỗi giống nhau 100%, khác `seed` sinh chuỗi khác nhau.
   - **Template Compiler**: Kiểm tra cả 8 template với `defaultParams` và các `presets` đều sinh ra `SceneDefinition` pass Zod validation mà không cần DOM/WebGL.
   - **Component Registry**: Kiểm tra đăng ký trùng ID, validate props lỗi, lookup theo category.
   - **Audio/FFmpeg Command Builder**: Unit test kiểm tra mảng tham số FFmpeg sinh ra đúng cho 0, 1, và nhiều audio track + fade + caption (không cần chạy FFmpeg thật).
2. **Integration & Determinism Tests (`tests/integration/`)**:
   - **Vertical Slice E2E**: Render một scene test 10 frame (`320x180`, `preview`) -> xuất MP4 -> dùng `ffprobe` xác nhận file phát được, đúng độ phân giải, đúng FPS, đúng thời lượng, có stream audio (khi cấu hình audio).
   - **Determinism Check**: Render cùng 1 scene (có particles + camera animation + seed cố định) 2 lần liên tiếp tại các frame `0`, `15`, `29` (và so sánh chạy tuần tự vs nhảy cóc trực tiếp tới frame `29`). So sánh hash PNG (hoặc pixel diff = 0 trong cùng backend).
   - **Resource Disposal Check**: Load và dispose liên tiếp 5 scene trong cùng 1 tab Chromium, kiểm tra `renderer.info.memory.geometries === 0` và `textures === 0` sau khi dispose.
   - **8-Template Smoke Render**: Render 3 frame đại diện (đầu/giữa/cuối) cho mỗi template trong 8 template, kiểm tra không có `pageerror`, `console.error`, hay khung hình đen toàn bộ.

---

## 17. Performance Strategy

Tối ưu cho GPU phổ thông (mục tiêu tham chiếu: **GTX 1650 4 GB VRAM**):
- **InstancedMesh**: Mọi đối tượng lặp (hạt mưa, cột công trình, bulông, thanh biểu đồ lớn, hạt dòng chảy) đều dùng `THREE.InstancedMesh` hoặc `THREE.Points` để giữ draw calls thấp (< 100 draw calls cho các scene MVP).
- **CSG Baking & Caching**: `three-bvh-csg` chỉ chạy 1 lần lúc `create()` (không chạy lại mỗi frame). Nếu cần hiệu ứng cắt lớp động (animated cutaway), ưu tiên dùng **WebGL Clipping Planes** (gần như miễn phí trên GPU) thay vì chạy lại CSG từng frame.
- **Shader Pre-compilation**: Gọi `renderer.compile()` trước khi vào vòng lặp capture frame.
- **VRAM Budget & Disposal**: Giới hạn kích thước texture tối đa (mặc định 2048px ở `standard`, 1024px ở `preview`), giải phóng ngay geometry trung gian sau khi tính CSG, không giữ nhiều `WebGLRenderTarget` thừa.
- **Browser Lifecycle trong Batch Render**: Tái sử dụng 1 instance Chromium cho các job liên tiếp trong `clipforge batch`, nhưng tạo mới `BrowserContext`/`Page` sau mỗi video để giải phóng hoàn toàn bộ nhớ GPU/JS của video trước.

---

## 18. Implementation Milestones

Mỗi milestone kết thúc bằng một sản phẩm chạy được, kiểm thử được và tạo ra giá trị cụ thể.

### Milestone 0: Khởi tạo dự án & Công cụ chẩn đoán (Foundation)
- Khởi tạo `package.json`, `tsconfig.json` (strict), `vite.config.ts`, `vitest.config.ts`, `.gitignore`.
- Cài đặt core dependencies, kiểm tra peer compatibility, cài Chromium qua Playwright.
- Xây dựng lệnh `clipforge doctor` (kiểm tra Node, FFmpeg, Chromium, WebGL GPU info).
- **Kết quả kiểm chứng**: `npm test` chạy pass, `clipforge doctor` báo đầy đủ môi trường trên Windows.

### Milestone 1: Minimal Vertical Slice (JSON -> MP4)
- Định nghĩa `scene.schema.ts` (v1 bản gọn: metadata, video, seed, camera, lights, primitive box/sphere, keyframe transform, render preset cơ bản).
- Xây dựng `SceneEngine`, `AnimationEngine` (GSAP paused timeline), `RenderingEngine` (WebGLRenderer cơ bản), `runtimeBridge.ts`.
- Xây dựng `LocalServer`, `BrowserRenderer`, `FfmpegComposer` (PNG sequence -> MP4 H.264) và lệnh `clipforge validate`, `clipforge render`.
- **Kết quả kiểm chứng**: 1 file `scenes/hello-cube.json` render ra được file MP4 phát mượt, đúng độ phân giải/FPS và pass test determinism cơ bản.

### Milestone 2: Core Engines, Component Registry & Minimal Preview UI
- Xây dựng `ComponentRegistry`, `ResourceTracker`, `AssetLoader` + `AssetManager` (có `assets/manifest.json` và chặn tải mạng ngoài).
- Hoàn thiện `GeometryEngine` (extrusion, tube, terrain, `three-bvh-csg`, GLB loader), `MaterialEngine` (PBR presets, HDRI, custom GLSL), `CameraEngine` (orbit, dolly, tracking, iso, path).
- Xây dựng `RenderingEngine` đầy đủ với `pmndrs/postprocessing` và 4 presets (`preview`, `standard`, `high`, `cinematic`).
- Xây dựng Minimal Browser Preview UI + lệnh `clipforge preview` (chọn template/JSON, play/pause, timeline scrubber, frame step, camera inspect, quality preset, render stats).
- **Kết quả kiểm chứng**: Preview UI hoạt động mượt trên trình duyệt, `ResourceTracker` test pass (0 memory leak khi đổi scene).

### Milestone 3: Effects, Overlays, Audio & Captions
- Xây dựng `EffectsEngine` (rain, water, flow particles, arrows, trails, highlight, section planes, exploded group) đảm bảo stateless deterministic.
- Xây dựng `OverlayEngine` (2D screen-space + 3D world-space projection: title, subtitle, technical label, callout, dimension, counter, progress, legend).
- Mở rộng `FfmpegComposer` hỗ trợ multi-track audio (narration, BGM, SFX, volume, fade) và caption sync (SRT/ASS).
- Thêm tính năng Job Resume, Cancellation (`SIGINT`), Render Report và lệnh `clipforge batch`.
- **Kết quả kiểm chứng**: Render được video có đầy đủ 3D + 2D overlay + nhạc nền + narration + phụ đề, hủy giữa chừng và resume thành công.

### Milestone 4: 8 MVP Demonstration Templates (chia 2 đợt nhỏ)
- **Đợt 4A (4 templates cốt lõi)**:
  1. `architectural-cutaway`
  2. `mechanical-exploded`
  3. `data-visualization`
  4. `size-comparison`
- **Đợt 4B (4 templates còn lại)**:
  5. `scientific-solar`
  6. `product-showcase` (kèm 1 GLB mẫu CC0 cục bộ)
  7. `process-workflow`
  8. `construction-animation`
- Hoàn thiện lệnh `clipforge templates` và hỗ trợ tham số hóa qua CLI/Preview UI.
- **Kết quả kiểm chứng**: Cả 8 template đều pass Zod validation, xem được trong Preview UI và xuất được MP4 hoàn chỉnh.

### Milestone 5: Hardening, Cross-Platform & Nghiệm thu MVP
- Chạy full test suite (Unit + Integration + Determinism + 8-template smoke render).
- Kiểm thử tương thích Linux (WSL2 hoặc Docker/GitHub Actions Ubuntu với SwiftShader) để xác nhận không có lỗi đường dẫn, font hay FFmpeg filter.
- Tinh chỉnh hiệu năng trên GTX 1650, viết tài liệu `docs/SCENE_FORMAT.md` và `README.md`.
- **Kết quả kiểm chứng**: Đạt toàn bộ tiêu chí ở mục 20.

---

## 19. Technical Risks và Mitigation

| Rủi ro | Mức độ | Cách giảm thiểu |
| :--- | :--- | :--- |
| **Chromium chọn nhầm Intel iGPU hoặc fallback SwiftShader** gây render rất chậm | Cao | `clipforge doctor` phát hiện sớm và báo tên renderer thực tế; cho phép truyền `--gpu-backend`; tài liệu hóa cách chọn High Performance GPU trên Windows và Vulkan/EGL trên Linux. |
| **Sai lệch determinism nhỏ (1-2 bit màu)** giữa GPU khác nhau hoặc giữa hardware GPU và SwiftShader | Trung bình | Khẳng định determinism trong phạm vi môi trường kiểm soát (cùng OS + GPU + Chromium). Dùng stateless math + seeded PRNG + tắt temporal jitter không xác định trong AO/AA khi render offline. |
| **Rò rỉ bộ nhớ GPU / WebGL Context Lost** khi render video dài hoặc batch nhiều video | Cao | Bắt buộc dùng `ResourceTracker` cho mọi component; không tạo mới geometry/material trong `update()`; tái tạo browser page giữa các video trong `batch`; hỗ trợ `--resume` nếu crash. |
| **Đường dẫn FFmpeg `subtitles` filter lỗi trên Windows** (do dấu `:` và `\` trong `C:\...`) | Trung bình | Escape chuẩn cho libass filter hoặc chạy FFmpeg với `cwd` là thư mục job tạm để chỉ truyền tên file tương đối `captions.ass`. |
| **Tương thích phiên bản giữa `three`, `postprocessing`, `three-bvh-csg`** | Trung bình | Pin phiên bản ổn định trong `package.json`, khóa bằng `package-lock.json`, kiểm chứng ngay ở Milestone 0 trước khi viết code engine. |
| **Overlay 2D DOM bị lệch nhịp hoặc chưa load font khi chụp frame** | Trung bình | Đóng gói font cục bộ, `await document.fonts.ready` lúc load scene; dùng `requestAnimationFrame` barrier sau khi cập nhật DOM overlay trước khi trả promise `renderFrame` về Playwright. |
| **Ràng buộc license GSAP** nếu tương lai muốn mở rộng thành visual editor | Thấp (MVP) | MVP chỉ là engine lập trình/JSON + preview tối giản nên hoàn toàn hợp lệ. Bọc GSAP sau lớp `AnimationEngine` để có thể thay thế bằng evaluator nội bộ nếu sau này phát triển visual editor. |

---

## 20. MVP Acceptance Criteria

MVP được coi là hoàn thành khi đạt đủ 12 điều kiện sau:
1. Cả 8 template mẫu đều tạo ra `scene.json` hợp lệ theo Zod schema.
2. Cả 8 template dùng chung một core engine và một offline rendering pipeline.
3. Có thể preview và render trực tiếp từ một file `scene.json` bất kỳ.
4. Sửa tham số trong `scene.json` (kích thước, màu sắc, dataset, thời lượng, camera...) không cần sửa code engine.
5. Thêm một template mới không cần chỉnh sửa `RenderingEngine` hay `RenderPipeline`.
6. Cấu hình được độ phân giải (9:16, 16:9, 1:1, custom), FPS (24/30/60), thời lượng và 4 quality presets.
7. Video xuất ra hỗ trợ audio (narration, BGM, SFX với fade/volume) và phụ đề đồng bộ.
8. File MP4 xuất ra (H.264 + AAC, `yuv420p`) phát được bình thường trên trình phát phổ biến (VLC, Windows Media Player, trình duyệt).
9. Kiểm thử tự động xác nhận deterministic frame rendering trong cùng môi trường kiểm soát (so sánh chạy tuần tự vs seek ngẫu nhiên).
10. Bộ test tự động (Vitest + integration tests) bao phủ schema, PRNG, template compilation, resource disposal và render pipeline.
11. Dự án cài đặt và chạy kiểm thử thành công trên cả Windows và Linux.
12. Toàn bộ core engine và 8 template chạy hoàn toàn offline, không phụ thuộc dịch vụ AI bên ngoài.

---

## 21. Future Roadmap (Sau MVP)

- **Giai đoạn 2 - Hiệu năng & Đồ họa nâng cao**:
  - Direct frame streaming qua pipe tới FFmpeg (`image2pipe`) cho video dài.
  - Thử nghiệm `WebGPURenderer` + TSL làm backend thứ hai song song WebGL2.
  - Tích hợp tùy chọn `three-gpu-pathtracer` cho chế độ render ảnh tĩnh / cinematic đặc biệt.
  - Công cụ tối ưu asset tự động dựa trên `@gltf-transform/cli`.
- **Giai đoạn 3 - Mô phỏng & Thành phần chuyên sâu**:
  - Tích hợp tùy chọn `@dimforge/rapier3d-compat` (fixed timestep deterministic physics) cho các cảnh va chạm/rơi tự do.
  - Mở rộng thư viện component cho biểu đồ nâng cao (line/pie/map 3D), cơ khí phức tạp và hiệu ứng thời tiết.
- **Giai đoạn 4 - AI Extension độc lập (`extensions/ai`)**:
  - Module tách rời sinh dữ liệu có cấu trúc (topic -> research -> script -> storyboard -> chọn template -> `scene.json` hợp lệ theo JSON Schema xuất từ Zod).
  - Tích hợp TTS tạo file narration + word-level timestamps cho captions.
  - Batch content generator tạo hàng loạt video từ danh sách chủ đề.

---

## Giả định, Độ phức tạp cần tránh & Các quyết định chưa chốt

### Giả định chính
- Quá trình render offline chạy cục bộ trên máy có FFmpeg cài sẵn trong `PATH` (hiện máy dev đã có `FFmpeg 9.1` và `Node 26.15.1`).
- Các asset mẫu cho MVP (1 model GLB cho `product-showcase`, 1-2 file HDRI, 1 font chữ, 1 đoạn audio mẫu) sẽ dùng tài nguyên giấy phép CC0/OFL hoặc tự sinh bằng script (VD: WAV sine/ambient và GLB procedural) để repo tự chứa 100% và không vi phạm bản quyền.
- Không cần tạo git commit/remote cho tới khi người dùng yêu cầu (hiện thư mục chưa khởi tạo Git).

### Độ phức tạp thừa sẽ tránh trong MVP
- Không tạo monorepo nhiều package (`packages/*`) phức tạp; dùng 1 `package.json` duy nhất với phân tách thư mục rõ ràng `src/shared`, `src/engine`, `src/node`, `src/preview`.
- Không xây hệ thống dynamic plugin loader hay sandboxing code người dùng.
- Không xây timeline editor kéo thả trong Preview UI (chỉ làm thanh scrub + step frame + JSON/param panel).
- Không dùng `three-gpu-pathtracer`, `Rapier` hay `WebGPU` trong MVP để tránh phân tán nguồn lực.

### Đề xuất giảm phạm vi (nếu muốn rút ngắn thời gian ra mắt v0.1)
- Có thể dùng `SSAOEffect` có sẵn của `postprocessing` thay vì thêm `n8ao` ở Milestone 2, rồi nâng cấp lên `n8ao` khi tinh chỉnh chất lượng ở Milestone 5.
- Với 8 template, có thể chốt Milestone 4A (4 template đầu) là bản v0.1 beta để nghiệm thu sớm quy trình trước khi hoàn thiện 4 template còn lại ở Milestone 4B.

### Các quyết định đã chốt
1. **Git**: Khởi tạo `git init` ngay ở Milestone 0 và commit theo từng giai đoạn (conventional commits).
2. **Ambient Occlusion**: Tích hợp `n8ao` nếu tương thích ổn định với phiên bản `three` và `postprocessing` đã cài (fallback sang `SSAOEffect` nếu có xung đột peer dependency).
3. **Captions khi xuất MP4**: Hỗ trợ cả 2 chế độ (`burn-in` và `soft`), mặc định dùng `burn-in` để hiển thị nhất quán trên mọi trình phát và nền tảng short-form.
4. **Asset mẫu**: Tự tạo script sinh asset mẫu cục bộ (`.glb`, `.hdr`, `.wav`, kèm `assets/manifest.json`) để repo tự chạy hoàn toàn offline.
