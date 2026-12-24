import type { ConnectorEndpoint, ConnectorRoute, PortSide, SlideElement } from '../types.ts';
import { DEG_TO_RAD, localToWorld, type Point } from './geometry.ts';

export interface ConnectionPort {
  elementId: string;
  port: PortSide;
  x: number;
  y: number;
}

export interface ResolvedConnector {
  start: Point;
  end: Point;
  startPort?: PortSide;
  endPort?: PortSide;
  path: string;
  points: Point[]; // Polyline approximation (for PPTX export and hit testing)
  bounds: { x: number; y: number; w: number; h: number };
}

const PORT_NORMALS: Record<PortSide, Point> = {
  n: { x: 0, y: -1 },
  e: { x: 1, y: 0 },
  s: { x: 0, y: 1 },
  w: { x: -1, y: 0 },
};

/**
 * Returns the 4 world-space perimeter connection ports (N, E, S, W) for a shape/element.
 * Respects element rotation so connectors stay attached accurately when shapes rotate.
 */
export function getElementPorts(el: SlideElement): ConnectionPort[] {
  if (el.type === 'connector' || el.type === 'line') return [];
  const cx = el.x + el.w / 2;
  const cy = el.y + el.h / 2;
  const rad = (el.rotation || 0) * DEG_TO_RAD;
  const hw = el.w / 2;
  const hh = el.h / 2;

  const locals: [PortSide, number, number][] = [
    ['n', 0, -hh],
    ['e', hw, 0],
    ['s', 0, hh],
    ['w', -hw, 0],
  ];

  return locals.map(([port, lx, ly]) => {
    const wp = localToWorld(lx, ly, cx, cy, rad);
    return { elementId: el.id, port, x: wp.x, y: wp.y };
  });
}

export function getPortPoint(el: SlideElement, port: PortSide): Point {
  const ports = getElementPorts(el);
  const found = ports.find((p) => p.port === port);
  if (found) return { x: found.x, y: found.y };
  return { x: el.x + el.w / 2, y: el.y + el.h / 2 };
}

/**
 * Finds the nearest magnetic connection port within `snapRadius` slide units.
 */
export function findNearestPort(
  point: Point,
  elements: SlideElement[],
  excludeIds: Set<string> = new Set(),
  snapRadius = 22,
): ConnectionPort | null {
  let best: ConnectionPort | null = null;
  let bestDist = snapRadius;

  for (const el of elements) {
    if (excludeIds.has(el.id)) continue;
    if (el.type === 'connector' || el.type === 'line') continue;
    const ports = getElementPorts(el);
    for (const port of ports) {
      const d = Math.hypot(port.x - point.x, port.y - point.y);
      if (d <= bestDist) {
        bestDist = d;
        best = port;
      }
    }
  }
  return best;
}

function resolveEndpoint(
  ep: ConnectorEndpoint | undefined,
  elementsById: Map<string, SlideElement>,
  fallback: Point,
): { point: Point; port?: PortSide } {
  if (!ep) return { point: fallback };
  if (ep.elementId) {
    const target = elementsById.get(ep.elementId);
    if (target) {
      const port = ep.port ?? 'e';
      return { point: getPortPoint(target, port), port };
    }
  }
  return {
    point: {
      x: typeof ep.x === 'number' ? ep.x : fallback.x,
      y: typeof ep.y === 'number' ? ep.y : fallback.y,
    },
    port: ep.port,
  };
}

/**
 * Computes orthogonal elbow waypoints between two ports/points.
 */
export function computeElbowPoints(
  start: Point,
  end: Point,
  startPort?: PortSide,
  endPort?: PortSide,
): Point[] {
  const sNormal = startPort ? PORT_NORMALS[startPort] : null;
  const eNormal = endPort ? PORT_NORMALS[endPort] : null;
  const stub = 24;

  const sOut: Point = sNormal
    ? { x: start.x + sNormal.x * stub, y: start.y + sNormal.y * stub }
    : start;
  const eOut: Point = eNormal
    ? { x: end.x + eNormal.x * stub, y: end.y + eNormal.y * stub }
    : end;

  const sHoriz = startPort === 'e' || startPort === 'w';
  const eHoriz = endPort === 'e' || endPort === 'w';

  if (startPort && endPort) {
    if (sHoriz && eHoriz) {
      const midX = (sOut.x + eOut.x) / 2;
      return [start, sOut, { x: midX, y: sOut.y }, { x: midX, y: eOut.y }, eOut, end];
    }
    if (!sHoriz && !eHoriz) {
      const midY = (sOut.y + eOut.y) / 2;
      return [start, sOut, { x: sOut.x, y: midY }, { x: eOut.x, y: midY }, eOut, end];
    }
    if (sHoriz && !eHoriz) {
      return [start, sOut, { x: eOut.x, y: sOut.y }, eOut, end];
    }
    return [start, sOut, { x: sOut.x, y: eOut.y }, eOut, end];
  }

  // Fallback clean L / Z bend when unconnected
  const dx = Math.abs(end.x - start.x);
  const dy = Math.abs(end.y - start.y);
  if (dx >= dy) {
    const midX = (start.x + end.x) / 2;
    return [start, { x: midX, y: start.y }, { x: midX, y: end.y }, end];
  }
  const midY = (start.y + end.y) / 2;
  return [start, { x: start.x, y: midY }, { x: end.x, y: midY }, end];
}

