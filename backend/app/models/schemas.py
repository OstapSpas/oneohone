"""Shared API contract — mirrors section 6 of the task README."""
from typing import Annotated, Literal, Optional, Union

from pydantic import BaseModel, Field


class Ticket(BaseModel):
    passenger_name: str
    pnr: str
    flight_iata: str
    airline_iata: str
    from_: str = Field(alias="from")
    to: str
    date: str
    seat: Optional[str] = None
    schengen: bool

    model_config = {"populate_by_name": True}


class TicketParseRaw(BaseModel):
    """Фолбек: фронт прислав сирий BCBP-рядок замість файлу."""

    raw: str


class FlightStatus(BaseModel):
    flight_iata: str
    status: Literal["scheduled", "boarding", "delayed", "cancelled", "departed"]
    scheduled_dep: str
    estimated_dep: Optional[str] = None
    actual_dep: Optional[str] = None       # take-off time once the flight has left
    scheduled_arr: Optional[str] = None
    estimated_arr: Optional[str] = None
    delay_min: Optional[int] = None
    gate: Optional[str] = None
    terminal: Optional[str] = None
    boarding_start: Optional[str] = None
    distance_km: Optional[float] = None
    source: str
    updated_at: str
    # route (origin/destination airport) and whether the destination is in Schengen
    # (passport control or not); optional — older clients ignore them.
    # destination is null when the route is unknown (mock mode, flight entered by number)
    origin: Optional[str] = None
    destination: Optional[str] = None
    schengen: Optional[bool] = None
    # display names: cities from airports.json, airline from the live flight API (None in mock)
    origin_city: Optional[str] = None
    destination_city: Optional[str] = None
    airline_name: Optional[str] = None


class DemoFlightRequest(BaseModel):
    """`POST /api/demo/flight` — перемикач стану рейсу для live demo."""

    flight_iata: str
    status: Literal["scheduled", "boarding", "delayed", "cancelled", "departed"]
    delay_min: Optional[int] = None
    gate: Optional[str] = None
    terminal: Optional[str] = None
    scheduled_dep: Optional[str] = None


# --- Карта / місця / маршрути -----------------------------------------

PlaceCategory = Literal[
    "food", "cafe", "toilet", "pharmacy", "gate", "info", "prm_assist", "atm",
    "shop", "lounge", "seating", "security", "passport", "exit",
    "luggage_storage", "medical",
]
Zone = Literal["landside", "airside_schengen", "airside_non_schengen"]


class Place(BaseModel):
    id: str
    name: str
    category: PlaceCategory
    node_id: str
    x: float
    y: float
    floor: int = 1
    zone: Zone = "airside_schengen"
    hours: Optional[str] = None
    accessible: Optional[bool] = None
    source: str = "manual"
    url: Optional[str] = None            # official page (e.g. bud.hu) the data comes from
    description: Optional[str] = None
    # реальні геокоординати з OSM (якщо є) — для зовнішніх карт і перевірки розмітки
    lat: Optional[float] = None
    lon: Optional[float] = None
    osm_id: Optional[int] = None
    # лише коли /api/places викликали з ?from= (і ?gate=): час пішки та «по дорозі до гейта»
    walk_minutes: Optional[int] = None
    on_route_to_gate: Optional[bool] = None
    # the same place on the OSM map package (tools/link_curated_places.py), if linked
    map_place_id: Optional[str] = None
    # venue photo (bud.hu og:image link, pictures stay on bud.hu); None -> app shows the category tile
    image_url: Optional[str] = None
    image_credit: Optional[str] = None   # author + licence, to show with a Wikimedia Commons photo


class PathPoint(BaseModel):
    """Точка маршруту. x/y — пікселі легасі-плану, lat/lon — географія для MapLibre."""
    x: float
    y: float
    floor: int
    lat: Optional[float] = None
    lon: Optional[float] = None


class Route(BaseModel):
    from_node: str
    to_node: str
    path: list[PathPoint] = []
    distance_m: float = 0.0
    minutes: float = 0.0
    steps: list[str] = []
    accessible: bool = False


