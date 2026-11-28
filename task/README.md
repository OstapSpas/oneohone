# ✈️ BUD Buddy — «аеропорт, який відповідає»

> Хакатон 2026 · Челендж **#6 «Ask the Airport — the airport that answers back»**
> Аеропорт: **Budapest Ferenc Liszt International Airport (BUD)**
> Команда: 2 × Frontend · 1 × AI · 1 × Backend

*(назва робоча — змініть, якщо придумаєте кращу)*

---

## 1. Проблема (з презентації челенджу)

> «How might we help passengers understand their options and make informed decisions when airport information is unfamiliar, unclear or changing?»

Пасажир в аеропорту не розуміє:
- **які сервіси є** і коли вони відкриті (аптека, їжа, камера схову);
- **що з його рейсом** — статус, гейт, коли посадка;
- **що робити при затримці / скасуванні** — і на що він має право (особливо людина з інвалідністю);
- **правила** — безпека, рідини, багаж;
- **мову** — інформація незрозуміла;
- **чи можна довіряти інформації** — журі явно вимагає показувати **джерела і чесну невизначеність**.

Приклади з презентації, які ми **маємо закрити в демо**:
- «Is there a pharmacy at the airport and when is it open?»
- «Flight XY123 — what is the status and when does boarding start?»
- «My flight was cancelled and I use a wheelchair — where can I get help and what am I entitled to?»
- «Can I trust this information?»

## 2. Наше рішення одним реченням

**Мобільний вебзастосунок (PWA), який знає твій рейс (з відсканованого квитка) і де ти зараз в аеропорту, показує маршрут на 2D-карті, і має AI-помічника, який відповідає на будь-яке питання з джерелом і рівнем впевненості — а при скасуванні рейсу пояснює твої права і пише скаргу.**

Головна ідея: **AI — серце продукту**, а квиток, карта і статус рейсу — це контекст, який робить відповіді персональними.

## 3. Функції

### MVP (обов'язково для демо)
| # | Фіча | Опис |
|---|------|------|
| F1 | **Скан квитка** | Камера або PDF → штрихкод IATA BCBP → рейс, дата, місце, ім'я, PNR. Фолбек: ввести номер рейсу вручну |
| F2 | **Екран рейсу** | Статус, гейт, час посадки, таймер «до посадки», Шенген / не-Шенген (попередження про паспортний контроль) |
| F3 | **2D-карта аеропорту** | План терміналу (SkyCourt, 2A, 2B), точки: їжа, кафе, туалети, аптека, гейти, інфо-стійки, допомога PRM, банкомати. Фільтри за категоріями |
| F4 | **Маршрут** | Від поточної точки до вибраного місця — лінія на карті + час ходьби |
| F5 | **«Де я?»** | Фото таблички / вказівника → Vision-LLM читає текст → точка на карті → маршрут. Якщо не впевнений — просить ще фото або вибрати вручну |
| F6 | **AI-чат** | Доступний з кожного екрана. Знає рейс, локацію, особливі потреби. **Кожна відповідь: текст + джерела + впевненість + дії** (показати маршрут, відкрити екран) |
| F7 | **Режим «рейс скасовано / затримано»** | Пояснення простими словами → що робити зараз → права за EU261 (з посиланням на статтю) → допомога PRM → готелі поруч → **генерація скарги** |
| F8 | **Особливі потреби** | При онбордингу: візок, діти, тварина, великий багаж → впливає на маршрути (ліфти) і відповіді AI |

### Якщо буде час (в кінці!)
| # | Фіча | Опис |
|---|------|------|
| F9 | **Дорога до аеропорту** | Геолокація → автобус 100E (зупинка, час, ціна 2 500 HUF, оплата карткою в автобусі) або кнопка Bolt. **Робимо тільки після того, як MVP повністю працює** |
| F10 | Голосовий ввід у чат | Web Speech API |
| F11 | Офлайн-кеш | Карта + квиток у Service Worker |

### Чого НЕ робимо
- ❌ 3D-модель аеропорту
- ❌ Indoor-навігація в реальному часі (маячки, трекінг по відео)
- ❌ Маршрут з іншого міста до Будапешта

## 4. Сценарій користувача (flow)

