# Định dạng Scene JSON (Scene Format v1.0)

Tài liệu tham chiếu cho `scene.json` schemaVersion `1.0`, đối chiếu với `src/shared/schema/scene.schema.ts`. Mọi scene phải validate qua Zod trước khi preview hoặc render. Schema chỉ chứa dữ liệu JSON, không chứa biểu thức JS hay code thực thi.

## 1. Cấu trúc gốc

```json
{
  "schemaVersion": "1.0",
  "metadata": { "title": "Tên scene" },
  "video": { "width": 1920, "height": 1080, "fps": 30, "durationSeconds": 6 },
  "seed": 42,
  "render": { "quality": "standard" },
  "assets": [],
  "materials": [],
  "fragments": [],
  "scenes": [],
  "audio": { "tracks": [] },
  "captions": []
}
```

| Trường | Bắt buộc | Mặc định | Mô tả |
| :--- | :---: | :--- | :--- |
| `schemaVersion` | Có | Không có | Phải là `"1.0"` |
| `metadata.title` | Có | Không có | Tên scene (không rỗng) |
| `metadata.description` | Không | Không có | Mô tả |
| `metadata.category` | Không | Không có | Nhóm nội dung |
| `video.width` | Không | `1920` | Số nguyên 64-7680 |
| `video.height` | Không | `1080` | Số nguyên 64-4320 |
| `video.fps` | Không | `30` | Số nguyên 1-120 |
| `video.durationSeconds` | Có | Không có | Thời lượng > 0, tối đa 3600 |
| `seed` | Không | `42` | Seed cho PRNG và hiệu ứng procedural |
| `render` | Không | xem mục 2 | Cấu hình render |
| `assets` | Không | `[]` | Danh sách tham chiếu asset |
| `materials` | Không | `[]` | Material dùng chung |
| `fragments` | Không | `[]` | **Dự phòng**: mới được parse, chưa resolve trong v0.1 |
| `scenes` | Có | Không có | Mảng segment, ít nhất 1 phần tử |
| `audio` | Không | Không có | Audio tracks |
| `captions` | Không | `[]` | Phụ đề |

## 2. `render`

| Trường | Mặc định | Giá trị / ghi chú |
| :--- | :--- | :--- |
| `quality` | `"standard"` | `preview` \| `standard` \| `high` \| `cinematic` |
| `background` | `"#0f172a"` | Màu nền |
| `hdriAssetId` | Không có | ID asset HDRI (hoặc ref trực tiếp) |
| `toneMapping` | `"aces"` | `aces` \| `agx` \| `neutral` \| `linear` |
| `exposure` | `1.0` | 0.1-5 |
| `shadows` | `true` | Bật/tắt shadow map |
| `postprocessing.ao` | Không có | boolean (kết hợp preset) |
| `postprocessing.bloom` | tắt | `enabled` (false), `intensity` 0-5 (0.4), `threshold` 0-5 (0.9) |
| `postprocessing.dof` | tắt | Dự phòng: schema parse giá trị này nhưng renderer chưa áp dụng trong v0.1 |
| `postprocessing.colorGrading` | Không có | `contrast` -1..1 (0), `saturation` -1..1 (0) |

CLI `--quality` ghi đè `render.quality`.

## 3. `assets` và `materials`

### Asset reference

```json
{ "id": "hdri.studio", "type": "hdri", "ref": "hdri/studio-soft.hdr" }
```

`type`: `glb` | `texture` | `hdri` | `font` | `image` | `audio`. `ref` là đường dẫn tương đối trong `assets/` (hoặc đường dẫn trực tiếp được phép).

### Material

```json
{
  "id": "mat.accent",
  "preset": "metal",
  "color": "#38bdf8",
  "roughness": 0.25,
  "metalness": 0.75
}
```

| Trường | Mặc định | Ghi chú |
| :--- | :--- | :--- |
| `id` | Không có | Bắt buộc, dùng cho `entity.materialId` |
| `preset` | `"standard"` | `standard` \| `matte` \| `metal` \| `glass` \| `concrete` \| `water` \| `emissive` |
| `color` | `"#cbd5e1"` | Màu hex |
| `roughness`, `metalness` | theo preset | 0-1 |
| `opacity` | theo preset | 0-1 |
| `transparent` | theo preset | boolean |
| `emissive`, `emissiveIntensity` | Không có | Màu phát sáng và cường độ |
| `wireframe` | `false` | boolean |

Canvas WebGL và composer dùng hệ số theo chiều rộng và chiều cao. Preview dùng 0.5, standard và high dùng 1, cinematic dùng 1.25. High dùng SMAA cao hơn standard và có AO nửa độ phân giải. Trình duyệt co giãn canvas về kích thước video trước khi chụp PNG. Overlay giữ nguyên độ phân giải đầu ra.

## 4. `scenes[]` (scene segment)

Mỗi segment gồm:

