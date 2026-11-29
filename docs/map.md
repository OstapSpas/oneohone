# Карта термінала — контракт для фронтенду

> Рендерер карти (MapLibre, Front 2), його `window.app` API і повідомлення: [map-renderer.md](map-renderer.md).

Схематична карта аеропорту BUD: бекенд віддає **готову геометрію**, фронт лише
малює. Жодних зовнішніх бібліотек карт, жодних тайлів, жодної мережі під час
демо — усе статичне.

## ⚠️ Два шари карти

У проєкті є **дві** картинки, і їх не можна плутати:

| Шар | Що це | Звідки | Файл |
|---|---|---|---|
| **basemap** | справжній супутниковий знімок BUD | тайловий провайдер (Esri) | `data/map/bud_basemap.jpg` |
| **schematic** | мальована схема поверхів | ручна розмітка `nodes.json` | `data/map/bud_{0,1,2}.svg` |

`basemap` — реальна географія, масштаб справжній (`meters_per_pixel`), є `bbox`
і перерахунок `lat/lon → пікселі`. Саме його треба показувати як «карту
аеропорту».

`schematic` — схема коридорів і зон. Вона НЕ в масштабі й не прив'язана до
географії; її роль — показати логіку проходів (landside → security → airside →
pier), коли потрібна не супутникова підкладка, а зрозуміла діаграма.

## Реальна карта (`basemap`)

### Як завантажити

```bash
cd backend
./.venv/bin/python tools/build_basemap.py --fit --zoom 18 --pad 120
```

`--fit` кадрує **за фактичними межами POI** з `places.json`, а не навколо однієї
точки. Це важливо: реальні гейти BUD рознесені на ~300 м (A на півночі, B на
півдні), тому кадр «центр ± N тайлів» їх не вміщає.

Тайли кешуються в `data/map/tiles/`, тому повторний запуск працює офлайн
(`--offline`), а демо ніколи не залежить від інтернету.

### Ліцензії — прочитати перед зміною провайдера

Політика OSM Foundation **прямо забороняє** цей сценарій:

> "Bulk downloading is any pre-emptive fetching of tiles other than those a user
> is actively viewing… 'Pre-seeding' large areas or multiple zoom levels in
> advance… Building tile archives… for later distribution."
>
> "Offline use is not permitted on tile.openstreetmap.org."

Тому `tile.openstreetmap.org` у скрипті позначений `offline_ok: False` і
вимагає явного `--force-osm` (лише для локальних експериментів).

| Провайдер | Ключ | Кешувати можна | Атрибуція |
|---|---|---|---|
| `esri_imagery` (типово) | ні | так | `Esri, Maxar, Earthstar Geographics` |
| `esri_streets` | ні | так | `Esri, HERE, Garmin, OSM` |
| `osm` | ні | **ні** (заборонено) | `© OpenStreetMap contributors` |

Для продакшену з правом на кешування — власний тайл-сервер або OpenFreeMap
(vector tiles, без лімітів).

### Що повертає

`data/map/basemap.json`:

```jsonc
{
  "provider": "esri_imagery",
  "attribution": "Esri, Maxar, Earthstar Geographics",
  "mode": "fit-to-pois",
  "zoom": 18,
  "image": "bud_basemap.jpg",
  "width_px": 1280,
  "height_px": 1536,
  "bbox": { "south": 47.429945, "west": 19.25766,
            "north": 47.435519, "east": 19.264526 },
  "meters_per_pixel": 0.404,
  "tile_range": { "x": [145095, 145099], "y": [91734, 91739] }
}
```

### Як поставити точку на реальну карту

```js
const { bbox, width_px: W, height_px: H } = basemap;

const x = ((lon - bbox.west) / (bbox.east - bbox.west)) * W;
const y = ((bbox.north - lat) / (bbox.north - bbox.south)) * H;
```

`lat`/`lon` є лише у 7 POI (гейти A1–A4, B2–B4). Для решти 28 точок реальних
координат немає — на `basemap` їх поставити неможливо. Це обмеження даних, не
коду: щоб показати всі POI, треба або дозаповнити `lat`/`lon`, або показувати їх
на `schematic`.

### Ендпоінти