```
[Онбординг]
  мова → особливі потреби → скан квитка (або ввести рейс)
        │
        ▼
[Екран рейсу]  ←──────────── push/оновлення статусу
  статус · гейт · посадка · таймер · Шенген?
        │
        ├── (опц.) «Прокласти шлях до аеропорту?» → F9
        │
        ▼
[В аеропорту: «Що далі?»]
  підказка за часом: «є 1,5 год — поїж» / «йди на гейт, 7 хв»
  карта · «Де я?» · швидкі питання
        │
        ├── статус = CANCELLED / DELAYED ≥ 2 год
        ▼
[Режим збою]
  пояснення → права (EU261) → допомога → готелі → скарга

[AI-чат] — плаваюча кнопка на ВСІХ екранах
```

**Автоматичні переходи між режимами:**
- є квиток, геолокація не в аеропорту → показуємо екран рейсу (+ F9, якщо зроблено)
- геолокація в аеропорту (або користувач натиснув «Я в аеропорту») → «Що далі?» + карта
- статус рейсу `cancelled` або `delayed` ≥ 120 хв → режим збою (банер на будь-якому екрані)

## 5. Архітектура

```
┌──────────────────────────────┐
│  Frontend: React + Vite PWA  │  (Front 1: застосунок, Front 2: карта)
└──────────────┬───────────────┘
               │ REST / JSON
┌──────────────▼───────────────────────────────────────────┐
│ Backend: Python FastAPI                                  │  (Backend)
│                                                          │
│  /ticket   → BCBP parser (zxing-cpp)                     │
│  /flight   → Flight Service: AeroDataBox/AviationStack   │
│              + КЕШ + МОК-режим для демо                  │
│  /places   → JSON точок (OSM + вручну)                   │
│  /route    → граф проходів + Дейкстра                    │
│  /hotels   → OSM Overpass (tourism=hotel)                │
│  /demo     → перемикач стану рейсу для демо              │
│                                                          │
│  /chat, /locate, /rights, /complaint  ──────────┐        │
└─────────────────────────────────────────────────┼────────┘
                                                  │
┌─────────────────────────────────────────────────▼────────┐
│ AI-модуль (Python, той самий бекенд)             (AI)    │
│  • LLM-агент з tools: get_flight, find_places,           │
│    route_to, get_rights, find_hotels, write_complaint    │
│  • RAG: bud.hu (сервіси, години, правила) +              │
│    EU 261/2004 + EU 1107/2006                            │
│  • Vision: фото таблички → node_id                       │
│  • Відповідь: {answer, sources[], confidence, actions[]} │
└──────────────────────────────────────────────────────────┘
```

**Ключовий принцип:** AI-агент викликає **ті самі функції бекенду**, що й кнопки застосунку. Тому «де поїсти біля мого гейта?» → агент сам викликає `get_flight` → `find_places(food, near=B4)` → `route_to` → у відповіді текст + маршрут малюється на карті.

### Стек
- **Frontend:** React + Vite + TypeScript, Tailwind, Leaflet (`CRS.Simple` для плану-картинки), `@zxing/browser` (сканер у браузері — опційно, можна слати фото на бекенд)
- **Backend:** Python 3.11 + FastAPI + Uvicorn, `zxing-cpp` (PDF417 + Aztec), `networkx` (Дейкстра), `httpx`
- **AI:** Gemini API (Flash-Lite для чату, Flash для vision) + запасний провайдер; RAG — `chromadb` або просто ембеддинги в пам'яті (даних мало)
- **Деплой:** бекенд — Render / Railway / локально + ngrok; фронт — Vercel / Netlify. **HTTPS обов'язковий** (камера і геолокація без нього не працюють)

## 6. Спільний API-контракт (узгодити в першу годину!)

Усі працюють паралельно проти цього контракту. Бекенд першим ділом піднімає **заглушки**, які повертають ці JSON-и.

### Моделі

