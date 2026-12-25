# Định dạng kịch bản Schema v3.0 (`project.json`)

Mỗi dự án ClipForge v3.0 mô tả một bối cảnh 3D xuyên suốt (`world`) và chuỗi các nhịp kể chuyện (`beats`). Toàn bộ định nghĩa và kiểm tra chéo nằm tại `clipforge/schema.py`.

## 1. Cấu trúc tổng quát

```json
{
  "schema_version": "3.0",
  "title": "Tên video Shorts",
  "video": {
    "width": 1080,
    "height": 1920,
    "fps": 30,
    "quality": "standard",
    "background": "#87ceeb",
    "seed": 42
  },
  "audio": {
    "bgm_path": "assets/audio/ambient-warm.wav",
    "bgm_volume": 0.16,
    "caption_mode": "burn-in"
  },
  "world": {
    "style": "toon_outline",
    "kit": "rice_paddy",
    "watermark": "@ClipForge3D",
    "props": []
  },
  "beats": []
}
```

## 2. Thế giới 3D gốc (`world`)

- `style`: `"cozy_stylized"` hoặc `"toon_outline"` (bật shader bậc thang + viền mực đen Freestyle).
- `kit`:
  - `"garden_yard"`: Sinh tự động mặt cỏ, hàng rào gỗ, nhà kho, cây nền, `stage_bed` (bồn đất 2 tầng) và `cutaway_box`.
  - `"rice_paddy"`: Sinh tự động đồng cỏ, suối nước, nhà sàn mái lá, cây nền, `stage_paddy`, `stage_water` và `cutaway_box`.
  - `"none"`: Sân khấu trống (chỉ có `cutaway_box`).
- `props`: Danh sách đạo cụ (`PropSpec`) xuất hiện ngay từ frame 1:
  - `kind`: `raised_bed`, `paddy_field`, `soil_cutaway`, `water_body`, `plant_row`, `strawberry_plant`, `rice_cluster`, `weed_patch`, `straw_mulch`, `hoop_net`, `drip_pipe`, `cup_trap`, `bamboo_gate`, `watering_can`, `farm_hut`, `fence`, `tree_backdrop`, `bird`, `fish`, `slug`, `crab`, các hình khối cơ bản (`cube`, `sphere`, `cylinder`, `cone`, `torus`, `plane`) hoặc `glb` (kèm `model_path`).
  - `material`: `"auto"`, `"wood"`, `"soil_dry"`, `"soil_wet"`, `"mud"`, `"straw"`, `"leaf"`, `"water"`, `"bamboo"`, `"metal"`, `"stone"`, `"glass"`.

## 3. Nhịp kể chuyện (`beats[]`)

Mỗi phần tử trong `beats` gồm:
- `id`: Chuỗi định danh duy nhất.
- `narration`:
  - `text`: Câu thoại tiếng Việt. Hỗ trợ tô màu từ khóa trong phụ đề `.ass` bằng `{yellow:...}`, `{red:...}`, `{cyan:...}`, `{green:...}`, `{orange:...}` hoặc `*từ khóa*`.
  - `voice`: Tên giọng trong `vieneu` (ví dụ `"default"`, `"Hải Đăng"`, `"Mai Anh"`, `"Trúc Ly"`).
  - `speed`: `0.5` đến `2.0` (mặc định `1.0`).
  - `pause_after`: Khoảng nghỉ cuối câu (mặc định `0.25` giây).
- `environment`: `"day"`, `"sunset"`, `"night"`, hoặc `"rain"`.
- `camera`:
  - `preset`: `"isometric"`, `"wide"`, `"closeup"`, `"side_cutaway"`, `"top_down"`, `"low_angle"`, `"custom"`.
  - `transition`: `"cut"` (chuyển góc tức thời không trôi máy) hoặc `"move"` (trượt mượt tới `end_location`).
  - `ortho`: Bật camera trực giao (`true`/`false`), hữu ích cho góc cắt lát ngang.
- `actions`:
  - `spawn`: Đưa đạo cụ mới vào cảnh (`prop` bắt buộc có `id == target_id`, `entrance`: `"pop"` | `"drop"` | `"grow"` | `"instant"`).
  - `move`: Di chuyển theo `waypoints` hoặc `to_location`, xoay tới `to_rotation`.
  - `morph`: Biến đổi `to_color`, `to_scale`, `grow_factor` (mọc rễ), hoặc `water_level` (dâng/rút nước).
  - `cutaway`: Bật/tắt mặt cắt lòng đất (`cutaway_enabled: true | false`).
  - `spin`: Xoay quanh trục Z với `spin_speed`.
  - `hide`: Ẩn đạo cụ khỏi cảnh.
- `overlays`: Danh sách thẻ UI 2D (`time_skip`, `step_badge`, `wrong_mark`, `callout`, `inset_card`).
- `sfx`: Danh sách âm thanh sự kiện (`whoosh`, `chime`, `impact`, `pop`, `drop`, `buzz`, `water` hoặc đường dẫn WAV).
