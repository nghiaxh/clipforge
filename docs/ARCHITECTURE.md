# Kiến trúc (Architecture)

Tài liệu mô tả thiết kế hiện tại của ClipForge v0.1.0: các lớp, ranh giới module, luồng dữ liệu, pipeline render và các giới hạn đã biết.

## 1. Tổng quan

ClipForge biến một file `scene.json` đã kiểm định thành video MP4 một cách xác định (deterministic) và hoàn toàn offline.

```text
Scene JSON
   │  Zod validation (src/shared)
   ▼
Node.js Orchestrator (src/node)
   │  LocalServer → Playwright Chromium → PNG frames → FFmpeg → MP4
   ▼
Browser Runtime (src/engine)
   │  SceneEngine → ComponentRegistry, AnimationEngine, RenderingEngine,
   │                OverlayEngine, AssetLoader, ResourceTracker
   ▼
Components (src/components) + Templates (src/templates) + Preview UI (src/preview)
```

Có 3 lớp chính:

| Lớp | Thư mục | Môi trường | Vai trò |
| :--- | :--- | :--- | :--- |
| Shared core | `src/shared` | Node + Browser | Schema Zod, types, presets, PRNG có seed. Không import DOM, Node hay Three.js. |
| Browser runtime | `src/engine`, `src/components`, `src/templates`, `src/preview` | Trình duyệt (WebGL2) | Dựng scene, animation, render frame, overlay, nạp asset, preview UI. |
| Node orchestrator | `src/node`, `scripts` | Node.js | CLI, local HTTP server, Playwright, FFmpeg, quản lý asset, chẩn đoán GPU. |

## 2. Cấu trúc thư mục

```text
src/
├── shared/
│   ├── schema/scene.schema.ts   # Zod schema v1.0 + parseSceneDefinition/formatZodError
│   ├── types/core.ts            # FrameContext, EngineStats, RenderReport, QualityPreset
│   ├── types/component.ts       # ComponentDefinition, ComponentInstance, ComponentContext
│   ├── types/template.ts        # TemplateDefinition
│   ├── presets.ts               # QUALITY_PRESETS cho 4 preset
│   └── prng.ts                  # PRNG có seed (Mulberry32 + hash)
├── engine/
│   ├── SceneEngine.ts           # Vòng đời scene: loadScene, renderFrame, dispose
│   ├── RenderingEngine.ts       # WebGLRenderer + postprocessing + tone mapping
│   ├── AnimationEngine.ts       # GSAP paused timeline + keyframe
│   ├── OverlayEngine.ts         # Overlay DOM 2D và world-space projection
│   ├── AssetLoader.ts           # Nạp và cache GLB, texture, HDRI
│   ├── GeometryEngine.ts        # Tube, extrusion, terrain slice, CSG boolean
│   ├── ResourceTracker.ts       # Theo dõi và dispose GPU resource
│   └── runtimeBridge.ts         # Gắn window.__CLIPFORGE__ cho Playwright
├── components/
│   ├── registry.ts              # ComponentRegistry (Map id → definition)
│   └── builtin/coreComponents.ts # 12 component built-in
├── templates/
│   ├── registry.ts              # TemplateRegistry singleton
│   └── <tên-template>.ts        # 8 template thuần (params) => SceneDefinition
├── preview/
│   ├── index.html
│   ├── main.ts                  # Phân nhánh ?mode=render hay preview UI
│   ├── PreviewApp.ts            # UI preview tối giản
│   └── styles.css
└── node/
    ├── cli.ts                   # Entry point `clipforge`
    ├── commands/                # doctor, templates, validate, preview, render, batch
    ├── pipeline/
    │   ├── RenderPipeline.ts    # Điều phối render offline
    │   ├── LocalServer.ts       # Static server 127.0.0.1 port động
    │   ├── BrowserRenderer.ts   # Playwright + chụp PNG từng frame
    │   ├── FfmpegComposer.ts    # Encode MP4, trộn audio, caption SRT
    │   └── GpuDiagnostics.ts    # Kiểm tra FFmpeg, cờ GPU, WebGL2 probe
    └── assets/AssetManager.ts   # Đọc/validate manifest, resolve đường dẫn asset
```

