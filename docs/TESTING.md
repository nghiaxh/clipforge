# Kiểm thử (Testing)

Tài liệu mô tả chiến lược kiểm thử, các bộ test hiện có, cách chạy local và cách CI thực thi.

## 1. Công cụ

- **Vitest 5**: unit test và integration test.
- **Playwright + Chromium**: render frame thật trong trình duyệt headless cho integration test.
- **FFmpeg / ffprobe**: encode MP4 và kiểm tra stream đầu ra trong integration test.
- **Biome**: lint và kiểm tra định dạng trong CI.

Cấu hình test nằm ở `vitest.config.ts` (môi trường Node, timeout 60 giây, alias `@shared`, `@engine`, `@components`, `@templates`).

## 2. Cấu trúc test

```text
tests/
├── unit/
│   ├── schema.test.ts            # Zod schema, defaults, lỗi, format lỗi
│   ├── prng.test.ts              # PRNG có seed
│   ├── ffmpeg.test.ts            # FFmpeg args, audio mix, caption SRT
│   ├── templates.test.ts         # 8 template, presets, examples, asset manifest
│   ├── resource-tracker.test.ts  # Dispose geometry/material/texture
│   ├── determinism-guard.test.ts # Cấm Math.random() trong code xác định
│   ├── presets.test.ts           # Resolution scale và lựa chọn hiệu ứng theo quality
│   ├── cli.test.ts               # Ghi đè nháp render và cắt segment
│   └── assets.test.ts            # AssetManager.verifyAll(): thiếu file, lệch SHA-256
└── integration/
    ├── vertical-slice.test.ts    # Render JSON → MP4 + ffprobe + determinism
    └── templates-smoke.test.ts   # Render thử mọi template, không lỗi browser
```

## 3. Test matrix

| File | Loại | Yêu cầu môi trường | Nội dung kiểm tra |
| :--- | :--- | :--- | :--- |
| `tests/unit/schema.test.ts` | Unit | Không | Validate `scenes/hello-cube.json`; defaults cho field tùy chọn; scene có overlay/audio/captions/nhiều segment; từ chối `schemaVersion` sai, `fps <= 0`, `durationSeconds <= 0`, `scenes` rỗng; format lỗi theo field path |
| `tests/unit/prng.test.ts` | Unit | Không | Cùng seed/salt sinh cùng chuỗi; khác seed/salt sinh khác; map giá trị vào range; hash ổn định |
| `tests/unit/ffmpeg.test.ts` | Unit | Không | Args H.264/yuv420p ổn định; multi-track audio với `adelay`/`volume`/`afade`/`amix`; burn-in caption; format timestamp SRT |
| `tests/unit/templates.test.ts` | Unit | Không | Đủ 8 template; mọi template + presets sinh scene hợp lệ; `examples/*.json` khớp output mặc định của template; `verifyAll()` trên manifest thật báo ok, không thiếu file, không lệch SHA-256 |
| `tests/unit/resource-tracker.test.ts` | Unit | Không | Dispose đúng một lần; dọn geometry/material/texture của object lồng nhau; không double-dispose resource dùng chung |
| `tests/unit/determinism-guard.test.ts` | Unit | Không | Quét `src/engine`, `src/components`, `src/templates`, fail nếu có `Math.random(` |
| `tests/unit/presets.test.ts` | Unit | Không | `renderSize()` theo `resolutionScale` của từng preset; hằng số antialiasing và AO đúng với cấu hình |
| `tests/unit/cli.test.ts` | Unit | Không | `applyOverrides()` áp `--width/--height/--fps/--duration/--seed`, cắt segment theo thời lượng mới, giữ nguyên scene gốc, từ chối giá trị không hợp lệ |
| `tests/unit/assets.test.ts` | Unit | Không | `verifyAll()` báo ok khi hash khớp, phân biệt file bị sửa (`mismatches`) với file thiếu (`missing`) |
| `tests/integration/vertical-slice.test.ts` | Integration | `dist/web`, Playwright Chromium, FFmpeg + ffprobe | Ba test: render CLI dạng `--format sequence` với ghi đè nháp ra 2 PNG `320x180` và log có ETA; render `hello-cube` 5 frame ra MP4, ffprobe xác nhận `h264`, `320x180`, `yuv420p`, cảnh báo HDRI thiếu được ghi vào báo cáo; render 2 lần scene hai segment có fade-in ra PNG hash giống hệt ở cả 5 frame |
| `tests/integration/templates-smoke.test.ts` | Integration | `dist/web`, Playwright Chromium | Render 2 frame cho cả 8 template ở 320×180 chất lượng `preview`; không lỗi browser; PNG hợp lệ (> 500 bytes) |

## 4. Chạy local

### Chuẩn bị

```bash
npm install
npx playwright install chromium
```