```ts
type Ticket = {
  passenger_name: string;      // "HRECHKOVSKYI/IVAN"
  pnr: string;                 // код бронювання — НЕ показувати в демо!
  flight_iata: string;         // "W62269"
  airline_iata: string;        // "W6"
  from: string;                // "BUD"
  to: string;                  // "LTN"
  date: string;                // "2026-11-28"
  seat?: string;               // "12A"
  schengen: boolean;           // рахуємо за країною призначення
};

type FlightStatus = {
  flight_iata: string;
  status: "scheduled" | "boarding" | "delayed" | "cancelled" | "departed";
  scheduled_dep: string;       // ISO
  estimated_dep?: string;
  delay_min?: number;
  gate?: string;               // "A12"
  terminal?: string;           // "2A"
  boarding_start?: string;
  distance_km?: number;        // для розрахунку компенсації
  source: string;              // "AeroDataBox" | "mock"
  updated_at: string;
};

type Place = {
  id: string;                  // "cafe_costa_skycourt"
  name: string;
  category: "food" | "cafe" | "toilet" | "pharmacy" | "gate" | "info"
          | "prm_assist" | "atm" | "shop" | "lounge" | "seating"
          | "security" | "passport" | "exit" | "luggage_storage" | "medical";
  node_id: string;             // найближчий вузол графа
  x: number; y: number;        // пікселі на плані
  floor: number;               // 0 = arrivals, 1 = departures, 2 = mezzanine
  zone: "landside" | "airside_schengen" | "airside_non_schengen";
  hours?: string;              // "04:30-21:00"
  accessible?: boolean;
  source: string;              // "OSM" | "bud.hu" | "manual"
};

type Route = {
  from_node: string;
  to_node: string;
  path: { x: number; y: number; floor: number }[];
  distance_m: number;
  minutes: number;
  steps: string[];             // ["Пройдіть контроль безпеки", "Поверніть ліворуч до 2A"...]
};

type ChatResponse = {
  answer: string;
  sources: { title: string; url?: string }[];
  confidence: "high" | "medium" | "low";
  actions: (
    | { type: "show_route"; to_place_id: string }
    | { type: "open_screen"; screen: "flight" | "disruption" | "map" }
    | { type: "show_places"; place_ids: string[] }
  )[];
};
```

### Ендпоінти

| Метод | Шлях | Вхід | Вихід | Хто |
|---|---|---|---|---|
| POST | `/api/ticket/parse` | multipart: `file` (фото/PDF) або `{raw: string}` | `Ticket` | Back |
| GET | `/api/flight/{flight_iata}?date=` | — | `FlightStatus` | Back |
| POST | `/api/demo/flight` | `{flight_iata, status, delay_min?, gate?}` | `FlightStatus` | Back |
| GET | `/api/places?category=&zone=` | — | `Place[]` | Back |
| GET | `/api/route?from=&to=&accessible=` | node / place id | `Route` | Back |
| GET | `/api/hotels` | — | `{name, lat, lon, distance_km, url?}[]` | Back |
| POST | `/api/locate` | multipart: `file` (фото) | `{node_id, place_id?, read_text, confidence}` | AI |
| POST | `/api/chat` | `{message, lang, ticket?, flight?, location_node?, needs[], history[]}` | `ChatResponse` | AI |
| GET | `/api/rights?flight_iata=` | — | `{summary, compensation_eur?, care[], conditions[], sources[]}` | AI |
| POST | `/api/complaint` | `{ticket, flight, lang, details?}` | `{subject, body, to_email?}` | AI |
| GET | `/api/transit?lat=&lon=` *(F9, в кінці)* | — | варіанти маршруту | Back |

## 7. Дані

### Карта аеропорту
1. **Підкладка:** PNG-план терміналу (airportinformation.com — PDF/PNG) або скріншот офіційної карти bud.hu. Розбити на поверхи, якщо потрібно.
2. **Точки:** вивантажити з OpenStreetMap через Overpass (у OSM є ~67 гейтів, ~20 кафе/ресторанів, туалети, банкомати, інфо-стійки; **поверхів у OSM немає**).
3. **Перевести координати** lat/lon → пікселі плану (афінне перетворення за 3 опорними точками) **або** просто розставити точки вручну у простому редакторі (Front 2).
4. **Граф проходів:** вузли (перехрестя коридорів, ескалатори, ліфти, точки закладів) + ребра з довжиною. Ліфти позначити `accessible: true`, ескалатори/сходи — `false`.
5. Доповнити з bud.hu: години роботи, аптека, камера схову, PRM-допомога.