## 3. Quy tắc ranh giới module

- `src/shared/**` chỉ chứa TypeScript thuần, dùng chung cho Node và trình duyệt.
- `src/engine/**` chỉ chạy trong môi trường có DOM/WebGL. Không đọc file cục bộ, không gọi FFmpeg.
- `src/node/**` chỉ chạy trên Node.js. Asset được phục vụ qua HTTP nội bộ (`127.0.0.1`) để tránh lỗi CORS `file://`.
- Component và template đăng ký vào registry, không tự tạo `WebGLRenderer`, `EffectComposer` hay vòng lặp render riêng.
- Chế độ render offline dùng URL `/?mode=render`: Preview UI không được mount để tiết kiệm bộ nhớ và giữ frame sạch.

## 4. Scene lifecycle trong browser

`SceneEngine` (`src/engine/SceneEngine.ts`) điều khiển toàn bộ vòng đời:

1. `loadScene(rawScene, { quality })`
   - Dispose scene cũ nếu có.
   - Validate lại bằng `parseSceneDefinition`.
   - Tính `totalFrames = max(1, round(durationSeconds * fps))`.
   - Dùng segment đầu tiên `scenes[0]`: dựng camera, ánh sáng, nạp HDRI (nếu có).
   - Tạo material từ `materials[]`, khởi tạo `RenderingEngine`.
   - Tạo entity từ component registry hoặc geometry primitive; validate `props` bằng schema của component.
   - Tạo effect từ registry.
   - Build timeline animation, nạp overlay.
   - Chờ `document.fonts.ready`, compile shader, render warm-up frame 0.
2. `renderFrame(frameIndex)`
   - Tính `FrameContext`: `timeSeconds = frameIndex / fps`, `progress = frameIndex / (totalFrames - 1)`, `seed`, kích thước.
   - Seek GSAP timeline, gọi `update(frame)` cho từng component, cập nhật overlay, render bằng composer hoặc renderer trực tiếp.
   - Trả `EngineStats`: draw calls, triangles, geometries, textures, thời gian render.
3. `disposeScene()` / `dispose()`
   - Gọi `dispose` của component, xoá overlay, kill timeline, dispose composer, xoá cache asset, giải phóng toàn bộ resource đã đăng ký với `ResourceTracker`.

`runtimeBridge.ts` gắn `window.__CLIPFORGE__` gồm `loadScene`, `renderFrame`, `dispose` để Playwright gọi trực tiếp.

## 5. Deterministic animation

- Thời gian rời rạc: `t = frameIndex / fps`, không dùng `Date.now()`, `performance.now()` hay delta realtime cho animation.
- GSAP master timeline ở trạng thái `paused`; mỗi lần render gọi `timeline.totalTime(t, false)`.
- Mọi yếu tố ngẫu nhiên dùng `createPrng(seed, salt)`; không dùng `Math.random()` trong `src/engine`, `src/components`, `src/templates` (có unit test kiểm tra).
- Effect procedural như mưa, hạt dòng chảy tính vị trí theo hàm đóng của `timeSeconds`, không tích phân trạng thái giữa các frame.
- Seek tới bất kỳ frame nào cho kết quả giống nhau trong cùng môi trường (OS, GPU, Chromium).

Property animation hỗ trợ: `position`, `rotation`, `scale`, `visible`, `camera.position`, `camera.target`, `camera.orbitAngle`, `material.opacity`, `material.emissiveIntensity`.

## 6. Component registry

Mỗi component là một `ComponentDefinition`:

```ts
interface ComponentDefinition<TConfig extends z.ZodTypeAny> {
  id: string;                     // ví dụ "effects.rain-field"
  category: ComponentCategory;
  schema: TConfig;                // Zod schema cho props
  create(config, ctx): ComponentInstance | Promise<ComponentInstance>;
}
```