| Метод | Шлях | Що повертає |
|---|---|---|
| `GET` | `/api/map/BUD/basemap.jpg` | супутниковий знімок, `image/jpeg` |
| `GET` | `/api/map/BUD/basemap.json` | провайдер, bbox, масштаб, атрибуція |

Обидва з `Cache-Control: public, max-age=86400`.

## Схематичний шар (`schematic`)

**Не з OpenStreetMap.** `build_map.py` не робить жодного мережевого запиту і не
читає `places_osm.json`. Він малює схему з ручної розмітки, що лежить у
`data/nodes.json` та `data/edges.json` — у тих самих файлах написано
«стартовий набір: Front 2 замінить/уточнить своєю розміткою».

| Що | Звідки |
|---|---|
| координати `x`/`y` вузлів і POI | **ручна розмітка**, не з карти |
| лінії коридорів, контроль безпеки, паспорт | виведені з `edges.json` |
| назви й категорії POI | частково OSM (13 з 35), решта bud.hu та вручну |
| реальні `lat`/`lon` | лише у 7 POI (гейти A1–A4, B2–B4) |

Тобто `schematic` — це **креслення за руками розставленими точками**, а не
відмальовка реального термінала.

### Чому схема не в масштабі

Колонка `meters` у `edges.json` виведена з пікселів за коефіцієнтом `0.35`, але
сам коефіцієнт не калібрований. Виміряно на 7 гейтах з реальними координатами:

- заявлено `0.35` м/px;
- реально масштаб гуляє **0.03 … 0.62 м/px** (медіана 0.31);
- афінний фіт `lat/lon → x/y` дає середню похибку **80 px** (5% ширини полотна).

Через це реальний план під ці пікселі не підкладається — точки поїхали б.
Геометрія будується **з графа**, тому схема завжди узгоджена з маршрутами, але
масштабним кресленням не є.

## Ендпоінти

| Метод | Шлях | Що повертає |
|---|---|---|
| `GET` | `/api/map/BUD` | маніфест: проєкція, поверхи, шари, POI, вузли, легенда |
| `GET` | `/api/map/BUD/{floor}.svg` | фон поверху (SVG, `image/svg+xml`) |
| `GET` | `/api/map/BUD/floors` | легкий список поверхів |

Усі відповіді мають `Cache-Control: public, max-age=86400`.
Невідомий аеропорт або поверх → `404` з підказкою запустити `tools/build_map.py`.

## Система координат

Одна на весь проєкт — та сама, що вже в `data/nodes.json`:

```
початок (0,0) — лівий верхній кут плану
x → праворуч, y → вниз
plan_width = 1600, plan_height = 1100
meters_per_pixel = 0.35
```

Перевід у відсотки для абсолютного позиціювання:

```js
left%  = x / 1600 * 100
top%   = y / 1100 * 100
width% = w / 1600 * 100
```

## Формат маніфесту

```jsonc
{
  "version": 1,
  "airport": "BUD",
  "attribution": "Schematic drawing by BUD Buddy — geometry hand-placed, not surveyed, not to scale. POI names partly © OpenStreetMap contributors.",

  "projection": {
    "crs": "schematic-pixels",
    "plan_width": 1600,
    "plan_height": 1100,
    "meters_per_pixel": 0.35,
    "origin": "top-left corner of the plan, x right, y down",
    "note": "floor 0 = arrivals, 1 = departures, 2 = mezzanine"
  },

  "floors": [
    { "level": 1, "label": "Departures",
      "background": "/api/map/BUD/1.svg",
      "bounds": [0, 0, 1600, 1100],
      "places": 31, "nodes": 29 }
  ],

  "features": [
    { "id": "zone_1_landside", "kind": "zone_area", "level": 1,
      "zone": "landside", "polygon": [[250,480],[1240,480],[1240,985],[250,985]] },

    { "id": "edge_land_a_land_c", "kind": "corridor", "level": 1,
      "type": "corridor", "width": 44, "meters": 122, "accessible": true,
      "polyline": [[450,720],[800,720]] },

    { "id": "edge_sec_entry_security", "kind": "control", "level": 1,
      "type": "security", "width": 54, "meters": 42, "accessible": true,
      "polyline": [[800,620],[800,500]] },

    { "id": "gate_a1", "kind": "gate", "level": 1, "place_id": "gate_a1",
      "rect": [329, 197, 62, 26], "name": "Gate A1", "zone": "airside_schengen" },

    { "id": "cafe_starbucks_skycourt", "kind": "place", "level": 1,
      "place_id": "cafe_starbucks_skycourt", "category": "cafe",
      "point": [780, 360], "name": "Starbucks - Skycourt", "zone": "airside_schengen" },

    { "id": "connector_lift1", "kind": "connector", "level": 1,
      "connector": "lift", "point": [700, 460], "label": "Ліфт на мезонін" }
  ],

  "places": [ /* ті самі об'єкти, що /api/places, плюс floor */ ],
  "nodes":   [ { "id": "skycourt", "x": 800, "y": 380, "floor": 1,
                 "zone": "airside_schengen", "label": "SkyCourt атріум" } ],
  "legend":  [ { "category": "gate", "color": "#2F6FD0" } ]
}
```

