# Kiểm thử & Xác minh (Testing)

## 1. Công cụ kiểm thử

ClipForge sử dụng `pytest` cho unit/integration tests và `ruff` cho kiểm tra mã nguồn Python 3.12.

```powershell
# Chạy toàn bộ test
.venv\Scripts\pytest.exe -q

# Kiểm tra lint và định dạng
.venv\Scripts\ruff.exe check .
.venv\Scripts\ruff.exe format --check clipforge tests
```

## 2. Phạm vi các bài test tự động (`tests/`)

- `tests/test_core.py`: Kiểm tra khởi tạo schema, khám phá danh sách 25 giọng đọc của gói `vieneu`, chế độ TTS `mock` và chạy thật tiến trình **FFmpeg** để ghép chuỗi ảnh PNG + thẻ overlay PNG + phụ đề `.ass` + SFX + BGM ducking (`sidechaincompress`) ra file `.mp4`.
- `tests/test_captions.py`: Kiểm tra bộ lọc tag màu `{color:...}` / `*...*`, thuật toán ngắt cụm 1-3 từ theo dấu câu và xuất định dạng SubStation Alpha `.ass` đúng vùng an toàn `1080x1920`.
- `tests/test_schema_v3.py`: Kiểm tra ràng buộc sống còn của `world` + `beats` (cấm trùng `id`, cấm gọi `action` lên đạo cụ chưa `spawn`, kiểm tra tính liên tục không chồng lấp của `start_frame` / `end_frame`).
- `tests/test_overlays.py`: Kiểm tra bộ vẽ `Pillow` cho cả 5 loại thẻ UI Shorts (`time_skip`, `step_badge`, `wrong_mark`, `callout`, `inset_card`) và `watermark` trên nền RGBA trong suốt.

## 3. Kiểm tra trực quan trên Blender 5.3

Trước khi render video dài, chạy 2 cổng kiểm tra ảnh nháp:

```powershell
.venv\Scripts\clipforge.exe preview-assets projects/demo.json --output output/demo_assets.png
.venv\Scripts\clipforge.exe preview-beats projects/demo.json --output output/demo_storyboard.png
```