**Структура BUD (для графа):** Terminal 2A (північ, Шенген) і 2B (південь) сходяться в атріум **SkyCourt**; там централізований контроль безпеки; після нього airside ділиться на Шенген (ліворуч / Pier A) і не-Шенген (праворуч / Pier B, через паспортний контроль). Terminal 1 закритий.

### Правила для RAG
- **EU 261/2004** — компенсація, право на допомогу (care), перебронювання / повернення коштів
- **EU 1107/2006** — права людей з інвалідністю та обмеженою мобільністю (PRM)
- **bud.hu** — сервіси, години, правила безпеки (рідини), багаж, PRM, FAQ
- Ключові числа EU261 (для перевірки відповідей AI):
  - компенсація: **€250** (≤ 1 500 км), **€400** (усередині ЄС > 1 500 км, або 1 500–3 500 км), **€600** (> 3 500 км)
  - при **затримці прибуття ≥ 3 год** — право на компенсацію (практика Суду ЄС)
  - **скасування**, повідомлене менш ніж за 14 днів — право на компенсацію
  - **виняток:** надзвичайні обставини (погода, страйк авіадиспетчерів тощо) → компенсації може не бути, але **право на допомогу (їжа, напої, готель, трансфер) лишається**
  - при скасуванні — вибір: повернення коштів **або** перебронювання

### Статус рейсу
- Реальний: AeroDataBox (RapidAPI) / AviationStack / AirLabs — **free-ліміти малі** (AviationStack: 100 запитів/міс, лише HTTP) → обов'язково **кеш** на бекенді (≥ 5 хв) і запити тільки з бекенду.
- Демо: **мок-режим** + ендпоінт `/api/demo/flight`, щоб на сцені перемкнути рейс у `cancelled`.

## 8. Демо-сценарій (live demo, ~3 хв)

1. Відкриваємо застосунок → обираємо «використовую візок» → скануємо **демо-квиток** (не справжній!).
2. Екран рейсу: «Посадка о 15:40, гейт A12, Шенген — паспортний контроль не потрібен».
3. «Я в аеропорту» → «Що далі?»: «У вас 1 год 20 хв. Поїсти — ось 3 варіанти поруч». Тапаємо кафе → маршрут на карті (через ліфт, бо візок).
4. **«Де я?»** → фото таблички → точка на карті змінилась → маршрут перебудувався.
5. Питання в чат: **«Is there a pharmacy and when is it open?»** → відповідь + джерело bud.hu + кнопка «показати на карті».
6. Перемикаємо рейс у **cancelled** (прихована кнопка / `/api/demo/flight`) → банер → режим збою:
   - «Ваш рейс скасовано. Ось що робити зараз…»
   - права: «до €400 компенсації — EU 261/2004, ст. 7» + «якщо причина — погода, компенсації може не бути» (чесна невизначеність)
   - допомога PRM — де стійка, маршрут
   - готелі поруч
   - **«Написати скаргу»** → готовий лист до авіакомпанії.
7. Питання **«Can I trust this?»** → AI показує джерела і пояснює, що з них підтверджено, а що ні.

## 9. Етапи (план на хакатон)

| Етап | Що | Результат |
|---|---|---|
| **0. Старт** (перша година) | Узгодити контракт (розділ 6), створити репо, структуру, ключі API | Всі знають свої JSON-и |
| **1. Фундамент** | Back: заглушки всіх ендпоінтів. Front: каркас екранів на моках. AI: RAG + базовий чат. Front 2 + Back: точки і граф | Все працює окремо |
| **2. MVP** | Реальний парсинг квитка, карта + маршрути, агент з tools, режим збою, скарга, «Де я?» | Кожна фіча MVP робоча |
| **3. Інтеграція** | Фронт ↔ бекенд ↔ AI, деплой на HTTPS, тест на телефоні | Наскрізний сценарій працює |
| **4. Демо** | Заскриптувати сценарій, кеш відповідей, полірування UI, пітч, відео-бекап | Готові до сцени |
| **5. Бонус** *(тільки якщо 1–4 готові)* | F9 Дорога до аеропорту, голос, офлайн | — |

**Feature freeze** — за ~3 години до кінця. Після цього тільки баги і демо.

