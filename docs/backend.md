# Backend — FastAPI

Реалізація за контрактом [`../../README.md`](../../README.md) (розділ 6 API-контракту) та [`tasks/backend.md`](../tasks/backend.md).

## Структура

```
backend/
  requirements.txt
  requirements-dev.txt         # + pytest
  .env.example
  run.sh                       # створює .venv, ставить залежності, запускає
  Dockerfile  .dockerignore    # образ для деплою (python:3.12-slim)
  pytest.ini
  tests/                       # pytest: контракт API + цілісність data/*.json
    conftest.py  test_api_contract.py  test_data_integrity.py
  data/                        # ← дані бекенду (не в app/, бо це не код)
    airports.json              IATA → координати + Schengen
    nodes.json                 вузли графа (x, y, floor, zone, label)
    edges.json                 ребра (meters, type, accessible)
    places.json                POI (category, node_id, hours, zone)
    hotels.json                статичний кеш Overpass
    signs.json                 таблички для «Де я?»
  tools/
    gen_demo_ticket.py         фейковий BCBP + PDF417 PNG
  app/
    main.py                    FastAPI app, CORS, /health
    config.py                  .env (FLIGHT_MODE, ключі, CORS)
    models/schemas.py          спільний контракт (pydantic)
    routers/
      ticket.py  flight.py  demo.py  places.py
      route.py   hotels.py  transit.py
      ai.py                    ← AI-розробник
    services/
      data.py                  ліниве завантаження JSON
      geo.py                   haversine, години роботи (Europe/Budapest)
      bcbp.py                  BCBP-парсер + zxing-cpp + PDF (pymupdf)
      flights.py               мок / live AeroDataBox / кеш / демо-перемикач
      graph.py                 networkx + Дейкстра + зони + кроки
    ai/                        ← AI-розробник
```

## Швидкий старт

```bash
cd backend
./run.sh
# або вручну:
python3 -m venv .venv
./.venv/bin/python -m pip install -r requirements.txt
cp .env.example .env          # FLIGHT_MODE=mock за замовчуванням
./.venv/bin/python -m uvicorn app.main:app --reload --port 8000
```

- Swagger UI: <http://127.0.0.1:8000/docs>
- Health: <http://127.0.0.1:8000/health>

## Тести

```bash
cd backend
./.venv/bin/python -m pip install -r requirements-dev.txt
./.venv/bin/python -m pytest           # 59 тестів
./run.sh --dev                         # тести + запуск
```

`tests/test_data_integrity.py` валиться, якщо в `data/*.json` з'явиться ребро/`node_id`
на неіснуючий вузол або граф розірветься на компоненти — саме ці баги ламали
маршрути до зони прибуття.

## Деплой (HTTPS для камери й геолокації)

```bash
# локально
docker build -t bud-buddy-api ./backend
docker run -p 8000:8000 -e FLIGHT_MODE=mock bud-buddy-api

# Render: Blueprint з render.yaml у корені репозиторію
```

`render.yaml` описує web-сервіс (Docker, health check `/health`). Ключі
`AERODATABOX_KEY`, `AVIATIONSTACK_KEY`, `LLM_API_KEY`, `LLM_BASE_URL` задаються в дашборді, не в репозиторії.


## Ендпоінти

| Метод | Шлях | Стан | Примітка |
|---|---|---|---|
| POST | `/api/ticket/parse` | ✅ | multipart `file` (фото/PDF) **або** JSON `{"raw":"M1..."}` |
| POST | `/api/ticket/parse-raw` | ✅ | зручний alias для тестів |
| GET | `/api/flight/{iata}?date=` | ✅ | мок за замовчуванням; `FLIGHT_MODE=live` → AeroDataBox + кеш |
| POST | `/api/demo/flight` | ✅ | перемкнути статус/затримку/гейт демо-рейсу |
| DELETE | `/api/demo/flight` | ✅ | скинути перемикання |
| GET | `/api/demo/flight` | ✅ | список активних перемикань |
| GET | `/api/places` | ✅ | `category` `zone` `floor` `near_node` `open_now` |
| GET | `/api/places/categories` | ✅ | список категорій |
| GET | `/api/places/{place_id}` | ✅ | одна точка |
| GET | `/api/route?from=&to=&accessible=` | ✅ | `from`/`to` = `node_id` або `place_id` |
| GET | `/api/route/distance` | ✅ | службовий, для AI |
| GET | `/api/map/BUD` | ✅ | маніфест схематичної карти (проєкція + шари + POI) |
| GET | `/api/map/BUD/{floor}.svg` | ✅ | фон поверху, `image/svg+xml`, `max-age=86400` |
| GET | `/api/map/BUD/floors` | ✅ | легкий список поверхів |
| GET | `/api/hotels?max_km=&limit=` | ✅ | статичний кеш, Ibis Styles першим |
| GET | `/api/transit?lat=&lon=` | 🟡 | бонус F9, статичні факти 100E |
| POST | `/api/chat` | 🟡 | заглушка (`app/ai/agent.py`) |
| POST | `/api/locate` | 🟡 | заглушка (`app/ai/vision.py`) |
| GET | `/api/rights?flight_iata=` | 🟡 | заглушка (`app/ai/rights.py`) |
| POST | `/api/complaint` | 🟡 | заглушка (`app/ai/complaint.py`) |