- `ComponentRegistry` là `Map<string, ComponentDefinition>`, đăng ký tĩnh qua `registerBuiltinComponents()`.
- `ctx` cung cấp `scene`, `assets`, `getMaterial`, `trackObject`, `trackDisposable`, `createRng`.
- `ComponentInstance` trả về `object3D?`, `update?(frame)`, `dispose?`.
- Thêm component mới: tạo file trong `src/components/`, gọi `registry.register(...)`; không cần sửa `SceneEngine` hay `RenderingEngine`.

### Built-in components

| ID | Category | Mô tả |
| :--- | :--- | :--- |
| `geometry.glb-model` | geometry | Nạp model GLB/glTF cục bộ, override màu/metalness/roughness |
| `geometry.tube-path` | geometry | Ống dọc theo danh sách điểm |
| `architecture.cutaway-house` | architecture | Nhà cắt lớp bằng CSG (sub24), mái |
| `architecture.terrain-slice` | architecture | Lát đất + mặt cỏ |
| `architecture.staged-building` | architecture | Nhà nhiều tầng dựng theo giai đoạn |
| `environment.ground-grid` | environment | Lưới nền |
| `effects.rain-field` | effects | Mưa procedural (InstancedMesh, stateless) |
| `effects.flow-particles` | effects | Hạt chảy theo spline |
| `effects.water-level` | effects | Mực nước trong bể tăng dần |
| `mechanical.exploded-assembly` | mechanical | Cụm trục/bánh răng/vỏ tách lớp và lắp lại |
| `charts.bar-chart-3d` | charts | Biểu đồ cột 3D động |
| `scientific.solar-system` | scientific | Hệ mặt trời với quỹ đạo xác định |

## 7. Rendering & quality presets

`RenderingEngine` dùng `THREE.WebGLRenderer` (`antialias`, `powerPreference: "high-performance"`, `preserveDrawingBuffer`), color space sRGB, `PCFSoftShadowMap`, hỗ trợ clipping plane và tone mapping ACES/AgX/Neutral/Linear.

Post-processing dùng `pmndrs/postprocessing` khi quality khác `preview`:

- `RenderPass`
- `N8AOPostPass` (khi AO bật; tự fallback nếu GPU/context từ chối)
- `EffectPass`: Bloom (tùy chọn), BrightnessContrast + HueSaturation (color grading), SMAA.
- Khi có AO, composer tắt MSAA và dùng SMAA để tránh lỗi depth buffer.

| Preset | Shadow map | Antialiasing | AO | Bloom | Color grading | FFmpeg CRF / preset |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `preview` | Off (512) | none | none | Off | Off | 26 / `veryfast` |
| `standard` | 1024 | SMAA low | none | Off | On | 20 / `medium` |
| `high` | 2048 | SMAA high | half-res | On | On | 17 / `slow` |
| `cinematic` | 4096 | SMAA ultra | full-res | On | On | 14 / `slow` |

**Chưa áp dụng trong v0.1:** `resolutionScale` của preset (luôn render đúng `video.width x video.height`, pixel ratio 1), DoF (`postprocessing.dof` và cờ `dof`), nhiều scene segment (`scenes[1..]`, `transitionIn`), `fragments`.

## 8. Overlay engine

`OverlayEngine` tạo các phần tử DOM tuyệt đối trong overlay root, chụp chung với WebGL canvas qua `page.screenshot()`:

- `space: "screen"`: định vị theo `position.x` / `position.y` (px hoặc %).
- `space: "world"`: chiếu `worldPosition` qua camera, ẩn nếu nằm sau camera (`z > 1`).
- Loại overlay: `title`, `subtitle`, `label`, `callout`, `counter`, `progress`, `legend`, `image`.
- Hiển thị theo `startTime`/`endTime`; `counter` nội suy `from` → `to` theo `progress`; `progress` cập nhật chiều rộng thanh theo `progress`.

## 9. Pipeline render offline

`RenderPipeline.ts` phối hợp các bước:

