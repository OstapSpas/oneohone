/**
 * Local Dijkstra over the bundled navigation graph — the offline routing
 * fallback (assignment contract). Also used when the backend /api/route call
 * fails. The graph geometry follows DESIGN.md §4 walkable-corridor contract
 * (Pier A dogleg via doorway → pier junction; no straight shots off-spine).
 */
import { M_PER_MIN, M_PER_PX } from "../../config";
import type { Route, RoutePathPoint } from "../../types";
import type { GraphNode, NavigationGraph } from "../../data/source";

/** Extra cost (minutes) for a level change, independent of distance. */
const LEVEL_CHANGE_MIN = 1;

export interface RouteRequest {
  fromNodeId: string;
  toNodeId: string;
  /** Wheelchair routing: only lift transitions (assignment: accessible flag). */
  accessible?: boolean;
  /** Optional precise start point (e.g. the you-marker) prepended to the path. */
  startPoint?: RoutePathPoint;
}

export function findRoute(
  graph: NavigationGraph,
  req: RouteRequest,
): Route | null {
  const nodes = new Map<string, GraphNode>(graph.nodes.map((n) => [n.id, n]));
  const adj = new Map<string, { to: string; meters: number; kind: string }[]>();
  for (const e of graph.edges) {
    const a = nodes.get(e.a);
    const b = nodes.get(e.b);
    if (!a || !b) continue;
    const meters = dist(a, b) * M_PER_PX;
    if (!adj.has(e.a)) adj.set(e.a, []);
    if (!adj.has(e.b)) adj.set(e.b, []);
    adj.get(e.a)!.push({ to: e.b, meters, kind: e.kind });
    adj.get(e.b)!.push({ to: e.a, meters, kind: e.kind });
  }

  const start = req.fromNodeId;
  const goal = req.toNodeId;
  if (!nodes.has(start) || !nodes.has(goal)) return null;

  // Dijkstra on minutes (distance/speed + level-change penalty)
  const best = new Map<string, number>([[start, 0]]);
  const prev = new Map<string, { node: string; kind: string }>();
  const visited = new Set<string>();
  while (!visited.has(goal)) {
    let cur: string | null = null;
    let curCost = Infinity;
    for (const [id, cost] of best) {
      if (!visited.has(id) && cost < curCost) {
        cur = id;
        curCost = cost;
      }
    }
    if (cur === null) return null; // unreachable
    visited.add(cur);
    for (const edge of adj.get(cur) ?? []) {
      if (req.accessible && edge.kind !== "walk" && edge.kind !== "lift") continue;
      const cost =
        curCost + edge.meters / M_PER_MIN + (edge.kind === "walk" ? 0 : LEVEL_CHANGE_MIN);
      if (cost < (best.get(edge.to) ?? Infinity)) {
        best.set(edge.to, cost);
        prev.set(edge.to, { node: cur, kind: edge.kind });
      }
    }
  }

  // walk the predecessor chain back; each entry carries the kind of the
  // edge used to ARRIVE at it (chain[0] = start, no arriving edge)
  const ids: string[] = [goal];
  let at = goal;
  while (at !== start) {
    const p = prev.get(at);
    if (!p) return null;
    ids.unshift(p.node);
    at = p.node;
  }
  const chain = ids.map((id, i) => ({
    id,
    kind: i === 0 ? "walk" : prev.get(id)!.kind,
  }));

  const path: RoutePathPoint[] = [];
  if (req.startPoint) path.push(req.startPoint);
  for (const c of chain) {
    const n = nodes.get(c.id)!;
    path.push({ x: n.x, y: n.y, floor: n.floor });
  }

  const distanceM = Math.round(
    chain.slice(1).reduce((sum, c, i) => {
      const a = nodes.get(chain[i].id)!;
      const b = nodes.get(c.id)!;
      return sum + dist(a, b) * M_PER_PX;
    }, 0),
  );
  const minutes = Math.max(
    1,
    Math.round(
      distanceM / M_PER_MIN +
        chain.slice(1).filter((c) => c.kind !== "walk").length * LEVEL_CHANGE_MIN,
    ),
  );

  return {
    from_node: start,
    to_node: goal,
    path,
    distance_m: distanceM,
    minutes,
    steps: buildSteps(chain, nodes),
  };
}

function dist(a: GraphNode, b: GraphNode): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Human steps: one per same-floor run + one per level change. */
function buildSteps(
  chain: { id: string; kind: string }[],
  nodes: Map<string, GraphNode>,
): string[] {
  const steps: string[] = [];
  let runStart = 0;
  for (let i = 1; i < chain.length; i++) {
    const prev = nodes.get(chain[i - 1].id)!;
    const cur = nodes.get(chain[i].id)!;
    const transition = chain[i].kind !== "walk";
    if (transition) {
      if (i - 1 > runStart) {
        steps.push(walkStep(chain, runStart, i - 1, nodes));
      }
      const target = cur.floor;
      steps.push(
        chain[i].kind === "lift"
          ? `Take the lift to level ${target}`
          : `Take the escalator to level ${target}`,
      );
      runStart = i;
    }
  }
  if (chain.length - 1 > runStart) {
    steps.push(walkStep(chain, runStart, chain.length - 1, nodes));
  }
  return steps;
}

function walkStep(
  chain: { id: string; kind: string }[],
  fromIdx: number,
  toIdx: number,
  nodes: Map<string, GraphNode>,
): string {
  let meters = 0;
  for (let i = fromIdx + 1; i <= toIdx; i++) {
    meters +=
      dist(nodes.get(chain[i - 1].id)!, nodes.get(chain[i].id)!) * M_PER_PX;
  }
  const dest = nodes.get(chain[toIdx].id)!;
  const m = Math.max(5, Math.round(meters / 5) * 5);
  return `Walk ${m} m to ${dest.label ?? dest.id}`;
}
