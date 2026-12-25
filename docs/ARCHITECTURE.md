# Kiến trúc ClipForge (YouTube Shorts 3D Engine)

Tài liệu mô tả kiến trúc ClipForge thế hệ Python (v0.1.0): hệ thống tạo video YouTube Shorts 3D (`1080x1920`) theo hướng **Agent-First**, tự sinh tài nguyên 3D bằng code trên **Blender 5.x**, tổng hợp giọng đọc tiếng Việt bằng **`vieneu` Python SDK** và ghép hậu kỳ bằng **Pillow + FFmpeg**.

## 1. Luồng hoạt động tổng thể

```text
Chủ đề video Shorts
   │
   ▼
[1] AI Agent (theo Skill clipforge-shorts)
   │  Nghiên cứu chuỗi nhân quả (Vấn đề -> Thử sai -> Giải pháp)
   │  Viết projects/<slug>/project.json + projects/<slug>/assets.py
   ▼
[2] Bộ tạo 3D Assets (Blender 5.3 headless)
   │  clipforge preview-assets -> sinh .glb + ảnh lưới 4 góc PNG
   │  Agent đọc ảnh PNG, tự chỉnh tỉ lệ/màu sắc nếu lệch
   ▼
[3] Giọng đọc & Timeline (vieneu Python SDK)
   │  Vieneu().infer() -> WAV 48kHz cho từng beat
   │  Đo thời lượng thật -> chốt start_frame/end_frame -> xuất phụ đề .ass (1-3 từ/nhịp)
   ▼
[4] Diễn hoạt & Render 3D (Blender 5.3 EEVEE / Cycles)
   │  clipforge preview-beats -> ảnh lưới storyboard kiểm tra bố cục vùng an toàn Shorts
   │  clipforge render -> chuỗi frame PNG 1080x1920 trên một bối cảnh xuyên suốt (world)
   ▼
[5] Hậu kỳ & Xuất bản (Pillow + FFmpeg)
      Vẽ thẻ UI 2D (tua thời gian, nhãn bước, dấu X, khung giải thích)
      Trộn giọng đọc + SFX sự kiện + nhạc nền tự hạ âm (ducking) -> output/<slug>.mp4
```

## 2. Cấu trúc thư mục mục tiêu

```text
clipforge/
├── cli.py                     # Lệnh: version, doctor, voices, init, validate, tts, preview-assets, preview-beats, render
├── config.py                  # Dò tìm Blender 5.x, FFmpeg, thư mục cache và output
├── schema.py                  # Pydantic v2 schema v3.0 (world, beats, actions, overlays, sfx)
├── pipeline.py                # Điều phối TTS -> timeline.json -> Blender -> Pillow -> FFmpeg
├── previews.py                # Điều phối chụp lưới 4 góc assets và bảng storyboard vùng an toàn Shorts
├── overlays.py                # Dùng Pillow vẽ thẻ UI Shorts và watermark ra PNG trong suốt
├── composer.py                # Dựng filter_complex FFmpeg: video + PNG cards + .ass + SFX + BGM ducking
├── tts/
│   ├── vieneu.py              # Tích hợp gói `vieneu` (from vieneu import Vieneu) có cache WAV + mock mode
│   └── captions.py            # Tách câu thành cụm 1-3 từ, xử lý tag màu từ khóa, xuất file .ass
└── blender/
    ├── runner.py              # Gọi Blender 5.x chạy nền cho build_assets, preview và render
    ├── build_scene.py         # Entrypoint trong Blender: dựng world, chạy beats, đặt camera/ánh sáng
    ├── preview_assets.py      # Chạy trong Blender: xuất .glb từ assets.py và chụp 4 góc từng đạo cụ
    ├── styles.py              # Shader Cozy Stylized PBR và Toon + Viền đen (Freestyle)
    ├── animator.py            # Nội suy keyframe: CONSTANT khi cắt cảnh, BACK/BEZIER cho pop-in & di chuyển
    └── generators/            # Thư viện tự sinh 3D assets bằng bpy / bmesh / Curves / Modifiers
        ├── registry.py        # Bảng đăng ký các PropKind dựng sẵn và bộ stage kit
        ├── materials.py       # Vật liệu procedural: gỗ, đất khô/ẩm, rơm, lá, nước, kim loại, bùn, tre, đá, kính
        ├── terrain.py         # Bồn đất, ruộng nước, địa tầng kèm hộp cắt lát Boolean Cutaway
        ├── flora.py           # Cây, lá, hoa, quả (xanh/chín/mốc), hệ rễ mọc dài, cỏ dại, cây nền
        ├── props.py           # Vòm lưới (Wireframe), ống tưới, cốc/bẫy, phên chắn, hàng rào, nhà nhỏ
        └── creatures_fx.py    # Cá, chim, sên/cua uốn theo đường dẫn; hạt mưa, giọt nước, bọt khí

.agents/skills/
└── clipforge-shorts/
    └── SKILL.md               # Quy trình để Agent tự viết kịch bản, tự tạo assets, tự xem ảnh nháp và dựng video

projects/<slug>/
├── project.json               # Kịch bản world + beats của video
├── assets.py                  # (Tùy chọn) Code bpy tạo đạo cụ đặc thù riêng cho chủ đề này
└── models/                    # File .glb được sinh tự động từ assets.py
```