| Trường | Mặc định | Ghi chú |
| :--- | :--- | :--- |
| `id` | Không có | Bắt buộc |
| `startTime` | `0` | Thời điểm bắt đầu (giây) |
| `duration` | Không có | Số giây, lớn hơn 0 |
| `transitionIn` | Không có | `type`: `none` \| `fade`, `duration` (0.5) |
| `camera` | perspective mặc định | Xem bên dưới |
| `lights` | `[]` | Nếu rỗng, engine tự thêm hemisphere + directional mặc định |
| `entities` | `[]` | Danh sách đối tượng |
| `effects` | `[]` | Danh sách effect component |
| `animations` | `[]` | Keyframe tracks |
| `overlays` | `[]` | Overlay 2D/3D |

Segment chạy từ startTime đến trước startTime + duration, không được chồng lấn hoặc vượt quá video. Khoảng trống hiển thị màu nền. Animation và overlay tính từ đầu từng đoạn. Fade làm hình và overlay hiện dần từ màu đen trong số giây khai báo ở đầu đoạn mới.

### Camera

| Trường | Mặc định | Giá trị |
| :--- | :--- | :--- |
| `type` | `"perspective"` | `perspective` \| `orthographic` \| `isometric` |
| `fov` | `45` | 10-120 (perspective) |
| `near`, `far` | `0.1`, `1000` | > 0 |
| `zoom` | `1` | > 0 |
| `position` | `[6, 5, 8]` | `[x, y, z]` |
| `target` | `[0, 0, 0]` | `[x, y, z]` |

### Lights (discriminated union theo `type`)

| Type | Trường chính | Mặc định |
| :--- | :--- | :--- |
| `ambient` | `color`, `intensity` | `#ffffff`, `0.5` |
| `hemisphere` | `skyColor`, `groundColor`, `intensity` | `#dbeafe`, `#334155`, `0.8` |
| `directional` | `color`, `intensity`, `position`, `castShadow` | `#ffffff`, `2.0`, `[8,12,8]`, `true` |
| `point` | `color`, `intensity`, `distance`, `position`, `castShadow` | `#ffffff`, `10`, `0`, `[0,4,0]`, `false` |

Mọi light đều có `id`.

### Entities

Entity có thể dùng geometry primitive hoặc trỏ tới component:

```json
{
  "id": "cube",
  "geometry": { "type": "box", "width": 1.5, "height": 1.5, "depth": 1.5 },
  "materialId": "mat.accent",
  "color": "#38bdf8",
  "transform": { "position": [0, 1, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1] },
  "castShadow": true,
  "receiveShadow": true,
  "visible": true
}
```

Hoặc dùng component:

```json
{
  "id": "rain",
  "component": "effects.rain-field",
  "props": { "count": 450, "areaWidth": 10, "areaDepth": 8 }
}
```

`transform` mặc định `position [0,0,0]`, `rotation [0,0,0]`, `scale [1,1,1]`. `props` được validate bằng Zod schema của component.

### Geometry primitive

| Type | Trường (mặc định) |
| :--- | :--- |
| `box` | `width`, `height`, `depth` (1, 1, 1) |
| `sphere` | `radius` 0.5, `widthSegments` 32 (8-128), `heightSegments` 24 (6-128) |
| `cylinder` | `radiusTop` 0.5, `radiusBottom` 0.5, `height` 1, `radialSegments` 32 (6-128) |
| `cone` | `radius` 0.5, `height` 1, `radialSegments` 32 (6-128) |
| `plane` | `width` 10, `height` 10 |
| `torus` | `radius` 1, `tube` 0.3, `radialSegments` 24 (6-64), `tubularSegments` 48 (12-128) |

### Effects & components

`effects[]` có dạng `{ "id": "...", "component": "<component-id>", "props": { ... } }`. Component có thể dùng cho cả `entities[].component` và `effects[].component`.

Các component built-in:

| Component ID | Props chính (mặc định) |
| :--- | :--- |
| `geometry.glb-model` | `assetPath` (bắt buộc), `scale` 1, `colorOverride?`, `metalnessOverride?`, `roughnessOverride?` |
| `geometry.tube-path` | `points` (≥2 điểm), `radius` 0.1, `color` `#64748b`, `metalness` 0.5, `roughness` 0.35 |
| `architecture.cutaway-house` | `width` 4.2, `depth` 3.6, `wallHeight` 2.6, `wallColor` `#e2e8f0`, `roofColor` `#b45309` |
| `architecture.terrain-slice` | `width` 10, `depth` 8, `height` 2.6, `soilColor` `#5c4033`, `topColor` `#3f6212` |
| `architecture.staged-building` | `floors` 3 (1-8), `width` 4, `depth` 3.2, `floorHeight` 1.2, `frameColor` `#cbd5e1`, `accentColor` `#38bdf8` |
| `environment.ground-grid` | `size` 24, `divisions` 24 (4-100), `colorCenterLine` `#38bdf8`, `colorGrid` `#334155` |
| `effects.rain-field` | `count` 400 (10-3000), `areaWidth` 10, `areaDepth` 8, `topY` 8, `bottomY` 0.2, `speed` 9, `color` `#7dd3fc` |
| `effects.flow-particles` | `points` (≥2 điểm), `count` 36 (4-500), `radius` 0.08, `speed` 0.35, `color` `#38bdf8` |
| `effects.water-level` | `radius` 0.85, `maxHeight` 1.4, `startFill` 0.15, `endFill` 0.85, `color` `#0ea5e9` |
| `mechanical.exploded-assembly` | `explodeDistance` 2.2, `accentColor` `#f59e0b`, `showReassembly` true |
| `charts.bar-chart-3d` | `dataset` (bắt buộc: `label`, `value` > 0, `color`), `spacing` 1.35, `barWidth` 0.8, `maxHeight` 4.5, `staggerSeconds` 0.25 |
| `scientific.solar-system` | `orbitSpeedScale` 1, `planets[]` (`name`, `orbitRadius`, `radius`, `speed`, `color`) |