class Hotel(BaseModel):
    name: str
    lat: float
    lon: float
    distance_km: float
    url: Optional[str] = None
    address: Optional[str] = None


class Health(BaseModel):
    status: str = "ok"
    mode: str = "mock"
    places: int = 0
    nodes: int = 0
    edges: int = 0
    # діагностика AI (None = не запитували)
    ai_mode: Optional[str] = None
    knowledge: Optional[int] = None


# --- F9 (бонус) Транспорт ---------------------------------------------

class TransitStop(BaseModel):
    name: str
    lat: float
    lon: float
    distance_km: float
    next_departures: list[str] = []


class TransitOption(BaseModel):
    mode: Literal["bus", "taxi"]
    title: str
    description: str
    price_huf: Optional[int] = None
    duration_min: Optional[int] = None
    nearest_stop: Optional[TransitStop] = None
    url: Optional[str] = None


class TransitResponse(BaseModel):
    options: list[TransitOption] = []
    updated_at: str = ""


# --- AI ---------------------------------------------------------------

class Source(BaseModel):
    title: str
    url: Optional[str] = None


class ShowRouteAction(BaseModel):
    type: Literal["show_route"] = "show_route"
    to_place_id: str


class OpenScreenAction(BaseModel):
    type: Literal["open_screen"] = "open_screen"
    screen: Literal["flight", "disruption", "map"]


class ShowPlacesAction(BaseModel):
    type: Literal["show_places"] = "show_places"
    place_ids: list[str]


Action = Annotated[
    Union[ShowRouteAction, OpenScreenAction, ShowPlacesAction],
    Field(discriminator="type"),
]

Confidence = Literal["high", "medium", "low"]


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class ChatRequest(BaseModel):
    message: str
    lang: str = "en"
    ticket: Optional[Ticket] = None
    flight: Optional[FlightStatus] = None
    location_node: Optional[str] = None
    needs: list[str] = []
    history: list[ChatMessage] = []
    # IATA of the airport the passenger is at now (app: /api/airports/detect from geolocation);
    # wins over the ticket's departure airport, e.g. "MAD" after landing in Madrid
    airport: Optional[str] = None


class ChatResponse(BaseModel):
    answer: str
    sources: list[Source] = []
    confidence: Confidence
    actions: list[Action] = []


class LocateResponse(BaseModel):
    node_id: Optional[str] = None
    place_id: Optional[str] = None
    read_text: str = ""
    confidence: Confidence
    # координати вузла, щоб одразу намалювати «ви тут» (map-2.5d.md §B3)
    lat: Optional[float] = None
    lon: Optional[float] = None
    floor: Optional[int] = None
    # the same photo matched on the airport's OSM map (what the Map tab and /navigate use)
    airport: Optional[str] = None
    map_node_id: Optional[str] = None


class RightsResponse(BaseModel):
    summary: str
    compensation_eur: Optional[int] = None
    care: list[str] = []
    conditions: list[str] = []
    sources: list[Source] = []


class ComplaintRequest(BaseModel):
    ticket: Ticket
    flight: FlightStatus
    lang: str = "en"                 # language of the explanation for the passenger
    details: Optional[str] = None    # what happened, in the passenger's words
    letter_lang: str = "en"          # language of the letter itself (English by default)


class ComplaintResponse(BaseModel):
    subject: str
    body: str
    to_email: Optional[str] = None
    claim_url: Optional[str] = None      # airline's official claim form (most airlines use forms, not e-mail)
    explanation: Optional[str] = None    # what to do next, in the passenger's language
    compensation_eur: Optional[int] = None


# --- F12 (бонус) Push-сповіщення ---------------------------------------

class PushRegisterRequest(BaseModel):
    """`POST /api/push/register` — Expo push token + рейс для відстеження."""

    expo_push_token: str
    flight_iata: str


class PushRegisterResponse(BaseModel):
    registered: bool
    flight_iata: str
    watchers: int


class PushSendResult(BaseModel):
    sent: int = 0
    failed: int = 0
    tickets: list[dict] = []
