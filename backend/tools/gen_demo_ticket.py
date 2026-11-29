"""Генератор ФЕЙКОВОГО демо-квитка BCBP (IATA Res. 792).

Ніколи не використовуйте справжній квиток — у ньому ім'я та PNR.

Запуск (з теки backend/):
    python tools/gen_demo_ticket.py
    python tools/gen_demo_ticket.py --flight W62269 --from BUD --to LTN --date 2026-11-28
    python tools/gen_demo_ticket.py --flight WR2345 --from BUD --to MAD --date 2026-12-20 --out test_wr2345

Виводить:
    tools/out/demo_bcbp.txt   — сирий рядок (для POST /api/ticket/parse {"raw": ...})
    tools/out/demo_bcbp.png   — картинка з PDF417 (для демонстрації сканування камерою)
"""
from __future__ import annotations

import argparse
import sys
from datetime import date
from pathlib import Path

# backend/tools/gen_demo_ticket.py -> backend/  (щоб знайти app.services)
BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

OUT_DIR = BACKEND_DIR / "tools" / "out"

# демо-пасажир (вигаданий!)
DEMO_NAME = "HRECHKOVSKYI/IVAN"
DEMO_PNR = "DEMO123"


def julian_day(d: date) -> str:
    return f"{d.timetuple().tm_yday:03d}"


def build_bcbp(
    *,
    name: str = DEMO_NAME,
    pnr: str = DEMO_PNR,
    frm: str = "BUD",
    to: str = "LTN",
    carrier: str = "W6",
    flight_no: str = "2269",
    dep_date: date | None = None,
    seat: str = "012A",
    cabin: str = "Y",
    seq: str = "0001",
) -> str:
    """Скласти односегментний BCBP формату "M"."""
    dep_date = dep_date or date(2026, 11, 28)

    def pad(value: str, width: int) -> str:
        return value[:width].ljust(width)

    parts = [
        "M",                        # [0]    format code
        "1",                        # [1]    number of legs
        pad(name, 20),              # [2:22] passenger name
        "E",                        # [22]   e-ticket indicator
        pad(pnr, 7),                # [23:30] PNR
        pad(frm, 3),                # [30:33] from
        pad(to, 3),                 # [33:36] to
        pad(carrier, 3),            # [36:39] operating carrier
        pad(flight_no.zfill(5), 5), # [39:44] flight number
        julian_day(dep_date),       # [44:47] julian day
        pad(cabin, 1),              # [47]   class
        pad(seat, 4),               # [48:52] seat
        pad(seq, 4),                # [52:56] sequence
        "1",                        # [56]   passenger status
    ]
    raw = "".join(parts)
    assert len(raw) >= 57, f"BCBP занадто короткий: {len(raw)}"
    return raw


def render_pdf417(raw: str, out_path: Path) -> bool:
    """PDF417 PNG. Потребує `pip install pdf417gen Pillow`."""
    try:
        import pdf417gen
    except ImportError:
        print("⚠️  pdf417gen не встановлено — PNG не згенеровано.")
        print("   pip install pdf417gen Pillow")
        return False

    codes = pdf417gen.encode(raw, columns=8, security_level=4)
    image = pdf417gen.render_image(codes, scale=3, ratio=3, padding=20)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    image.save(out_path)
    return True


def main() -> None:
    parser = argparse.ArgumentParser(description="Генератор фейкового демо-квитка BCBP")
    parser.add_argument("--name", default=DEMO_NAME)
    parser.add_argument("--pnr", default=DEMO_PNR)
    parser.add_argument("--from", dest="frm", default="BUD")
    parser.add_argument("--to", dest="to", default="LTN")
    parser.add_argument("--carrier", default="W6")
    parser.add_argument("--flight-no", default="2269")
    parser.add_argument("--flight", default=None, help="Зручно: W62269 (перекриває carrier/flight-no)")
    parser.add_argument("--date", default="2026-11-28")
    parser.add_argument("--seat", default="012A")
    parser.add_argument("--out", default="demo_bcbp", help="Ім'я файлів у tools/out/ (без розширення)")
    args = parser.parse_args()

    carrier, flight_no = args.carrier, args.flight_no
    if args.flight:
        # W62269 -> carrier "W6", number "2269"
        digits = "".join(ch for ch in args.flight if ch.isdigit())
        carrier = args.flight[: len(args.flight) - len(digits)] or carrier
        flight_no = digits or flight_no

    dep_date = date.fromisoformat(args.date)

    raw = build_bcbp(
        name=args.name,
        pnr=args.pnr,
        frm=args.frm,
        to=args.to,
        carrier=carrier,
        flight_no=flight_no,
        dep_date=dep_date,
        seat=args.seat,
    )

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    txt_path = OUT_DIR / f"{args.out}.txt"
    txt_path.write_text(raw + "\n", encoding="utf-8")

    print("=" * 70)
    print("ДЕМО-КВИТОК (фейковий, не справжній!)")
    print("=" * 70)
    print(f"Рядок BCBP ({len(raw)} символів):")
    print(f"  {raw}")
    print()
    print(f"Пасажир:   {args.name}")
    print(f"Рейс:      {carrier}{flight_no}  {args.frm} -> {args.to}")
    print(f"Дата:      {dep_date.isoformat()} (юліанський день {julian_day(dep_date)})")
    print(f"Місце:     {args.seat}")
    print(f"PNR:       {args.pnr}  (НЕ показувати на слайдах!)")
    print()
    print(f"💾 Рядок: {txt_path}")

    png_path = OUT_DIR / f"{args.out}.png"
    if render_pdf417(raw, png_path):
        print(f"🖼  PDF417: {png_path}")

    print()
    print("Перевірити парсер:")
    print(f"  curl -s -X POST http://127.0.0.1:8000/api/ticket/parse \\")
    print(f"       -H 'Content-Type: application/json' -d '{{\"raw\": \"{raw}\"}}'")
    print()
    print("Сканувати як фото:")
    print(f"  curl -s -X POST http://127.0.0.1:8000/api/ticket/parse -F file=@{png_path}")


if __name__ == "__main__":
    main()