### Animations

```json
{
  "target": "cube",
  "property": "rotation",
  "keyframes": [
    { "time": 0, "value": [0, 0, 0], "ease": "power1.inOut" },
    { "time": 2, "value": [0, 3.14159, 0] }
  ]
}
```

- `target`: ID entity/effect hoặc `"camera"`.
- `property`: `position` | `rotation` | `scale` | `visible` | `camera.position` | `camera.target` | `camera.orbitAngle` | `material.opacity` | `material.emissiveIntensity`.
- `value`: number, `[x, y, z]`, hoặc boolean (với `visible`).
- `ease`: tên ease của GSAP, mặc định `power1.inOut`.
- `time` là giây tính từ đầu segment chứa animation. `SceneEngine` trừ `segment.startTime` khỏi thời gian toàn cục trước khi seek timeline.

### Overlays

```json
{
  "id": "title",
  "space": "screen",
  "type": "title",
  "startTime": 0,
  "endTime": 4,
  "position": { "x": "50%", "y": "10%" },
  "props": { "text": "Rainwater Cutaway System" }
}
```

| Trường | Mặc định | Ghi chú |
| :--- | :--- | :--- |
| `space` | `"screen"` | `screen` \| `world` |
| `type` | Không có | `title` \| `subtitle` \| `label` \| `callout` \| `counter` \| `progress` \| `legend` \| `image` |
| `startTime` | `0` | Giây |
| `endTime` | Không có | Ẩn sau thời điểm này |
| `position` | `{ x: "50%", y: "10%" }` | Dùng cho `screen`; x/y có thể là px hoặc chuỗi % |
| `worldPosition` | Không có | Dùng cho `space: "world"` |
| `props` | `{}` | `text`, `from`, `to`, `prefix`, `suffix`, `src` (image) |

- `counter`: nội suy `from` -> `to` theo tiến độ của segment (`ctx.progress`), thêm `prefix`/`suffix`.
- `progress`: thanh tiến độ theo tiến độ của segment (`ctx.progress`).
- `label`/`callout`/`title`/`subtitle`/`legend`: hiển thị `props.text`.
- `image`: hiển thị `props.src`.

## 5. Audio & captions

### Audio tracks

```json
{
  "audio": {
    "tracks": [
      {
        "id": "bgm",
        "assetId": "audio.ambient-bed",
        "startTime": 0,
        "volume": 0.4,
        "fadeIn": 0.5,
        "fadeOut": 1.0
      }
    ]
  }
}
```

| Trường | Mặc định | Giới hạn |
| :--- | :--- | :--- |
| `assetId` | Không có | Bắt buộc; phải có bản ghi `type: "audio"` tương ứng trong `assets[]` của scene |
| `startTime` | `0` | ≥ 0 (giây) |
| `volume` | `1` | 0-2 |
| `fadeIn`, `fadeOut` | `0` | ≥ 0 (giây) |

Nhiều track được trộn bằng FFmpeg `amix` sau khi áp dụng `adelay`, `volume`, `afade`.

### Captions

```json
{ "startTime": 0.5, "endTime": 3.5, "text": "Rainwater flows into the tank." }
```

Pipeline tạo file SRT từ `captions[]`. Chế độ mặc định `burn-in` cháy phụ đề vào hình bằng bộ lọc `subtitles` của FFmpeg. Chế độ `soft` mux phụ đề dạng `mov_text` để người xem bật tắt được. Chế độ `none` bỏ phụ đề. Chọn chế độ bằng cờ CLI `--caption-mode burn-in|soft|none` của lệnh `render` và `batch`.

## 6. Ví dụ đầy đủ

- Scene tối giản: `scenes/hello-cube.json`
- 8 scene mẫu sinh từ template: `examples/*.json`
- 8 template với tham số hóa: `src/templates/*.ts`
- Schema gốc: `src/shared/schema/scene.schema.ts`
