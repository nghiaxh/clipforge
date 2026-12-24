# Lộ trình phát triển (Roadmap)

Tài liệu ghi trạng thái hiện tại của ClipForge, các khoảng trống còn lại và kế hoạch cải thiện theo giai đoạn. Trạng thái dưới đây đối chiếu với mã nguồn tại thời điểm cập nhật, không đối chiếu với các kế hoạch cũ đã hoàn thành.

## 1. Trạng thái hiện tại (v0.1.0, MVP)

Đã có:

- Schema scene JSON v1.0 validate bằng Zod, báo lỗi theo đường dẫn field, kiểm tra chéo trùng `id`, liên kết asset/material/audio, segment chồng thời gian và vượt thời lượng video.
- Engine xác định cho nhiều scene segment: GSAP paused timeline, PRNG có seed, effect procedural stateless. Segment được chọn theo `startTime` và `duration`, `transitionIn` dạng `fade` chạy bằng biến CSS `--fade`, khoảng trống giữa các segment hiện màu nền.
- `resolutionScale` của 4 quality preset đã áp dụng qua `renderSize()`: preview 0.5, standard và high 1.0, cinematic 1.25. Canvas nội bộ dùng kích thước đã nhân hệ số, đầu ra PNG vẫn đúng `video.width x video.height`.
- 12 component built-in, 8 template với preset 16:9 và 9:16, 8 scene mẫu trong `examples/`.
- Rendering Three.js: PBR material, HDRI, shadow, tone mapping, SMAA, N8AO, Bloom, color grading.
- Overlay 2D/3D, audio mix nhiều track, caption SRT với ba chế độ `burn-in`, `soft` và `none`.
- Pipeline offline Playwright + FFmpeg: chặn network ngoài, báo cáo render JSON, encode MP4 theo kiểu ghi file tạm rồi đổi tên, hoặc xuất chuỗi PNG bằng `--format sequence`.
- CLI 6 lệnh kèm `--version`/`-v` và `--help`/`-h`: `doctor`, `templates`, `validate`, `preview`, `render`, `batch`.
- Lệnh `render` có ghi đè nháp `--width`, `--height`, `--fps`, `--duration`, `--seed`, cờ `--caption-mode`, `--format`, `--keep-frames`. Tiến độ chụp frame in phần trăm kèm ETA mỗi 10 frame.
- Lệnh `batch` tái sử dụng một local server và một Chromium cho mọi scene, xử lý `SIGINT` và `SIGTERM`, in tổng số scene thành công. Mỗi scene vẫn có file báo cáo riêng.
- Preview UI tối giản có validate Zod khi Apply JSON, báo lỗi theo field, nạp lại scene cũ khi lỗi và vô hiệu hóa nút điều khiển trong lúc nạp.
- `AssetManager.verifyAll()` tính SHA-256 theo stream và phân biệt file thiếu với file lệch hash. Manifest thật và hàm này có unit test.
- Biome cho lint và định dạng, có script `lint`, `format`, `format:check` và chạy trong CI. Unit test gồm 9 file, integration test gồm 2 file (vertical slice và smoke render mọi template).
- CI GitHub Actions: job quality chạy lint, format check, typecheck, build và unit test trên Ubuntu và Windows; job integration chạy render thật trên Ubuntu. License MIT.

## 2. Khoảng trống và rủi ro chính

1. **Schema có field chưa xử lý** (dễ gây hiểu nhầm):
   - `fragments`: có trong schema nhưng chưa resolve thành nội dung scene.
   - `render.postprocessing.dof`: được parse nhưng renderer chưa áp dụng.
2. **Preview UI tối giản**:
   - Chưa nạp file JSON từ đĩa/URL và chưa kéo thả file.
   - Chưa có form tham số template và chưa chọn preset tỉ lệ khung hình trong UI, template luôn dùng `defaultParams`.
   - Chưa điều khiển camera, chưa có nút render MP4 ngay trong UI, giao diện chưa responsive.
3. **CLI và vận hành**:
   - Chưa có resume/checkpoint job. Trường `skippedResumedFrames` trong báo cáo luôn bằng 0.
   - Chưa có cờ `--overwrite`. MP4 luôn ghi đè đích, còn `--format sequence` báo lỗi nếu thư mục đầu ra đã tồn tại.
   - `templates export` chỉ xuất theo `defaultParams`, chưa có lựa chọn preset hay tham số qua CLI.
   - Batch vẫn chạy tuần tự từng scene và chưa ghi file báo cáo tổng hợp.
   - Video dài vẫn qua chuỗi PNG trung gian, chưa streaming frame thẳng vào FFmpeg.
