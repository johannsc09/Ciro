export interface LayoutRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const DEFAULT_CARD_GAP = 44;

export function normalizeNodeRect(node: {
  x: number;
  y: number;
  width?: number;
  height?: number;
}): LayoutRect {
  return {
    x: node.x,
    y: node.y,
    width: Math.max(node.width ?? 240, 240),
    height: Math.max(node.height ?? 160, 160),
  };
}

export function exactNodeRect(node: {
  x: number;
  y: number;
  width: number;
  height: number;
}): LayoutRect {
  return {
    x: node.x,
    y: node.y,
    width: node.width,
    height: node.height,
  };
}

export function rectsOverlap(
  a: LayoutRect,
  b: LayoutRect,
  gap: number = DEFAULT_CARD_GAP
): boolean {
  return (
    a.x < b.x + b.width + gap &&
    a.x + a.width + gap > b.x &&
    a.y < b.y + b.height + gap &&
    a.y + a.height + gap > b.y
  );
}

export function hasCollision(
  candidate: LayoutRect,
  occupied: LayoutRect[],
  gap: number = DEFAULT_CARD_GAP
): boolean {
  for (const rect of occupied) {
    if (rectsOverlap(candidate, rect, gap)) return true;
  }
  return false;
}

/**
 * Encontra a posição livre mais próxima de (preferredX, preferredY)
 * sem sobrepor nenhum retângulo em `occupied`, mantendo folga `gap`.
 * Aceita coordenadas negativas para manter cards ao redor da meta principal.
 */
export function findNearestFreeSpot(
  preferredX: number,
  preferredY: number,
  width: number,
  height: number,
  occupied: LayoutRect[],
  gap: number = DEFAULT_CARD_GAP
): { x: number; y: number } {
  const baseX = Math.round(preferredX);
  const baseY = Math.round(preferredY);

  const initial: LayoutRect = { x: baseX, y: baseY, width, height };
  if (!hasCollision(initial, occupied, gap)) {
    return { x: baseX, y: baseY };
  }

  const stepX = Math.round((width + gap) * 0.5);
  const stepY = Math.round((height + gap) * 0.5);

  for (let ring = 1; ring <= 24; ring += 1) {
    let found = false;
    let bestX = baseX;
    let bestY = baseY;
    let bestDistSq = Number.POSITIVE_INFINITY;

    for (let dx = -ring; dx <= ring; dx += 1) {
      for (let dy = -ring; dy <= ring; dy += 1) {
        if (Math.abs(dx) !== ring && Math.abs(dy) !== ring) continue;
        const cx = baseX + dx * stepX;
        const cy = baseY + dy * stepY;
        const cand: LayoutRect = { x: cx, y: cy, width, height };
        if (!hasCollision(cand, occupied, gap)) {
          const distSq = (cx - baseX) ** 2 + (cy - baseY) ** 2;
          if (!found || distSq < bestDistSq) {
            found = true;
            bestX = cx;
            bestY = cy;
            bestDistSq = distSq;
          }
        }
      }
    }
    if (found) {
      return { x: bestX, y: bestY };
    }
  }

  // Fallback seguro abaixo de todos os cards existentes
  const maxBottom = occupied.reduce(
    (max, r) => Math.max(max, r.y + r.height),
    baseY
  );
  return { x: baseX, y: Math.round(maxBottom + gap) };
}

/**
 * Calcula posições livres de colisão ao redor da meta principal,
 * mantendo as sub-metas próximas e equilibradas sem sobrepor cards existentes.
 */
export function computeAiRoutePositions(opts: {
  parent: LayoutRect;
  existingNodes: LayoutRect[];
  count: number;
  layout: "chain" | "star";
  subWidth?: number;
  subHeight?: number;
  gap?: number;
}): Array<{ x: number; y: number; width: number; height: number }> {
  const subW = opts.subWidth ?? 252;
  const subH = opts.subHeight ?? 156;
  const gap = opts.gap ?? DEFAULT_CARD_GAP;

  const parentRect = normalizeNodeRect(opts.parent);
  const occupied: LayoutRect[] = [
    ...opts.existingNodes.map(normalizeNodeRect),
    parentRect,
  ];

  const effSubW = Math.max(subW, 240);
  const effSubH = Math.max(subH, 160);

  const pcx = parentRect.x + parentRect.width / 2;
  const pcy = parentRect.y + parentRect.height / 2;

  const rx = Math.round(parentRect.width / 2 + effSubW / 2 + gap + 20);
  const ry = Math.round(parentRect.height / 2 + effSubH / 2 + gap + 16);
  const halfX = Math.round((effSubW + gap + 12) / 2);
  const halfY = Math.round((effSubH + gap + 12) / 2);

  // Offsets relativos ao centro da meta principal, ordenados em órbita contínua
  // para que conexões em cadeia ou estrela fluam ao redor dela sem cruzar.
  let offsets: Array<{ dx: number; dy: number }> = [];

  if (opts.count <= 1) {
    offsets = [{ dx: 0, dy: ry }];
  } else if (opts.count === 2) {
    offsets = [
      { dx: -halfX, dy: ry },
      { dx: halfX, dy: ry },
    ];
  } else if (opts.count === 3) {
    offsets = [
      { dx: -rx, dy: 0 },
      { dx: 0, dy: ry },
      { dx: rx, dy: 0 },
    ];
  } else if (opts.count === 4) {
    offsets = [
      { dx: -rx, dy: 0 },
      { dx: -halfX, dy: ry },
      { dx: halfX, dy: ry },
      { dx: rx, dy: 0 },
    ];
  } else if (opts.count === 5) {
    offsets = [
      { dx: -rx, dy: -halfY },
      { dx: -rx, dy: halfY },
      { dx: 0, dy: ry },
      { dx: rx, dy: halfY },
      { dx: rx, dy: -halfY },
    ];
  } else if (opts.count === 6) {
    offsets = [
      { dx: 0, dy: -ry },
      { dx: -rx, dy: -halfY },
      { dx: -rx, dy: halfY },
      { dx: 0, dy: ry },
      { dx: rx, dy: halfY },
      { dx: rx, dy: -halfY },
    ];
  } else {
    const ringRx = Math.max(
      rx,
      Math.round(((opts.count * (effSubW + gap)) / (2 * Math.PI)) * 0.85)
    );
    const ringRy = Math.max(
      ry,
      Math.round(((opts.count * (effSubH + gap)) / (2 * Math.PI)) * 0.85)
    );
    const startAngle = -Math.PI / 2;
    for (let i = 0; i < opts.count; i += 1) {
      const angle = startAngle - (i / opts.count) * Math.PI * 2;
      offsets.push({
        dx: Math.round(Math.cos(angle) * ringRx),
        dy: Math.round(Math.sin(angle) * ringRy),
      });
    }
  }

  const results: Array<{ x: number; y: number; width: number; height: number }> =
    [];

  for (let i = 0; i < opts.count; i += 1) {
    const offset = offsets[i] ?? { dx: 0, dy: ry };
    const prefX = pcx + offset.dx - subW / 2;
    const prefY = pcy + offset.dy - subH / 2;

    const spot = findNearestFreeSpot(prefX, prefY, subW, subH, occupied, gap);
    const placed: LayoutRect = {
      x: spot.x,
      y: spot.y,
      width: subW,
      height: subH,
    };
    occupied.push(normalizeNodeRect(placed));
    results.push(placed);
  }

  return results;
}
