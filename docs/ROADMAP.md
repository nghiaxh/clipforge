# Lộ trình phát triển (Roadmap)

Tài liệu ghi trạng thái hiện tại của ClipForge, các khoảng trống cần xử lý và kế hoạch cải thiện theo giai đoạn.

## 1. Trạng thái hiện tại (v0.1.0 — MVP)

Đã có:

- Schema scene JSON v1.0 validate bằng Zod, báo lỗi theo field.
- Engine xác định: GSAP paused timeline, PRNG có seed, effect procedural stateless.
- 12 component built-in, 8 template với preset 16:9 / 9:16.
- Rendering Three.js: PBR material, HDRI, shadow, tone mapping, SMAA, N8AO, Bloom, color grading.
- Overlay 2D/3D, audio mix nhiều track, caption SRT (burn-in / soft).
- Pipeline offline Playwright + FFmpeg, báo cáo render JSON, chặn network ngoài, huỷ bằng `Ctrl+C`.
- CLI 6 lệnh, Preview UI tối giản, 8 scene mẫu trong `examples/`.
- Unit + integration test (schema, PRNG, FFmpeg args, template, disposal, determinism, smoke render).
- CI GitHub Actions, tài liệu đầy đủ, license MIT.

## 2. Khoảng trống & rủi ro chính

1. **Schema có field chưa xử lý** (dễ gây hiểu nhầm):
   - `scenes[]`: engine chỉ dùng `scenes[0]`; `startTime`, `duration`, `transitionIn` bị bỏ qua.
   - `fragments`: có trong schema nhưng chưa resolve.
   - `render.postprocessing.dof` và cờ `dof` của preset: chưa cài đặt.
   - `resolutionScale` của preset: chưa áp dụng.
2. **Preview UI tối giản**: chưa nạp file JSON từ đĩa/URL, chưa hiển thị/chỉnh tham số template, chưa validate Zod khi Apply JSON, chưa điều khiển camera.
3. **CLI & vận hành**:
   - Chưa có `--version`; help chưa đầy đủ tùy chọn từng lệnh.
   - Chưa có resume/checkpoint job; `skippedResumedFrames` luôn 0.
   - Chưa có `--caption-mode`, `--format sequence|mp4`, `--overwrite`, overrides video/seed.
   - Batch chạy tuần tự, chưa dùng lại Chromium, chưa xử lý `SIGTERM`, chưa có báo cáo tổng hợp.
   - Progress log mỗi 10 frame, chưa có ETA.
4. **Chất lượng mã**:
   - Chưa có formatter/linter (Prettier hoặc Biome).
   - Chưa có test riêng cho `AnimationEngine`, `OverlayEngine`, disposal trong browser, và kiểm tra MP4 bằng ffprobe cho audio stream.
   - Determinism mới test 1 scene nhỏ.
5. **Thư viện component** còn ít so với nhu cầu thực tế (thiếu extrusion, section plane, arrow, motion trail, highlight outline, smoke, sky-dome, axis frame, dimension ruler, camera rig, lighting preset, gear có răng thật...).
6. **Asset & tài liệu**: `AssetManager` chưa kiểm tra `sha256`; chưa có font cục bộ cho overlay/caption; chưa có ảnh/GIF demo trong README.
7. **Chưa xác minh Linux thực tế ngoài CI** và chưa có Docker/release artifact.

## 3. Đề xuất bổ sung

### Tính năng người dùng thấy ngay
- Preview UI: kéo-thả file JSON, form tham số template, chọn preset 16:9/9:16, validate Zod, nút render MP4 từ UI, camera inspect.
- CLI: `--version`, overrides `--width/--height/--fps/--duration/--seed`, `--caption-mode burn-in|soft|none`, `--format mp4|sequence`, progress có ETA.
- Thư viện `examples/` mở rộng và ảnh thumbnail/GIF minh hoạ.
- `clipforge init` hoặc `templates export --preset` để tạo scene nhanh.

### Năng lực engine
- Multi-segment scenes với transition fade.
- Fragments resolver dùng lại các khối scene (studio lighting, grid, HUD).
- DoF, vignette, resolution scaling đúng theo preset.
- Section plane / clipping động, highlight outline, arrow, motion trail, sky-dome, axis frame, dimension ruler.
- MaterialEngine: texture maps (albedo/normal/roughness), custom GLSL shader, material preset mở rộng.
- Camera rigs: orbit, dolly, tracking, spline path; animate `fov`/`zoom`.
- Font cục bộ (ví dụ Inter, JetBrains Mono) cho overlay và caption.
- API gọi engine như thư viện ngoài CLI.

### Vận hành & tin cậy
- Resumable job (`job.json`, `--resume`), bỏ qua frame PNG hợp lệ đã có, xử lý `SIGINT`/`SIGTERM`.
- Batch dùng lại một Chromium, tạo context/page mới mỗi video, tổng hợp báo cáo.
- Direct frame streaming tới FFmpeg (`image2pipe`) cho video dài.
- Docker image / release artifact; test CI trên Windows + Ubuntu.
- Kiểm tra `sha256` asset.