🟡 — файли AI-розробника, контракт відповідей уже зафіксований у `app/models/schemas.py`.

## Карта термінала

Схематична карта генерується **офлайн** з графа проходів і POI — рантайм лише
віддає статику, тож під час демо немає жодного запиту до зовнішніх сервісів.

```bash
# після будь-якої зміни nodes.json / edges.json / places.json
./.venv/bin/python tools/build_map.py

# результат
data/map/bud.json      # маніфест: проєкція, поверхи, шари, POI
data/map/bud_0.svg     # прибуття
data/map/bud_1.svg     # відправлення
data/map/bud_2.svg     # мезонін
```

Геометрія будується в тому самому просторі, що й `nodes.json` (1600×1100,
`meters_per_pixel = 0.35`), тому карта **не може** розійтися з маршрутами.
Скрипт падає з помилкою, якщо вузол або POI випадає зі своєї зони.

Повний контракт для фронтенду — [`docs/map.md`](map.md).
Приклад рендера — `tools/map_frontend_example.py`.

## Демо-квиток

```bash
./.venv/bin/python tools/gen_demo_ticket.py
# -> tools/out/demo_bcbp.txt  (сирий рядок)
# -> tools/out/demo_bcbp.png  (PDF417 для камери)

curl -X POST localhost:8000/api/ticket/parse -F file=@tools/out/demo_bcbp.png
```

## Перемикач рейсу для сцени

```bash
# скасувати рейс (режим збою на фронті)
curl -X POST localhost:8000/api/demo/flight \
     -H 'Content-Type: application/json' \
     -d '{"flight_iata":"W62269","status":"cancelled"}'

# затримка 150 хв, новий гейт
curl -X POST localhost:8000/api/demo/flight \
     -H 'Content-Type: application/json' \
     -d '{"flight_iata":"W62269","status":"delayed","delay_min":150,"gate":"B12"}'

# скинути
curl -X DELETE localhost:8000/api/demo/flight
```

## Tools для AI-агента (Етап 5)

Імпортуйте напряму — це ті самі функції, що й за кнопками фронту:

```python
from app.services.flights import get_flight          # async -> FlightStatus
from app.services.graph import route                 # (from_ref, to_ref, accessible=False) -> Route | None
from app.services.graph import distance_between_nodes
from app.services.data import places, place_index, node_index, hotels, signs
from app.services.geo import is_open_now, haversine_km, airport_distance_km
from app.services.bcbp import parse_bcbp, parse_file  # -> Ticket

# приклад
flight = await get_flight("W62269", "2026-11-28")
places_food = [p for p in places() if p["category"] in {"food", "cafe"}]
best = sorted(places_food, key=lambda p: distance_between_nodes("gate_a2", p["node_id"]) or 9e9)[0]
r = route("gate_a2", best["id"], accessible=True)
```

## Домовленості

- **`from`** у JSON: у pydantic це `from_` з `alias="from"`; відповіді серіалізуються за alias — фронт бачить `"from"`.
- **Жодних 500 на сцені.** `/api/flight` при будь-якій помилці зовнішнього API віддає кеш або мок.
- **Кеш рейсів** TTL 420 с (`CACHE_TTL_SECONDS`) — безкоштовні ліміти API малі.
- **Доступність**: `accessible=true` виключає `escalator`/`stairs`, лишає `lift`; швидкість 0.9 м/с замість 1.2 м/с.
- **Зони**: landside → airside лише через ребро `security`; Шенген ↔ не-Шенген лише через `passport`.
- `data/*.json` — стартовий набір. Front 2 замінює `nodes.json`/`edges.json`/`places.json` своєю розміткою **без змін коду**.

## Далі

- [ ] Ключ AeroDataBox → `FLIGHT_MODE=live`
- [ ] Overpass-скрипт для повного `places.json` / `hotels.json`
- [ ] Заміна заглушок AI (`app/ai/*`)
- [x] Деплой-конфіг (Render/Railway) + HTTPS URL для фронту
- [x] Тести (`backend/tests`, pytest)
- [x] Цілісність даних: граф зв'язний (зона прибуття під'єднана), `signs.json` узгоджений з вузлами
