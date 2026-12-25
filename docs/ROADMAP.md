# Lộ trình phát triển (Roadmap YouTube Shorts 3D)

Tài liệu theo dõi trạng thái thực tế của mã nguồn ClipForge Python và kế hoạch 4 giai đoạn để hoàn thiện hệ thống sản xuất YouTube Shorts 3D tự động bởi Agent.

## 1. Trạng thái hiện tại (v0.2.0)

Đã có trong repo:
- Khung dự án Python 3.12 quản lý bằng `uv` (`pyproject.toml`), kiểm thử bằng `pytest` và kiểm tra mã bằng `ruff`.
- Máy phát triển đã sẵn sàng **Blender 5.3**, **FFmpeg**, và GPU **NVIDIA GeForce GTX 1650**.
- CLI cơ bản (`clipforge/cli.py`): `version`, `doctor`, `validate`, `init`, `tts`, `render`.
- Schema v2.0 (`clipforge/schema.py`), bộ tính timeline (`clipforge/pipeline.py`), bộ chạy Blender nền (`clipforge/blender/runner.py`, `build_scene.py`) và bộ ghép FFmpeg (`clipforge/composer.py`).
- Kho âm thanh cơ bản trong `assets/audio/` (`whoosh-transition.wav`, `chime-notify.wav`, `impact-cinematic.wav`, các bản nhạc nền `ambient-*.wav`).

Các điểm cần nâng cấp để đạt chất lượng YouTube Shorts như mẫu `@Sil3D`:
1. `clipforge/tts/vieneu.py` đang gọi tên module cũ (`vieneu_tts`) thay vì gói PyPI chính thức `vieneu` (`from vieneu import Vieneu`), chưa kiểm tra `eSpeak NG` trên Windows, và mới chỉ xuất phụ đề `.srt` nguyên câu dài.
2. `clipforge/schema.py` và `clipforge/blender/build_scene.py` đang xóa/ẩn vật thể sau mỗi shot, bị trượt camera giữa hai góc máy, chưa có bối cảnh xuyên suốt (`world` + `beats`), chưa có mặt cắt lòng đất/mặt nước (`cutaway`) và chưa có phong cách Toon + viền đen.
3. Chưa có thư viện tự tạo đạo cụ 3D bằng code (`generators/`) và chưa có lệnh chụp ảnh nháp (`preview-assets`, `preview-beats`) cho Agent tự kiểm tra hình ảnh.
4. Chưa có bộ vẽ thẻ UI Shorts 2D (tua thời gian, nhãn bước, dấu `X`, hộp giải thích) và chưa trộn SFX sự kiện + nhạc nền tự hạ âm.
5. `README.md`, `docs/SCENE_FORMAT.md`, `docs/TESTING.md` vẫn còn nội dung bản TypeScript v0.1.0 cũ.

---

## 2. Kế hoạch triển khai 4 giai đoạn

### Giai đoạn 1: Tích hợp `vieneu` Python SDK, Phụ đề `.ass` 1-3 từ & Audio Mixer

**Mục tiêu**: Giọng đọc tiếng Việt thật từ `vieneu` SDK, phụ đề nhảy nhanh chuẩn Shorts có tô màu từ khóa, trộn SFX và nhạc nền rõ lời.

- [ ] Cài đặt gói `vieneu` vào môi trường dự án; cập nhật `clipforge/config.py` và `clipforge doctor` để kiểm tra `vieneu`, danh sách giọng đọc preset và thư viện hệ thống `eSpeak NG`.
- [ ] Cập nhật `clipforge/tts/vieneu.py` dùng `from vieneu import Vieneu`, giữ singleton instance khi chạy nhiều beat, hỗ trợ chọn giọng qua `list_preset_voices()` / `get_preset_voice()`, xử lý tốc độ đọc và giữ chế độ `mock` cho unit test.
- [ ] Xây dựng `clipforge/tts/captions.py`: phân tích cú pháp tô màu `{color:từ khóa}`, chia câu thoại thành cụm 1-3 từ khớp thời lượng WAV và xuất file `.ass` đặt đúng vùng an toàn `1080x1920`.
- [ ] Nâng cấp `clipforge/composer.py`: burn-in file `.ass`, ghép nhiều track SFX theo mốc mili-giây và tự động hạ âm lượng nhạc nền (ducking) khi có tiếng đọc.
- **Kiểm chứng**: `pytest` xanh; lệnh `clipforge doctor` và `clipforge tts` sinh được WAV 48kHz + file `.ass` chuẩn định dạng.

