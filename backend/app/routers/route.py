"""GET /api/route — маршрут між точками (node_id або place_id)."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from app.models.schemas import Route
from app.services import graph

router = APIRouter(prefix="/api/route", tags=["route"])


@router.get("", response_model=Route)
async def get_route(
    from_: str = Query(..., alias="from", description="node_id або place_id"),
    to: str = Query(..., description="node_id або place_id"),
    accessible: bool = Query(False, description="true -> без сходів/ескалаторів, лише ліфти"),
) -> Route:
    resolved_from = graph.resolve_point(from_)
    resolved_to = graph.resolve_point(to)
    if not resolved_from:
        raise HTTPException(status_code=404, detail=f"Не знайдено точку старту '{from_}'")
    if not resolved_to:
        raise HTTPException(status_code=404, detail=f"Не знайдено точку призначення '{to}'")

    result = graph.route(from_, to, accessible=accessible)
    if result is None:
        raise HTTPException(
            status_code=404,
            detail=(
                f"Маршрут {from_} -> {to} недоступний"
                + (" (перевірте доступний варіант — можливо, потрібен ліфт)" if accessible else "")
            ),
        )
    return result


@router.get("/distance", response_model=dict)
async def get_distance(
    from_: str = Query(..., alias="from"),
    to: str = Query(...),
) -> dict:
    """Службовий: відстань по графу (використовує AI для порад «що поруч»)."""
    d = graph.distance_between_nodes(from_, to)
    if d is None:
        raise HTTPException(status_code=404, detail="Маршрут не знайдено")
    return {"from": from_, "to": to, "distance_m": d}