### Типи `kind`

| `kind` | Геометрія | Призначення |
|---|---|---|
| `zone_area` | `polygon` | підкладка зони (landside / schengen / non-schengen) |
| `corridor` | `polyline` + `width` | прохід між вузлами |
| `control` | `polyline` + `width` | контроль безпеки або паспортний контроль |
| `gate` | `rect` = `[x, y, w, h]` | бейдж гейта |
| `place` | `point` | POI (кафе, туалет, магазин…) |
| `connector` | `point` + `connector` | ліфт / ескалатор / сходи між поверхами |

## Як рендерити (мінімальний варіант)

Бібліотеки не потрібні. `react-native-svg` у проєкті **немає**, але є
`expo-image`, який рендерить SVG і на web, і на native:

```tsx
import { Image } from "expo-image";

const { plan_width: W, plan_height: H } = manifest.projection;

// 1. фон поверху
<Image
  source={{ uri: `${API_URL}${floor.background}` }}
  style={{ width: "100%", aspectRatio: W / H, position: "absolute" }}
  contentFit="contain"
/>

// 2. точки поверх найвищим шаром
{manifest.features
  .filter(f => f.level === floor.level && f.kind === "gate")
  .map(f => (
    <View key={f.id} style={{
      position: "absolute",
      left:   `${(f.rect[0] / W) * 100}%`,
      top:    `${(f.rect[1] / H) * 100}%`,
      width:  `${(f.rect[2] / W) * 100}%`,
      height: `${(f.rect[3] / H) * 100}%`,
    }} />
  ))}
```

Зум і панораму робити `react-native-gesture-handler` + `react-native-reanimated`
(обидва вже в залежностях) навколо спільного контейнера — тоді фон і маркери
масштабуються разом, бо живуть в одній системі координат.

**Маршрут** уже приходить із `GET /api/route` у тих самих пікселях — малювати
`path[]` як ламану поверх фону, без перерахунків.

## Що врахувати

- **Поверхів три**: `0` прибуття, `1` відправлення, `2` мезонін. На кожному свої
  `features`; фільтруйте за `level`.
- **Підписи вже намальовані у фоні** (SVG). Якщо фронт малює свої — фон можна
  вважати лише підкладкою, але тоді треба прибрати текстові підписи з SVG
  (прапорець у `build_map.py`).
- **Підкладка не є зоною тапів.** Для hit-test використовуйте `features`
  (`polygon` / `rect` / `point`), а не пікселі фону.
- **Оновлення карти** — офлайн-скрипт, не рантайм:
  ```bash
  cd backend && ./.venv/bin/python tools/build_map.py
  ```
  Після зміни `nodes.json`/`edges.json`/`places.json` карту треба перегенерувати,
  інакше `tests/test_map.py` упаде — він перевіряє саме узгодженість.

## Перевірено тестами

`backend/tests/test_map.py` (13 тестів) фіксує інваріанти:

- артефакти існують, SVG — валідний XML
- проєкція збігається з `meta` у `nodes.json`
- кожен POI і вузол присутні на карті, всі координати в межах полотна
- зони одного поверху не перетинаються, кожен POI лежить у своїй зоні
- кожен коридор прив'язаний до двох реальних вузлів
- `404` на невідомий аеропорт і неіснуючий поверх