1. Validate scene bằng Zod, resolve quality (CLI override hoặc `scene.render.quality`).
2. Kiểm tra bundle `dist/web/index.html` tồn tại.
3. Tạo job ID, thư mục tạm `.clipforge-tmp/<jobId>/frames`.
4. Khởi động `LocalServer` phục vụ `dist/web` và `assets/` trên `127.0.0.1` port động.
5. `BrowserRenderer` mở Chromium qua Playwright với cờ GPU theo OS/backend, viewport đúng kích thước video, `deviceScaleFactor: 1`.
6. Chặn mọi request ngoài `127.0.0.1`, `localhost`, `data:`, `blob:` và ghi warning.
7. Gọi `window.__CLIPFORGE__.loadScene(scene, { quality })`.
8. Với từng frame: kiểm tra `signal.aborted`, gọi `renderFrame(i)`, chụp `frame_%06d.png`, báo tiến độ.
9. Gom lỗi `pageerror`/`console.error` và fail job nếu có.
10. `FfmpegComposer` tạo SRT (nếu có captions), chạy FFmpeg đọc chuỗi PNG, trộn audio (delay, volume, fade in/out, `amix`), encode `libx264` + `yuv420p` + AAC, ghi file tạm rồi rename atomic.
11. Ghi `<output>.report.json`, đóng browser/server, dọn thư mục tạm (trừ khi `--keep-frames`).

### Xử lý lỗi & huỷ

- `clipforge render` bắt `SIGINT`, gọi `AbortController.abort()`; vòng lặp frame dừng và cleanup trong `finally`.
- FFmpeg bị kill (`SIGTERM`) khi signal abort.
- Browser luôn được đóng trong `finally`; server cũng vậy.

## 10. CLI & preview

- `src/node/cli.ts` dùng `node:util` `parseArgs`, điều phối 6 lệnh: `doctor`, `templates`, `validate`, `preview`, `render`, `batch`.
- `doctor` kiểm tra Node, FFmpeg (`libx264`, `aac`), Chromium WebGL2 và in vendor/renderer/backend; cảnh báo SwiftShader hoặc iGPU Intel trên Windows.
- `preview` spawn `vite` (dev server) để mở Preview UI: chọn template, quality, play/pause, bước frame, scrubber, sửa JSON và xem stats.
- Preview UI hiện chưa validate Zod khi Apply JSON và chưa nạp file từ đĩa (chỉ `JSON.parse`).

## 11. Asset & offline integrity

- `assets/manifest.json` khai báo `id`, `type`, `path`, `license`, `author`, `sourceUrl?`, `attribution?`, `sha256?`; validate bằng Zod trong `AssetManager`.
- Đường dẫn asset được resolve trong `assets/`; chặn path traversal ra ngoài.
- `AssetLoader` cache GLB/texture/HDRI theo đường dẫn trong một phiên scene; dispose khi đổi scene.
- Render offline chặn network ngoài; phù hợp với yêu cầu không phụ thuộc dịch vụ ngoài.
- `AssetManager` hiện chưa xác minh `sha256`.

## 12. Giới hạn đã biết của v0.1

- Chỉ render `scenes[0]`; `startTime`, `duration`, `transitionIn` của segment chưa có tác dụng.
- `fragments` được parse nhưng chưa resolve.
- Chưa cài đặt DoF, chưa áp dụng `resolutionScale`, clipping plane động, custom GLSL shader, texture map.
- Preview UI còn tối giản; chưa có resume job/checkpoint, batch chưa tái sử dụng browser.
- Chưa đóng gói font cục bộ cho overlay/caption.

## 13. Third-party license notes

- GSAP dùng theo Standard "No Charge" License: được phép dùng trong engine lập trình/JSON này, nhưng không được dùng để xây dựng công cụ visual no-code/low-code animation builder cạnh tranh với Webflow.
- Các dependency khác giữ license riêng (Three.js MIT, postprocessing Zlib, three-bvh-csg MIT, n8ao CC0-1.0, Zod MIT, Playwright Apache-2.0, Vite MIT, Vitest MIT).
- Mã nguồn ClipForge phát hành theo MIT (`LICENSE`).
