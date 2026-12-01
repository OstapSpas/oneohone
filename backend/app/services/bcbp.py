"""Парсер IATA BCBP (Bar Coded Boarding Pass) — Resolution 792, формат "M".

Фіксовані позиції обов'язкових полів (односегментний "M"):
  [0]      format code            "M"
  [1]      number of legs         "1"
  [2:22]   passenger name         20 символів "SURNAME/FIRSTNAME"
  [22]     e-ticket indicator     1
  [23:30]  PNR                    7
  [30:33]  from (IATA)            3
  [33:36]  to (IATA)              3
  [36:39]  operating carrier      3 (напр. "W6 ")
  [39:44]  flight number          5
  [44:47]  julian day of year     3
  [47]     compartment/class      1
  [48:52]  seat                   4 ("012A")
  [52:56]  check-in sequence      4
  [56]     passenger status       1
"""
from __future__ import annotations

import io
from dataclasses import dataclass, field
from datetime import date, timedelta

from app.config import TICKET_YEAR
from app.models.schemas import Ticket
from app.services.data import is_schengen_airport


class BCBPError(ValueError):
    """Рядок не схожий на BCBP."""


@dataclass
class _Raw:
    name: str = ""
    pnr: str = ""
    frm: str = ""
    to: str = ""
    carrier: str = ""
    flight_no: str = ""
    julian: str = ""
    cabin: str = ""
    seat: str = ""
    seq: str = ""
    raw: str = ""
    extra: dict[str, str] = field(default_factory=dict)


def _julian_to_date(julian: str, year: int) -> str:
    """Юліанський день року (001-366) -> YYYY-MM-DD."""
    try:
        day = int(julian)
    except ValueError:
        return ""
    if not 1 <= day <= 366:
        return ""
    jan1 = date(year, 1, 1)
    # 1 -> 1 січня, отже зсув day-1
    d = jan1 + timedelta(days=day - 1)
    return d.isoformat()


def guess_year(julian: str, ref: date | None = None) -> int:
    """BCBP не містить року. Беремо рік, у якому дата найближча до сьогодні: квиток
    купують до 305 днів наперед і сканують до 60 днів після рейсу. TICKET_YEAR у .env
    фіксує рік (для демо)."""
    if TICKET_YEAR:
        return TICKET_YEAR
    ref = ref or date.today()
    try:
        day = int(julian)
    except ValueError:
        return ref.year
    candidate = date(ref.year, 1, 1) + timedelta(days=max(day, 1) - 1)
    if candidate < ref - timedelta(days=60):
        return ref.year + 1
    if candidate > ref + timedelta(days=305):
        return ref.year - 1
    return ref.year


def _parse_m(raw: str) -> _Raw:
    if len(raw) < 57:
        raise BCBPError(f"Занадто короткий BCBP-рядок: {len(raw)} < 57")

    return _Raw(
        name=raw[2:22].strip(),
        pnr=raw[23:30].strip(),
        frm=raw[30:33].strip().upper(),
        to=raw[33:36].strip().upper(),
        carrier=raw[36:39].strip().upper(),
        flight_no=raw[39:44].strip(),
        julian=raw[44:47].strip(),
        cabin=raw[47:48].strip(),
        seat=raw[48:52].strip(),
        seq=raw[52:56].strip(),
        raw=raw.strip(),
    )


def _clean_seat(seat: str) -> str | None:
    """'012A' -> '12A';  '12A' -> '12A';  '' -> None"""
    seat = seat.strip().upper()
    if not seat:
        return None
    # прибрати нулі лише в числовій частині
    letters = "".join(ch for ch in seat if ch.isalpha())
    digits = "".join(ch for ch in seat if ch.isdigit())
    if digits:
        digits = str(int(digits))
    result = (digits + letters) or seat
    return result or None


def _clean_flight_no(flight_no: str) -> str:
    """'02269' -> '2269'"""
    n = flight_no.strip()
    if n.isdigit():
        return str(int(n))
    return n


def parse_bcbp(raw: str) -> Ticket:
    """Розібрати сирий BCBP-рядок у Ticket."""
    raw = (raw or "").strip()
    if not raw:
        raise BCBPError("Порожній BCBP-рядок")
    if raw[0] != "M":
        raise BCBPError(f"Непідтримуваний формат код '{raw[0]}' (очікується 'M')")

    r = _parse_m(raw)
    year = guess_year(r.julian)

    flight_iata = f"{r.carrier}{_clean_flight_no(r.flight_no)}" if r.carrier else ""

    return Ticket(
        passenger_name=r.name,
        pnr=r.pnr,
        flight_iata=flight_iata,
        airline_iata=r.carrier,
        **{"from": r.frm},
        to=r.to,
        date=_julian_to_date(r.julian, year),
        seat=_clean_seat(r.seat),
        schengen=is_schengen_airport(r.to),
    )


# --------------------------------------------------------------------------- #
#  Декодування зображення / PDF
# --------------------------------------------------------------------------- #
_BCD_SUFFIX = ("M1", "M2", "M3")


def _looks_like_bcbp(text: str) -> bool:
    t = (text or "").strip()
    return len(t) >= 57 and t[0] == "M" and t[1:2].isdigit()


def _images_from_bytes(blob: bytes) -> list:
    """PDF -> сторінки як PIL Image (pymupdf). Інше -> PIL Image."""
    images = []
    head = blob[:5]

    if head == b"%PDF-":
        import pymupdf
        from PIL import Image

        doc = pymupdf.open(stream=blob, filetype="pdf")
        try:
            for page in doc:
                pix = page.get_pixmap(dpi=300)
                img = Image.open(io.BytesIO(pix.tobytes("png")))
                images.append(img)
        finally:
            doc.close()
        return images

    from PIL import Image

    images.append(Image.open(io.BytesIO(blob)))
    return images


def decode_barcode(blob: bytes) -> str | None:
    """Знайти BCBP-рядок у штрихкоді (PDF417 / Aztec / QR) на фото або PDF.

    zxing-cpp читає PDF417 та Aztec. Якщо на зображенні кілька кодів —
    повертаємо перший, що схожий на BCBP.
    """
    try:
        import zxingcpp
    except ImportError:  # pragma: no cover
        raise BCBPError(
            "zxing-cpp не встановлено. Виконайте: pip install zxing-cpp"
        ) from None

    candidates: list[str] = []
    for img in _images_from_bytes(blob):
        results = zxingcpp.read_barcodes(img)
        for res in results:
            if res.text:
                candidates.append(res.text)

    if not candidates:
        return None
    for c in candidates:
        if _looks_like_bcbp(c):
            return c.strip()
    return candidates[0].strip()


def parse_file(blob: bytes) -> Ticket:
    """Фото/PDF -> Ticket. Кидає BCBPError, якщо декодувати не вдалось."""
    raw = decode_barcode(blob)
    if not raw:
        raise BCBPError(
            "Не вдалося знайти штрихкод PDF417/Aztec на зображенні. "
            "Спробуйте чіткіше фото або передайте сирий рядок у полі raw."
        )
    return parse_bcbp(raw)