## 10. Що здаємо (з презентації)
1. **Repository** — цей README + код
2. **Evidence** — як ідея допомагає в конкретній ситуації пасажира (скріни / відео сценарію)
3. **Live Demo**
4. **Pitch** — проблема → рішення → демо → чому довіряти (джерела + невизначеність) → що далі

## 11. Важливо
- 🔒 **Справжній квиток не показувати** ні на слайдах, ні в репо — там ім'я і PNR (за ним можна керувати бронюванням). Для демо згенерувати фейковий BCBP.
- 🔑 Ключі API — тільки в `.env`, `.env` у `.gitignore`.
- 📱 Тестувати **на телефоні через HTTPS** якомога раніше.
- 🎬 Записати **відео-бекап демо** на випадок, якщо інтернет / API впаде.
- 🤖 Ліміти Gemini free tier малі → кешувати відповіді на демо-питання, мати запасний ключ.

---

## 12. Посилання

### Челендж і аеропорт
- Офіційний сайт аеропорту: https://www.bud.hu/en
- Ресторани (список): https://www.bud.hu/restaurants
- Магазини (список): https://www.bud.hu/shops
- Карта терміналу PDF/PNG: https://www.airportinformation.com/BUD/map
- Карта з даними OSM (гейти, кафе, туалети): https://www.airportsdata.net/airport-BUD-map/
- Схема гейтів і часу ходьби: https://flightqueue.com/budapest-liszt-ferenc-international-airport-terminal-map
- Wikipedia: https://en.wikipedia.org/wiki/Budapest_Ferenc_Liszt_International_Airport

### Карта / OSM
- Overpass Turbo (тестувати запити в браузері): https://overpass-turbo.eu
- Overpass API endpoint: https://overpass-api.de/api/interpreter
- OpenStreetMap: https://www.openstreetmap.org
- Leaflet: https://leafletjs.com
- Leaflet — карта з картинки (`CRS.Simple`): https://leafletjs.com/examples/crs-simple/crs-simple.html

### Статус рейсів
- AeroDataBox: https://aerodatabox.com (доступ через RapidAPI: https://rapidapi.com)
- AviationStack: https://aviationstack.com (free: 100 запитів/міс, лише HTTP)
- AirLabs: https://airlabs.co

### Квиток (BCBP)
- zxing-cpp (Python/C++, PDF417 + Aztec): https://github.com/zxing-cpp/zxing-cpp — `pip install zxing-cpp`
- ZXing для браузера: https://github.com/zxing-js/library
- Формат: стандарт **IATA Resolution 792 — Bar Coded Boarding Pass (BCBP)**; пошукайте «BCBP format fields» — є багато описів полів і open-source парсерів на GitHub

### AI
- Google AI Studio (ключ Gemini + реальні ліміти): https://aistudio.google.com
- Документація Gemini API: https://ai.google.dev/gemini-api/docs
- ChromaDB: https://docs.trychroma.com

### Права пасажирів
- Регламент EU 261/2004: https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32004R0261
- Регламент EU 1107/2006 (PRM): https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32006R1107
- Your Europe — права авіапасажирів (простою мовою): https://europa.eu/youreurope/citizens/travel/passenger-rights/air/index_en.htm

### Транспорт (F9 — в кінці)
- BKK open data (реєстрація, ключ FUTÁR API): https://opendata.bkk.hu
- BKK GTFS (розклад, zip): https://go.bkk.hu/api/static/v1/public-gtfs/budapest_gtfs.zip
- 100E Airport Express: https://bkk.hu/en/travel-information/airport-express/
- Квиток 100E (2 500 HUF): https://bkk.hu/en/tickets-and-passes/prices/airport-shuttle-bus-single-ticket/

### Бекенд / фронт
- FastAPI: https://fastapi.tiangolo.com
- NetworkX (Дейкстра): https://networkx.org
- Vite: https://vite.dev
- Vite PWA plugin: https://vite-pwa-org.netlify.app

### Файли з задачами
- [`tasks/frontend-1.md`](tasks/frontend-1.md) — застосунок, екрани, чат
- [`tasks/frontend-2.md`](tasks/frontend-2.md) — карта, маршрути, «Де я?»
- [`tasks/ai.md`](tasks/ai.md) — агент, RAG, vision, права, скарга
- [`tasks/backend.md`](tasks/backend.md) — API, квиток, рейси, граф, дані
