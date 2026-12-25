# Kiểm thử & Xác minh (Testing)

## 1. Công cụ kiểm thử & Chất lượng mã nguồn

ClipForge sử dụng `pytest` cho unit/FFmpeg integration tests và `ruff` cho kiểm tra lint + định dạng mã nguồn Python (cả cục bộ và trên GitHub Actions CI cho Ubuntu & Windows).

```powershell
# Đồng bộ môi trường kèm gói dev (pytest, ruff)
uv sync --extra dev

# Chạy toàn bộ test
uv run pytest -q

# Kiểm tra lint và định dạng
uv run ruff check .
uv run ruff format --check .

# Xác thực các kịch bản mẫu Schema v3.0
uv run clipforge validate projects/demo.json
uv run clipforge validate projects/rice_fish_shorts/project.json
```

## 2. Phạm vi các bài test tự động (`tests/`)

- `tests/test_core.py`: Kiểm tra khởi tạo schema, khám phá danh sách 25 giọng đọc của gói `vieneu`, chế độ TTS `mock` và chạy thật tiến trình **FFmpeg** để ghép chuỗi ảnh PNG + thẻ overlay PNG + phụ đề `.ass` + SFX + BGM ducking (`sidechaincompress`) ra file `.mp4`.
- `tests/test_captions.py`: Kiểm tra bộ lọc tag màu `{color:...}` / `*...*`, thuật toán ngắt cụm 1-3 từ theo dấu câu và xuất định dạng SubStation Alpha `.ass` đúng vùng an toàn `1080x1920`.
- `tests/test_schema_v3.py`: Kiểm tra ràng buộc sống còn của `world` + `beats` (cấm trùng `id`, cấm gọi `action` lên đạo cụ chưa `spawn`, kiểm tra tính liên tục không chồng lấp của `start_frame` / `end_frame`).
- `tests/test_overlays.py`: Kiểm tra bộ vẽ `Pillow` cho cả 5 loại thẻ UI Shorts (`time_skip`, `step_badge`, `wrong_mark`, `callout`, `inset_card`) và `watermark` trên nền RGBA trong suốt.

## 3. Kiểm tra trực quan trên Blender 5.x

Trước khi render video dài, chạy 2 cổng kiểm tra ảnh nháp (không chạy trên GitHub-hosted CI, dùng trực tiếp trên máy phát triển có cài Blender 5.x):

```powershell
uv run clipforge preview-assets projects/rice_fish_shorts --output output/rice_fish_assets.png
uv run clipforge preview-beats projects/rice_fish_shorts/project.json --output output/rice_fish_storyboard.png
```