### Chất lượng mã & cộng đồng
- Formatter/linter (Biome/ESLint + Prettier), script `lint`, `format`.
- Coverage threshold cho `src/shared` và `src/templates`.
- Test bổ sung cho animation, overlay, disposal trong browser, ffprobe audio/caption.
- Benchmark hiệu năng cho 4 preset trên GPU tham chiếu 4 GB VRAM.

## 4. Lộ trình theo giai đoạn

### Giai đoạn 0 — Nền tảng (đã hoàn thành phần lớn)
| Việc | Trạng thái |
| :--- | :---: |
| MIT `LICENSE`, `CONTRIBUTING.md`, `CHANGELOG.md`, `SECURITY.md`, `.editorconfig`, issue/PR templates | ✅ |
| CI GitHub Actions (typecheck, build, unit test Ubuntu + Windows; integration Ubuntu) | ✅ |
| `examples/` + script `examples:export`; script `assets:generate` | ✅ |
| Test `ResourceTracker`, schema mở rộng, guard cấm `Math.random()` | ✅ |
| JSDoc đánh dấu field chưa hỗ trợ trong schema/preset | ✅ |
| Formatter/linter và xác minh CI xanh lần đầu trên GitHub | ⬜ |

### Giai đoạn 1 — Hoàn thiện lõi (2 tuần)
| Việc | Ưu tiên | Tiêu chí hoàn thành |
| :--- | :---: | :--- |
| Multi-segment scenes + fade transition | P0 | Scene 2 segment render đúng timeline, có test deterministic |
| Resolution scale theo preset; DoF hoặc bỏ field khỏi schema | P1 | 4 preset cho kết quả khác biệt rõ, có test |
| Preview UI: nạp JSON, form tham số, validate Zod, camera inspect | P1 | Thao tác được không cần sửa code |
| CLI flags: `--version`, `--caption-mode`, `--format`, overrides video, progress ETA | P1 | Có test args, help đầy đủ |
| Font cục bộ + `fontsdir` cho caption | P1 | Render đúng trên máy thiếu font |
| `AssetManager` kiểm tra `sha256` | P1 | Hash sai bị từ chối, có test |

### Giai đoạn 2 — Mở rộng thư viện & độ tin cậy (3 tuần)
| Việc | Ưu tiên | Tiêu chí hoàn thành |
| :--- | :---: | :--- |
| Thêm 15–20 component (extrude, section plane, arrow, highlight, axis, dimension, gear có răng...) | P1 | Có schema + được template sử dụng + test |
| MaterialEngine: texture maps, GLSL shader, environment intensity | P1 | Có template demo shader/nước |
| Fragments resolver | P2 | Dùng lại fragment trong ≥ 3 template |
| Resumable job + `--resume`, xử lý `SIGTERM`, batch dùng lại browser | P1 | Kill giữa chừng → resume đủ frame → MP4 hợp lệ |
| Test ffprobe cho audio/caption stream | P1 | Integration test xác nhận bằng ffprobe |
| Benchmark và tối ưu draw call, instancing | P2 | Có số liệu 4 preset trên GPU 4 GB VRAM |

### Giai đoạn 3 — Chuyên nghiệp hoá & mở rộng (2–4 tuần)
| Việc | Ưu tiên | Tiêu chí hoàn thành |
| :--- | :---: | :--- |
| `docs/SCENE_FORMAT.md` sinh một phần từ Zod/JSON Schema, README có demo media | P2 | Tài liệu khớp schema |
| Render MP4 từ Preview UI, so sánh preset, responsive | P2 | Kiểm thử thủ công đạt |
| Direct frame streaming tới FFmpeg | P2 | `--stream-pipe` hoạt động, benchmark I/O |
| Docker/release artifact, versioning + changelog tự động | P2 | Tag tạo release artifact |
| Thêm template mới (giáo dục, chart line/pie, bản đồ 3D...) | P3 | Pass schema + smoke render |
| Extension AI tách biệt (`extensions/ai`): sinh scene JSON từ prompt, TTS | P3 | Không ảnh hưởng core offline |

## 5. Thứ tự ưu tiên ngắn hạn

1. Formatter/linter + xác minh CI chạy xanh trên GitHub.
2. Multi-segment scenes + resolution scale/DoF + CLI flags + Preview UI nhập JSON/tham số + font cục bộ.
3. Mở rộng component/material + resume/batch + ffprobe tests + fragments.
4. Demo media, Docker/release, streaming FFmpeg, template/AI mở rộng.

## 6. Rủi ro cần theo dõi

- **Độ phức tạp tăng khi thêm nhiều component**: giữ mỗi component nhỏ, schema riêng, có template smoke test.
- **Determinism giữa GPU/backend**: chỉ cam kết trong cùng môi trường kiểm soát; tránh phụ thuộc thời gian thực.
- **Thời gian CI**: tách unit test nhanh khỏi integration; dùng scene nhỏ cho smoke test.
- **License dependency**: GSAP Standard "No Charge" License cấm xây visual no-code editor cạnh tranh; ghi rõ trong `LICENSE` và `docs/ARCHITECTURE.md`.
- **VRAM 4 GB**: benchmark trước khi bật DoF/AO full-res mặc định; giữ preset `preview` nhẹ.