4. **Chất lượng mã và kiểm thử**:
   - Chưa có test riêng cho `AnimationEngine`, `OverlayEngine`, `SceneEngine` trong trình duyệt và Preview UI.
   - Kiểm tra `ffprobe` trong integration test mới xác nhận stream video. Chưa xác nhận stream audio và phụ đề mềm trong MP4 đầu ra.
   - Test tính xác định mới phủ scene nhỏ ở preset `preview`. Chưa có ngưỡng coverage và chưa có benchmark hiệu năng cho 4 preset.
5. **Thư viện component** còn ít so với nhu cầu thực tế:
   - Chưa có component công khai cho section plane, arrow, motion trail, highlight outline, smoke, sky-dome, axis frame, dimension ruler, camera rig, lighting preset và gear có răng thật.
   - `GeometryEngine.createExtrudedRect` đã tồn tại nhưng chưa component nào sử dụng.
   - Material chưa hỗ trợ texture map và custom GLSL shader. Animation chưa hỗ trợ `fov` và `zoom`.
6. **Asset và tài liệu**:
   - Pipeline render chưa tự gọi `verifyAll()` trước khi render, chỉ dùng để kiểm tra trong test.
   - Chưa có font cục bộ cho overlay và caption. Caption burn-in dùng bộ lọc `subtitles` mặc định của FFmpeg.
   - Chưa có ảnh/GIF minh họa trong README.
7. **Phát hành**:
   - Chưa có Docker và chưa có quy trình tạo release artifact.
   - Linux mới được kiểm chứng qua CI trên Ubuntu, chưa có ma trận kiểm thử rộng hơn.

## 3. Đề xuất bổ sung

### Tính năng người dùng thấy ngay

- Preview UI: kéo thả hoặc mở file JSON, form tham số template, chọn preset 16:9/9:16, nút render MP4 từ UI, camera inspect và bố cục responsive.
- CLI: cờ `--overwrite`, `templates export --preset`, lệnh `init` để tạo scene nhanh, và báo cáo tổng hợp cho batch.
- Thêm ảnh thumbnail hoặc GIF minh họa vào README và mở rộng thư viện `examples/`.

### Năng lực engine

- Fragments resolver để dùng lại các khối scene như studio lighting, grid và HUD.
- Cài đặt DoF hoặc bỏ field khỏi schema, thêm vignette nếu cần.
- Bổ sung component: extrusion dùng `GeometryEngine.createExtrudedRect`, section plane, arrow, highlight outline, motion trail, sky-dome, axis frame, dimension ruler.
- MaterialEngine: texture maps (albedo/normal/roughness) và custom GLSL shader.
- Camera rig: orbit, dolly, tracking, spline path. Animation cho `fov` và `zoom`.
- Font cục bộ cho overlay và caption, kèm `fontsdir` cho bộ lọc `subtitles`.
- API gọi engine như thư viện ngoài CLI.

### Vận hành và tin cậy

- Resumable job (`job.json`, `--resume`), bỏ qua frame PNG hợp lệ đã render.
- Gọi `verifyAll()` ngay đầu pipeline render và dừng sớm khi asset lệch hash.
- Direct frame streaming tới FFmpeg (`image2pipe`) cho video dài, giữ nguyên đường PNG cho video ngắn.
- Báo cáo tổng hợp cho batch dạng một file JSON gồm trạng thái từng scene.

### Chất lượng mã và cộng đồng

- Test bổ sung cho animation, overlay, disposal trong browser và Preview UI.
- Test `ffprobe` cho audio stream và phụ đề mềm. Mở rộng test tính xác định sang preset `standard` và `high`.
- Coverage threshold tối thiểu cho `src/shared` và `src/templates`.
- Benchmark hiệu năng cho 4 preset trên GPU tham chiếu 4 GB VRAM.
- Docker image và quy trình release artifact khi đóng gói phiên bản.

## 4. Lộ trình theo giai đoạn

### Giai đoạn 0: Nền tảng (đã hoàn thành)

| Việc | Trạng thái |
| :--- | :---: |
| MIT `LICENSE`, `CONTRIBUTING.md`, `CHANGELOG.md`, `SECURITY.md`, `.editorconfig`, issue/PR templates | Đã xong |
| CI GitHub Actions (lint, format check, typecheck, build, unit test Ubuntu + Windows; integration Ubuntu) | Đã xong |
| Formatter/linter Biome với script `lint`, `format`, `format:check` | Đã xong |
| `examples/` + script `examples:export`; script `assets:generate` | Đã xong |
| Test `ResourceTracker`, schema mở rộng, guard cấm `Math.random()`, preset, CLI overrides, asset SHA-256 | Đã xong |
| Multi-segment scenes + fade transition + `resolutionScale` theo preset | Đã xong |
| CLI flags `--version`, `--caption-mode`, `--format`, overrides video/seed, progress ETA, `SIGINT`/`SIGTERM`, batch dùng chung Chromium | Đã xong |
| Preview UI validate Zod khi Apply JSON kèm rollback | Đã xong |
| `AssetManager.verifyAll()` kiểm tra SHA-256, có test đơn vị | Đã xong |
| Xác minh CI xanh trên GitHub cho lần chạy gần nhất | Việc vận hành, kiểm tra thủ công khi phát hành |