## 3. Thiết kế chi tiết từng phân hệ

### 3.1. Schema kịch bản v3.0 (`clipforge/schema.py`)

Thay thế cấu trúc `shots` rời rạc của v2.0 bằng một bối cảnh giữ nguyên (`world`) và danh sách nhịp kể chuyện (`beats`):

- **`world`**:
  - `style`: `"cozy_stylized"` (bóng mềm, màu ấm) hoặc `"toon_outline"` (màu bậc thang + viền mực đen Freestyle).
  - `kit`: Mẫu bối cảnh gốc từ `generators/terrain.py` (`"garden_yard"`, `"rice_paddy"`, hoặc `"none"`).
  - `props`: Các vật thể tĩnh hoặc đạo cụ ban đầu tồn tại từ frame 1 (`PropSpec`).
  - `watermark`: Chữ ký góc khung hình (nếu có).
- **`beats`** (mỗi beat dài 2 đến 6 giây, bám sát 1 ý thoại):
  - `id`: Định danh duy nhất của nhịp.
  - `narration`: Văn bản tiếng Việt có đánh dấu màu từ khóa như `{yellow:lớp rơm khô}`, `{red:mốc xám}`, `{cyan:ống dẫn khí}` (hoặc `*từ khóa*`), kèm `voice`, `speed`, `pause_after`.
  - `environment`: `"day"`, `"sunset"`, `"night"`, hoặc `"rain"` (đổi hướng/màu đèn mặt trời, màu bầu trời và bật hạt mưa).
  - `camera`:
    - `preset`: `"isometric"`, `"wide"`, `"closeup"`, `"side_cutaway"`, `"top_down"`, `"low_angle"`, hoặc `"custom"` (tọa độ `location` + `target` tùy chỉnh).
    - `transition`: `"cut"` (dùng keyframe `CONSTANT` ở frame biên để không bị trượt máy giữa hai góc khác nhau) hoặc `"move"` (dolly/pan mượt trong nội bộ beat).
  - `actions`: Danh sách thay đổi trạng thái trên bối cảnh hiện hữu:
    - `spawn`: Đưa vật thể mới vào cảnh với hiệu ứng `"pop"` (phóng từ 0 lên 1 có độ nảy), `"drop"` (rơi từ trên xuống), `"grow"`, hoặc `"instant"`.
    - `move`: Di chuyển/xoay vật thể tới `to_location` hoặc dọc danh sách `waypoints`.
    - `morph`: Đổi màu vật liệu (`to_color`), kích thước (`to_scale`), tỉ lệ mọc rễ/thân (`grow_factor`), hoặc nâng/hạ `water_level`.
    - `cutaway`: Bật hoặc tắt hộp Boolean cắt mặt trước của đất/nước để lộ cấu trúc ngầm (`cutaway_enabled`).
    - `spin`: Xoay quanh trục Z với tốc độ `spin_speed`.
    - `hide`: Ẩn hoặc thu hồi vật thể khỏi cảnh.
  - `overlays`: Thẻ thông tin 2D hiển thị trong beat:
    - `time_skip`: Thẻ tua thời gian ở nửa trên màn hình (`>> Sáng hôm sau`, `>> 2 tuần sau`).
    - `step_badge`: Nhãn tổng kết giải pháp (`LỚP RƠM LÓT`, `BẪY SÊN`, `TƯỚI NHỎ GIỌT`).
    - `wrong_mark`: Dấu `X` đỏ lớn hoặc thẻ cảnh báo sai lầm (`X CỎ KHÔ`).
    - `callout`: Nhãn chữ nhỏ chỉ vào vật thể.
    - `inset_card`: Khung hình phụ giải thích cơ chế so sánh đặt ở nửa trên khung dọc.
  - `sfx`: Danh sách hiệu ứng âm thanh (`sound` là tên preset như `pop`, `whoosh`, `chime`, `impact`, `drop`, `buzz`, `water` hoặc đường dẫn WAV; `offset` tính bằng giây từ đầu beat).