function dedupeCollinear(points: Point[]): Point[] {
  if (points.length <= 2) return points;
  const out: Point[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = out[out.length - 1];
    const curr = points[i];
    const next = points[i + 1];
    const sameX = Math.abs(prev.x - curr.x) < 0.5 && Math.abs(curr.x - next.x) < 0.5;
    const sameY = Math.abs(prev.y - curr.y) < 0.5 && Math.abs(curr.y - next.y) < 0.5;
    if (!sameX && !sameY) out.push(curr);
  }
  out.push(points[points.length - 1]);
  return out;
}

/**
 * Builds the SVG path `d` string and sampled polyline points for straight, elbow, or curved connectors.
 */
export function buildConnectorPath(
  route: ConnectorRoute,
  start: Point,
  end: Point,
  startPort?: PortSide,
  endPort?: PortSide,
): { path: string; points: Point[] } {
  if (route === 'elbow') {
    const pts = dedupeCollinear(computeElbowPoints(start, end, startPort, endPort));
    const path = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    return { path, points: pts };
  }

  if (route === 'curved') {
    const dist = Math.hypot(end.x - start.x, end.y - start.y);
    const tension = Math.max(40, Math.min(140, dist * 0.42));
    const sDir = startPort ? PORT_NORMALS[startPort] : { x: end.x >= start.x ? 1 : -1, y: 0 };
    const eDir = endPort ? PORT_NORMALS[endPort] : { x: end.x >= start.x ? -1 : 1, y: 0 };
    const c1 = { x: start.x + sDir.x * tension, y: start.y + sDir.y * tension };
    const c2 = { x: end.x + eDir.x * tension, y: end.y + eDir.y * tension };
    const path = `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} C ${c1.x.toFixed(1)} ${c1.y.toFixed(1)}, ${c2.x.toFixed(1)} ${c2.y.toFixed(1)}, ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;
    // Sample cubic Bezier into 16 segments for bounding box / PPTX fallback
    const pts: Point[] = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const mt = 1 - t;
      pts.push({
        x: mt * mt * mt * start.x + 3 * mt * mt * t * c1.x + 3 * mt * t * t * c2.x + t * t * t * end.x,
        y: mt * mt * mt * start.y + 3 * mt * mt * t * c1.y + 3 * mt * t * t * c2.y + t * t * t * end.y,
      });
    }
    return { path, points: pts };
  }

  // straight
  const path = `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} L ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;
  return { path, points: [start, end] };
}

/**
 * Resolves a connector element dynamically against the current slide elements so moving/resizing
 * connected shapes automatically re-routes attached connectors.
 */
export function resolveConnector(
  el: SlideElement,
  elements: SlideElement[],
): ResolvedConnector {
  const map = new Map<string, SlideElement>();
  for (const item of elements) map.set(item.id, item);

  const cfg = el.connector ?? {
    route: 'straight' as ConnectorRoute,
    start: { x: el.x, y: el.y + el.h / 2 },
    end: { x: el.x + el.w, y: el.y + el.h / 2 },
    endArrow: 'arrow' as const,
  };

  const s = resolveEndpoint(cfg.start, map, { x: el.x, y: el.y + el.h / 2 });
  const e = resolveEndpoint(cfg.end, map, { x: el.x + el.w, y: el.y + el.h / 2 });
  const { path, points } = buildConnectorPath(cfg.route, s.point, e.point, s.port, e.port);

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }

  return {
    start: s.point,
    end: e.point,
    startPort: s.port,
    endPort: e.port,
    path,
    points,
    bounds: {
      x: minX,
      y: minY,
      w: Math.max(8, maxX - minX),
      h: Math.max(8, maxY - minY),
    },
  };
}

/**
 * Returns the polygon points string for an arrowhead at `tip` pointing along `from -> tip`.
 */
export function buildArrowheadPoints(from: Point, tip: Point, size = 10): string {
  const angle = Math.atan2(tip.y - from.y, tip.x - from.x);
  const a1 = angle + Math.PI * 0.82;
  const a2 = angle - Math.PI * 0.82;
  const p1x = tip.x + Math.cos(a1) * size;
  const p1y = tip.y + Math.sin(a1) * size;
  const p2x = tip.x + Math.cos(a2) * size;
  const p2y = tip.y + Math.sin(a2) * size;
  return `${tip.x.toFixed(1)},${tip.y.toFixed(1)} ${p1x.toFixed(1)},${p1y.toFixed(1)} ${p2x.toFixed(1)},${p2y.toFixed(1)}`;
}

/**
 * When a user deletes shapes, detach connectors referencing them (converting endpoints to free coordinates)
 * or remove dangling connectors cleanly. Here we freeze the endpoint coordinate so nothing crashes.
 */
export function detachConnectorsFromDeleted(
  elements: SlideElement[],
  deletedIds: Set<string>,
): SlideElement[] {
  const byId = new Map<string, SlideElement>();
  for (const el of elements) byId.set(el.id, el);

  return elements
    .filter((el) => !deletedIds.has(el.id))
    .map((el) => {
      if (el.type !== 'connector' || !el.connector) return el;
      let changed = false;
      let start = el.connector.start;
      let end = el.connector.end;
      if (start.elementId && deletedIds.has(start.elementId)) {
        const old = byId.get(start.elementId);
        const pt = old ? getPortPoint(old, start.port ?? 'e') : { x: el.x, y: el.y };
        start = { x: Math.round(pt.x), y: Math.round(pt.y) };
        changed = true;
      }
      if (end.elementId && deletedIds.has(end.elementId)) {
        const old = byId.get(end.elementId);
        const pt = old ? getPortPoint(old, end.port ?? 'w') : { x: el.x + el.w, y: el.y + el.h };
        end = { x: Math.round(pt.x), y: Math.round(pt.y) };
        changed = true;
      }
      return changed ? { ...el, connector: { ...el.connector, start, end } } : el;
    });
}
