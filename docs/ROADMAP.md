# Lộ trình phát triển (Roadmap YouTube Shorts 3D)

Tài liệu theo dõi trạng thái thực tế của mã nguồn ClipForge Python và các cột mốc tiếp theo cho hệ thống sản xuất YouTube Shorts 3D tự động bởi Agent.

## 1. Đã hoàn thành trong v0.2.0 (2026-12-26)

Toàn bộ 4 giai đoạn cốt lõi để chuyển đổi từ bản mẫu TypeScript v0.1.0 sang engine Python + Blender 5.x + VieNeu-TTS cho YouTube Shorts đã hoàn tất:

### Giai đoạn 1: `vieneu` Python SDK, Phụ đề `.ass` 1-3 từ & Audio Mixer
- [x] Tích hợp gói `vieneu` v3 Turbo (`clipforge/tts/vieneu.py`) với 25 giọng đọc vùng miền, giữ singleton instance xuyên suốt các beat, cache WAV theo SHA-256, co giãn tốc độ bằng `librosa` và giữ chế độ `mock` cho CI/unit tests.
- [x] Lệnh `clipforge voices` và `clipforge doctor` kiểm tra trực tiếp môi trường Python, Blender, FFmpeg và danh sách giọng `vieneu`.
- [x] Bộ sinh phụ đề `clipforge/tts/captions.py`: hỗ trợ cú pháp `{yellow:...}`, `{red:...}`, `{cyan:...}`, `{green:...}`, `{orange:...}` và `*...*`, tự ngắt cụm 1-3 từ theo dấu câu và xuất `.ass` đúng vùng an toàn `1080x1920`.
- [x] Nâng cấp `clipforge/composer.py`: burn-in `.ass`, chèn nhiều track SFX theo mili-giây (`adelay`) và tự hạ âm lượng nhạc nền (`sidechaincompress`).

### Giai đoạn 2: Bối cảnh xuyên suốt (`world` + `beats`), Diễn hoạt Blender 5.x & Preview
- [x] Schema v3.0 (`clipforge/schema.py`) và bộ giải quyết khung hình `clipforge/pipeline.py` hỗ trợ `world`, `beats`, kiểm tra vòng đời đạo cụ xuyên suốt, preset camera + `cut`/`move`, môi trường `day`/`sunset`/`night`/`rain`, và các action `spawn`, `move`, `morph`, `cutaway`, `spin`, `hide`.
- [x] Hai phong cách render trong `clipforge/blender/styles.py`: `cozy_stylized` và `toon_outline` (cel-shading bậc thang + viền mực Freestyle).
- [x] Keyframe `CONSTANT` chống trượt máy khi cắt góc và easing `BACK`/`BEZIER` cho hoạt cảnh đạo cụ trong `clipforge/blender/animator.py`.
- [x] Lệnh `clipforge preview-beats` vẽ khung vùng an toàn UI YouTube Shorts lên bảng ảnh storyboard, cùng các cờ `--draft`, `--beat <id>`, `--blend-only` trên `clipforge render`.

### Giai đoạn 3: Thư viện tự sinh 3D Assets (`generators/`) & Mặt cắt Cutaway
- [x] Hệ vật liệu procedural có seed trong `clipforge/blender/generators/materials.py` (`wood`, `soil_dry`, `soil_wet`, `mud`, `straw`, `leaf`, `water`, `bamboo`, `metal`, `stone`, `glass`).
- [x] Bộ stage kit (`garden_yard`, `rice_paddy`, `none`) và hơn 20 generator dựng sẵn trong `terrain.py`, `flora.py`, `props.py`, `creatures_fx.py` kèm hộp Boolean cắt lát lòng đất/mặt nước (`cutaway_box`).
- [x] Cơ chế nạp `projects/<slug>/assets.py` tự xuất `.glb` và lệnh `clipforge preview-assets` chụp contact sheet 4 góc (`front`, `side`, `iso`, `top`).

### Giai đoạn 4: Thẻ UI 2D Shorts, Agent Skill, CI & Dự án mẫu
- [x] Bộ vẽ thẻ `Pillow` RGBA (`clipforge/overlays.py`) cho 5 loại thẻ giữ chân người xem (`time_skip`, `step_badge`, `wrong_mark`, `callout`, `inset_card`) và `watermark`.
- [x] Đóng gói Agent Skill tại `.agents/skills/clipforge-shorts/SKILL.md`.
- [x] Dựng hoàn chỉnh dự án mẫu 8 beat `projects/rice_fish_shorts/` (kèm custom builder `assets.py` -> `models/fish_bucket.glb`) và kịch bản nhanh 2 beat `projects/demo.json`.
- [x] Cập nhật GitHub Actions CI chạy `uv` + `ruff` + `pytest` + FFmpeg thực tế trên cả Ubuntu và Windows.

---

## 2. Định hướng tiếp theo (v0.3+)

- **Đồng bộ phụ đề mức từ chính xác hơn (Forced Alignment / VAD)**: Đo mốc thời gian từng từ trực tiếp từ biên độ sóng âm WAV của `vieneu` thay vì nội suy theo độ dài âm tiết.
- **Mở rộng kho Stage Kits & Generators**: Thêm các kit phổ biến cho Shorts giải thích khoa học/cơ khí/đời sống (mặt cắt nhà ở, đường ống đô thị, cơ thể/tế bào, xưởng cơ khí nhỏ).
- **Hiệu ứng chuyển động cho Thẻ 2D Overlays**: Hỗ trợ slide-in / pop-in nhẹ cho thẻ `step_badge` và `inset_card` kèm vẽ mũi tên chỉ dẫn tọa độ màn hình cho `callout`.
- **Batch & Render Cache**: Bỏ qua các frame không đổi hoặc chỉ render lại đúng các beat có thay đổi trong `timeline.json` để rút ngắn thời gian tinh chỉnh kịch bản dài.