### Giai đoạn 1: Hoàn thiện lõi

| Việc | Ưu tiên | Tiêu chí hoàn thành |
| :--- | :---: | :--- |
| Fragments resolver, hoặc bỏ field khỏi schema kèm migration | P1 | Dùng lại fragment trong ít nhất 3 template, test xác định vẫn xanh |
| DoF, hoặc bỏ field khỏi schema kèm migration | P1 | Preset cho kết quả khác biệt rõ và có test, hoặc schema không còn hứa hiệu ứng chưa chạy |
| Preview UI: nạp JSON từ đĩa/URL, form tham số template, chọn preset tỉ lệ, camera inspect | P1 | Thao tác được không cần sửa code |
| CLI: `--overwrite`, `templates export --preset`, xử lý rõ ràng khi thư mục đầu ra của `--format sequence` đã tồn tại | P1 | Help đầy đủ từng lệnh, có test args |
| Font cục bộ + `fontsdir` cho caption | P1 | Render đúng trên máy thiếu font hệ thống |
| Pipeline tự gọi `verifyAll()` trước render | P1 | Hash sai thì dừng sớm kèm thông báo rõ, có test |

### Giai đoạn 2: Mở rộng thư viện và độ tin cậy

| Việc | Ưu tiên | Tiêu chí hoàn thành |
| :--- | :---: | :--- |
| Thêm 15-20 component (extrusion, section plane, arrow, highlight, axis, dimension, gear có răng...) | P1 | Có schema, được template sử dụng, có test |
| MaterialEngine: texture maps, GLSL shader, environment intensity | P1 | Có template demo shader/nước |
| Camera rig và animation `fov`/`zoom` | P2 | Template demo dolly và orbit bằng keyframe |
| Resumable job + `--resume` | P1 | Huỷ giữa chừng rồi resume đủ frame, MP4 hợp lệ, `skippedResumedFrames` lớn hơn 0 |
| Test ffprobe cho stream audio và phụ đề mềm | P1 | Integration test xác nhận bằng ffprobe |
| Benchmark và tối ưu draw call, instancing | P2 | Có số liệu 4 preset trên GPU 4 GB VRAM |

### Giai đoạn 3: Chuyên nghiệp hoá và mở rộng

| Việc | Ưu tiên | Tiêu chí hoàn thành |
| :--- | :---: | :--- |
| `docs/SCENE_FORMAT.md` sinh một phần từ Zod/JSON Schema, README có demo media | P2 | Tài liệu khớp schema và có minh họa chạy thật |
| Render MP4 từ Preview UI, so sánh preset, responsive | P2 | Kiểm thử thủ công đạt trên desktop và cửa sổ hẹp |
| Direct frame streaming tới FFmpeg | P2 | `--stream-pipe` hoạt động, benchmark I/O so với đường PNG |
| Docker image / release artifact, versioning và changelog tự động | P2 | Tag tạo release artifact tải được |
| Thêm template mới (giáo dục, chart line/pie, bản đồ 3D...) | P3 | Pass schema + smoke render |
| Extension AI tách biệt (`extensions/ai`): sinh scene JSON từ prompt, TTS | P3 | Không ảnh hưởng core offline |

## 5. Thứ tự ưu tiên ngắn hạn

1. Fragments resolver hoặc loại bỏ field, DoF hoặc loại bỏ field. Đây là hai hứa hẹn trong schema mà runtime chưa giữ lời.
2. Preview UI nhập JSON và form tham số template, font cục bộ, pipeline tự kiểm tra SHA-256.
3. Resumable job, `--overwrite`, test ffprobe cho audio/caption, mở rộng component và material.
4. Demo media, Docker/release, streaming FFmpeg, template và AI mở rộng.

## 6. Rủi ro cần theo dõi

- **Độ phức tạp tăng khi thêm nhiều component**: giữ mỗi component nhỏ, schema riêng, có template smoke test.
- **Tính xác định giữa GPU/backend**: chỉ cam kết trong cùng môi trường kiểm soát, tránh phụ thuộc thời gian thực.
- **Thời gian CI**: tách unit test nhanh khỏi integration test, dùng scene nhỏ cho smoke test.
- **License dependency**: GSAP Standard "No Charge" License cấm xây visual no-code editor cạnh tranh. Ghi rõ trong `LICENSE` và `docs/ARCHITECTURE.md`.
- **VRAM 4 GB**: benchmark trước khi bật DoF/AO full-res mặc định, giữ preset `preview` nhẹ.