### 3.2. Tích hợp `vieneu` Python SDK & Phụ đề `.ass` (`clipforge/tts/`)

- **Gói chính thức**: Sử dụng gói PyPI `vieneu` (`from vieneu import Vieneu`, mặc định model VieNeu-TTS v3 Turbo 48kHz).
- **Yêu cầu hệ thống**:
  - Cần cài `eSpeak NG` trên máy khi tổng hợp tiếng nói thật bằng `vieneu`. Lệnh `clipforge doctor` và `clipforge voices` đọc trực tiếp metadata `voices_v3_turbo.json` đi kèm gói `vieneu` mà không cần nạp nặng trọng số ONNX/PyTorch.
  - Trong `pyproject.toml` đã khai báo sẵn index CPU wheel cho `llama-cpp-python` để `uv sync` hoạt động gọn trên Windows/Linux CPU (hoặc chạy CUDA nếu có GPU NVIDIA).
- **Cơ chế tổng hợp và cache**:
  - Khởi tạo một instance `Vieneu(mode="v3turbo")` duy nhất trong suốt phiên chạy pipeline để không nạp lại model qua từng beat.
  - Trước khi đưa vào `engine.infer(text=clean_text, voice=voice_arg)`, bộ lọc tách bỏ cú pháp tô màu `{color:từ khóa}` và `*...*` để đọc văn bản sạch. Nếu `speed != 1.0`, âm thanh được co giãn bằng `librosa.effects.time_stretch` để giữ nguyên cao độ tự nhiên rồi lưu qua `engine.save(...)`.
  - Khóa cache SHA-256 tính theo `backend | sdk_mode | voice | speed | clean_text` lưu tại `.clipforge-cache/tts/`.
  - Hỗ trợ biến môi trường `CLIPFORGE_TTS_CMD` cho bộ đọc CLI ngoài và chế độ `mode="mock"` tạo sóng sin chuẩn cho chạy unit test / CI tự động không cần tải model.
- **Tách nhịp phụ đề 1-3 từ (`captions.py`)**:
  - Dựa trên độ dài âm thanh thực của từng beat và biên độ năng lượng / số âm tiết tiếng Việt, chia câu thoại thành các cụm ngắn **1 đến 3 từ**.
  - Xuất ra định dạng **SubStation Alpha (`.ass`)** ở độ phân giải `1080x1920`: đặt tại vùng an toàn giữa dưới (`MarginV` khoảng `380-440px` tính từ đáy để không bị giao diện tiêu đề YouTube Shorts che khuất), chữ to viền đen dày, tự đổi mã màu ASS cho các từ có thẻ `{color:...}` và thêm tag `\t` phóng nhẹ khi chuyển cụm.