- Cài FFmpeg có `libx264` và `aac` (hoặc đặt biến môi trường `CLIPFORGE_FFMPEG_PATH`).
- `ffprobe` cần có trong `PATH` cho test vertical slice.
- Build browser bundle trước khi chạy integration test:

```bash
npm run build
```

### Lệnh

```bash
npm run lint              # Biome lint (cũng là cổng CI)
npm run format:check      # Biome format check (cũng là cổng CI)
npm run typecheck         # TypeScript strict, không emit
npm run build             # vite build (dist/web) + tsc (dist/node)
npm run test:unit         # chỉ tests/unit
npm run test:integration  # chỉ tests/integration (cần build + Chromium + FFmpeg)
npm test                  # toàn bộ test
npm run test:watch        # watch mode cho dev
```

Ghi chú:

- Unit test rất nhanh, không cần GPU hay browser; phù hợp chạy thường xuyên khi phát triển.
- Integration test dùng Chromium headless qua Playwright; môi trường không có GPU sẽ fallback SwiftShader (vẫn chạy nhưng chậm hơn, và pipeline ghi cảnh báo).
- Unit test cần `assets/` trên đĩa để kiểm tra manifest thật bằng `verifyAll()`. Chạy test từ thư mục gốc của repo, vì `AssetManager` mặc định đọc `assets/manifest.json` theo thư mục hiện tại.

## 5. Determinism test

Cách kiểm tra:

- Render cùng một scene 2 lần trong cùng môi trường (cùng OS, GPU, driver, Chromium) và so sánh SHA-256 của từng PNG.
- Test hiện có dùng scene `hello-cube` nhỏ, 5 frame, quality `preview`, gồm cả scene hai segment với fade-in ở đoạn thứ hai. Test cũng khẳng định 4 frame sau frame đầu tiên có hash khác nhau, nên việc khớp hash không đến từ ảnh tĩnh trùng lặp.
- Nguyên tắc để giữ deterministic:
  - Không dùng `Math.random()` (có guard test).
  - Không dùng thời gian thực cho animation; chỉ dùng `frame.timeSeconds` / `frame.progress`.
  - Effect procedural tính trạng thái theo hàm đóng của thời gian.
  - Chỉ so sánh trong cùng môi trường kiểm soát; khác GPU/backend có thể lệch vài bit màu.

## 6. Thêm test mới

- Logic thuần (schema, PRNG, builder, template, ffmpeg args): thêm vào `tests/unit/`.
- Render pipeline, browser API, GPU, FFmpeg thật: thêm vào `tests/integration/`.
- Khi thêm/sửa template: chạy `npm run examples:export` để cập nhật `examples/`, sau đó `npm run test:unit` kiểm tra đồng bộ.
- Integration test nên dùng scene nhỏ (320x180, 2-5 frame, quality `preview`) để giữ thời gian CI thấp.
- Dọn thư mục tạm trong `finally` để tránh rác.

## 7. CI

GitHub Actions tại `.github/workflows/ci.yml` gồm hai job:

| Job | Runner | Các bước |
| :--- | :--- | :--- |
| `quality` | `ubuntu-latest`, `windows-latest` (Node 22) | `npm ci` → `npm run lint` → `npm run format:check` → `npm run typecheck` → `npm run build` → `npm run test:unit` |
| `integration` | `ubuntu-latest` (Node 22) | cài `ffmpeg` → `npm ci` → `npx playwright install --with-deps chromium` → `npm run build` → `npm run test:integration` |

CI chạy khi push lên `main` và mọi pull request; push mới trên cùng ref sẽ huỷ run cũ.

## 8. Chẩn đoán lỗi thường gặp

| Lỗi | Nguyên nhân thường gặp | Cách xử lý |
| :--- | :--- | :--- |
| `Browser runtime bundle not found at .../dist/web` | Chưa build web trước khi render/integration test | Chạy `npm run build` |
| `ClipForge runtime failed to initialize` / thiếu `window.__CLIPFORGE__` | Sai URL hoặc bundle lỗi | Kiểm tra `dist/web/index.html`, chạy lại build |
| `FFmpeg: MISSING` hoặc thiếu `libx264` / `aac` | FFmpeg không có trong `PATH` | Cài FFmpeg hoặc đặt `CLIPFORGE_FFMPEG_PATH` |
| Render chậm bất thường | Chromium dùng SwiftShader hoặc iGPU | Chạy `node dist/node/cli.js doctor`, chọn GPU rời hoặc backend phù hợp |
| `ffprobe` ENOENT trong integration test | Chưa cài FFmpeg/ffprobe | Cài FFmpeg và đảm bảo `ffprobe` trong `PATH` |
| Test examples thất bại sau khi sửa template | `examples/*.json` chưa cập nhật | Chạy `npm run examples:export` |
