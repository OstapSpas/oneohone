#!/usr/bin/env bash
# Запуск бекенду: перевіряє .venv, за потреби створює, ставить залежності.
#   ./run.sh          — звичайний запуск (mock)
#   ./run.sh --dev    — + pytest (залежності з requirements-dev.txt)
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -d .venv ]; then
  echo "Створюю .venv..."
  python3 -m venv .venv
  ./.venv/bin/python -m pip install --quiet --upgrade pip
  ./.venv/bin/python -m pip install --quiet -r requirements-dev.txt
fi

if [ ! -f .env ]; then
  cp .env.example .env
  echo "Створено .env з .env.example (FLIGHT_MODE=mock)"
fi

# демо-артефакти для сцени (фейковий BCBP + PDF417)
if [ ! -f tools/out/demo_bcbp.png ]; then
  echo "Генерую демо-квиток..."
  ./.venv/bin/python tools/gen_demo_ticket.py >/dev/null
fi

if [ "${1:-}" = "--dev" ]; then
  ./.venv/bin/python -m pytest
fi

exec ./.venv/bin/python -m uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}" --reload
