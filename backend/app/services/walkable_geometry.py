"""Check short airport access links against mapped passages and obstacles."""
from __future__ import annotations

from math import cos, radians

Point = tuple[float, float]  # longitude, latitude
Ring = list[Point]
Polygon = list[Ring]
EPSILON = 1e-10


def project(point: Point, start: Point, end: Point) -> tuple[float, Point]:
    scale = cos(radians(point[1]))
    dx, dy = (end[0] - start[0]) * scale, end[1] - start[1]
    px, py = (point[0] - start[0]) * scale, point[1] - start[1]
    length_squared = dx * dx + dy * dy
    fraction = max(0.0, min(1.0, (px * dx + py * dy) / length_squared)) if length_squared else 0.0
    return fraction, interpolate(start, end, fraction)


def interpolate(start: Point, end: Point, fraction: float) -> Point:
    return start[0] + (end[0] - start[0]) * fraction, start[1] + (end[1] - start[1]) * fraction


def sides(ring: Ring):
    return zip(ring, ring[1:] + ring[:1])


def in_ring(point: Point, ring: Ring) -> bool:
    inside = False
    for a, b in sides(ring):
        _, closest = project(point, a, b)
        if abs(point[0] - closest[0]) <= EPSILON and abs(point[1] - closest[1]) <= EPSILON:
            return True
        x, y = point
        if (a[1] > y) != (b[1] > y) and x < a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]):
            inside = not inside
    return inside


def in_polygon(point: Point, polygon: Polygon) -> bool:
    return in_ring(point, polygon[0]) and not any(in_ring(point, ring) for ring in polygon[1:])


def crossings(start: Point, end: Point, a: Point, b: Point) -> list[float]:
    dx, dy = end[0] - start[0], end[1] - start[1]
    ex, ey = b[0] - a[0], b[1] - a[1]
    px, py = a[0] - start[0], a[1] - start[1]
    determinant = dx * ey - dy * ex
    if abs(determinant) < 1e-18:
        if abs(px * dy - py * dx) > 1e-18:
            return []
        # Collinear overlap can enter and leave a boundary without crossing it.
        fractions = []
        for point in (a, b, start, end):
            _, on_link = project(point, start, end)
            _, on_side = project(point, a, b)
            if max(abs(point[0] - on_link[0]), abs(point[1] - on_link[1]),
                   abs(point[0] - on_side[0]), abs(point[1] - on_side[1])) <= EPSILON:
                fractions.append(project(point, start, end)[0])
        return fractions
    t = (px * ey - py * ex) / determinant
    u = (px * dy - py * dx) / determinant
    return [min(1.0, max(0.0, t))] if -EPSILON <= t <= 1 + EPSILON and -EPSILON <= u <= 1 + EPSILON else []


def crosses_obstacle(start: Point, end: Point, obstacles: list[Polygon],
                     walls: list[tuple[Point, Point]]) -> bool:
    return any(crossings(start, end, a, b) for a, b in walls) or any(
        in_polygon(start, polygon) or in_polygon(end, polygon)
        or any(crossings(start, end, a, b) for ring in polygon for a, b in sides(ring))
        for polygon in obstacles
    )


def can_connect(start: Point, end: Point, passages: list[Polygon], obstacles: list[Polygon],
                walls: list[tuple[Point, Point]]) -> bool:
    cuts = {0.0, 1.0}
    nearby = []
    for polygon in passages:
        shell = polygon[0]
        if any(max(start[i], end[i]) < min(p[i] for p in shell)
               or min(start[i], end[i]) > max(p[i] for p in shell) for i in (0, 1)):
            continue
        nearby.append(polygon)
        for ring in polygon:
            for a, b in sides(ring):
                cuts.update(crossings(start, end, a, b))
    if not nearby:
        return False
    intervals = sorted(cuts)
    samples = (start, end, *(interpolate(start, end, (a + b) / 2) for a, b in zip(intervals, intervals[1:])))
    if not all(any(in_polygon(point, polygon) for polygon in nearby) for point in samples):
        return False
    return not crosses_obstacle(start, end, obstacles, walls)