### Giai đoạn 2: Bối cảnh xuyên suốt (`world` + `beats`), Diễn hoạt Blender 5.3 & Lệnh Preview

**Mục tiêu**: Giữ nguyên bối cảnh 3D qua toàn bộ video, diễn hoạt vật thể mượt, cắt góc máy chuẩn và cho phép Agent xem ảnh nháp nhanh.

- [ ] Nâng cấp `clipforge/schema.py` và `clipforge/pipeline.py` lên schema v3.0 (`world`, `beats`, `camera` presets + `cut`/`move`, `environment` ngày/đêm/mưa, `actions`: `spawn`, `move`, `morph`, `cutaway`, `hide`).
- [ ] Tách module Blender:
  - `clipforge/blender/styles.py`: Chế độ `cozy_stylized` và `toon_outline` (ShaderToRGB + LineArt/Freestyle trên Blender 5.3).
  - `clipforge/blender/animator.py`: Keyframe `CONSTANT` khi `cut` camera, easing `BACK`/`BEZIER` cho `spawn` pop-in và chuyển động đạo cụ, đổi ánh sáng ngày/đêm.
- [ ] Thêm lệnh `clipforge preview-beats` và cờ `--draft` / `--beat <id>` để xuất nhanh bảng ảnh storyboard PNG (có khung vùng an toàn UI Shorts).
- **Kiểm chứng**: Render thử kịch bản nhiều beat trên Blender 5.3 không bị trôi camera khi cắt cảnh, các vật thể xuất hiện ở beat trước vẫn giữ đúng trạng thái ở các beat sau.

### Giai đoạn 3: Thư viện tự sinh 3D Assets (`generators/`) & Mặt cắt Cutaway

**Mục tiêu**: Agent tự tạo được bối cảnh thiên nhiên, nông trại, mặt cắt lòng đất/dưới nước và đạo cụ sinh động bằng code Python trên Blender 5.3.

- [ ] Xây dựng `clipforge/blender/generators/materials.py`: Vật liệu procedural có seed (gỗ, đất khô/ướt, rơm, lá cây, nước trong, đá, kim loại).
- [ ] Xây dựng bộ generator cốt lõi:
  - `terrain.py`: Bồn gỗ, bờ ruộng, lòng đất nhiều lớp kèm hộp Boolean cắt lát (`cutaway`) và mực nước động.
  - `flora.py`: Cây lá, hoa, quả đổi trạng thái (xanh/chín/mốc), bộ rễ mọc dài theo tham số, mảng cỏ/lúa rải theo hàng.
  - `props.py` & `creatures_fx.py`: Vòm lưới (`Wireframe`), ống tưới nhỏ giọt, bẫy cốc, phên chắn, nhà nền; chim, cá, sên/cua di chuyển theo đường cong; hạt mưa, giọt nước, bọt khí.
- [ ] Hỗ trợ nạp `projects/<slug>/assets.py` để Agent tự viết thêm đạo cụ mới ra `.glb` và thêm lệnh `clipforge preview-assets` xuất ảnh chụp 4 góc PNG.
- **Kiểm chứng**: Chạy `clipforge preview-assets` sinh ra ảnh 4 góc rõ nét cho từng bộ generator và model `.glb` tùy chỉnh.

### Giai đoạn 4: Thẻ UI 2D Shorts, Agent Skill & Video mẫu hoàn chỉnh

**Mục tiêu**: Đóng gói quy trình khép kín để Agent tự nhận chủ đề, viết kịch bản, tự tạo assets, tự kiểm tra ảnh nháp và xuất video Shorts hoàn chỉnh.

- [ ] Viết `clipforge/overlays.py` bằng `Pillow` để vẽ thẻ `time_skip` (`>> 2 tuần sau`), `step_badge` (`BẪY SÊN`), `wrong_mark` (`X CỎ KHÔ`), `callout` và `inset_card`, tích hợp vào `composer.py`.
- [ ] Tạo Skill `.agents/skills/clipforge-shorts/SKILL.md` hướng dẫn đầy đủ cấu trúc kịch bản giữ chân người xem, quy ước tạo asset `bpy`, vùng an toàn Shorts và vòng lặp kiểm tra `preview-assets` -> `preview-beats` -> `render`.
- [ ] Cập nhật `README.md`, `docs/SCENE_FORMAT.md`, `docs/TESTING.md` khớp hoàn toàn với phiên bản Python v0.3.
- [ ] Nghiên cứu và tự dựng hoàn chỉnh 1 video YouTube Shorts mẫu dài ~60 giây trong `projects/` để nghiệm thu toàn bộ pipeline.