### 3.3. Tự tạo 3D Assets & Vòng lặp tự kiểm tra hình ảnh (`clipforge/blender/`)

- **Không phụ thuộc kho model trả phí**: Mọi vật thể được sinh bằng mã Python của Blender 5.3:
  - Dùng `Curves` có `bevel_depth` và `taper_object` cho thân cây, cành, rễ ngầm, ống nước, gân lá, vòm uốn.
  - Dùng stack `Modifiers` (`Subdivision`, `SimpleDeform`, `Displace`, `Array`, `Wireframe`, `Boolean`) để tạo hình khối hữu cơ mềm mại, lưới chắn và mặt cắt địa chất sạch sẽ.
  - Dùng `Shader Node Tree` (`Noise`, `Voronoi`, `Wave`, `ColorRamp`, `Bump`, `ShaderToRGB`) để tạo chất liệu không cần file texture rời.
- **Mở rộng tự do cho mọi chủ đề**:
  - Ngoài bộ kit dựng sẵn trong `clipforge/blender/generators/`, mỗi dự án có thể đặt file `projects/<slug>/assets.py` định nghĩa hàm sinh đạo cụ mới và xuất ra `projects/<slug>/models/<id>.glb`.
- **Hai cổng kiểm tra thị giác cho Agent**:
  1. `clipforge preview-assets projects/<slug>`: Chạy Blender chụp 4 góc (trước, cạnh, 3/4, trên) của từng asset mới vào một ảnh lưới `asset_sheet.png`.
  2. `clipforge preview-beats projects/<slug>/project.json`: Render 1 frame giữa của mỗi beat ở `540x960` ghép thành bảng `storyboard_sheet.png` (có vẽ sẵn khung vùng an toàn UI Shorts và vị trí phụ đề).
  - Agent đọc trực tiếp 2 ảnh PNG này để phát hiện lỗi xuyên thấu, sai kích thước hoặc che khuất trước khi chạy lệnh `render` bản đầy đủ.

### 3.4. Ghép Thẻ UI 2D & Trộn âm thanh (`clipforge/overlays.py`, `clipforge/composer.py`)

- **Overlays 2D**: `Pillow` vẽ các thẻ bo góc, đổ bóng, icon mũi tên tua thời gian, dấu `X` đỏ và hộp sơ đồ giải thích ra các file PNG `1080x1920` nền trong suốt, bật tắt theo đúng khoảng thời gian `(start_sec, end_sec)` bằng filter `overlay=enable='between(t,...)'` trong FFmpeg.
- **Audio Mixer**:
  - Đặt từng file WAV giọng đọc và từng file SFX vào đúng mốc mili-giây bằng `adelay`.
  - Nhạc nền (`bgm_path`) lặp vô hạn kèm `sidechaincompress` (hoặc tự động hạ volume theo khoảng thoại) để giọng đọc luôn rõ nét.
  - Xuất MP4 chuẩn YouTube Shorts: `1080x1920`, `libx264`, `yuv420p`, `aac 192k`, `+faststart`.

## 4. Quy tắc ranh giới module

- `clipforge/blender/**` là nơi duy nhất import `bpy`, `bmesh`, `mathutils` và chỉ chạy bên trong tiến trình Python của Blender 5.3. Dữ liệu giao tiếp giữa host Python và Blender đi qua file `timeline.json` đã giải quyết xong toàn bộ đường dẫn và số frame.
- `clipforge/tts/**`, `clipforge/overlays.py`, `clipforge/composer.py` chạy trên Python 3.12 của dự án (`.venv`), không phụ thuộc môi trường Python nội bộ của Blender.
- Mọi thao tác sinh ngẫu nhiên (rải rơm, cỏ, hạt mưa, cây nền) bắt buộc nhận `seed` cố định từ `project.json` để render lại bất kỳ frame nào cũng cho kết quả giống hệt nhau.
