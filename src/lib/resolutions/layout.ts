export interface LayoutRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const MIN_COORD = 48;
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
 */
export function findNearestFreeSpot(
  preferredX: number,
  preferredY: number,
  width: number,
  height: number,
  occupied: LayoutRect[],
  gap: number = DEFAULT_CARD_GAP
): { x: number; y: number } {
  const baseX = Math.max(MIN_COORD, Math.round(preferredX));
  const baseY = Math.max(MIN_COORD, Math.round(preferredY));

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
        const cx = Math.max(MIN_COORD, baseX + dx * stepX);
        const cy = Math.max(MIN_COORD, baseY + dy * stepY);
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

  // Fallback seguro bem abaixo de todos os cards existentes
  const maxBottom = occupied.reduce(
    (max, r) => Math.max(max, r.y + r.height),
    MIN_COORD
  );
  return { x: baseX, y: Math.round(maxBottom + gap) };
}

/**
 * Calcula posições livres de colisão para uma rota gerada pela IA
 * (em sequência ou em estrela), respeitando TODOS os cards já existentes no quadro.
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

  const occupied: LayoutRect[] = opts.existingNodes.map(normalizeNodeRect);
  const parentRect = normalizeNodeRect(opts.parent);

  const results: Array<{ x: number; y: number; width: number; height: number }> =
    [];

  if (opts.layout === "chain") {
    const colStep = subW + gap + 24;
    const totalLeftNeeded = opts.count * colStep + MIN_COORD;
    const fitsOnLeft = parentRect.x >= totalLeftNeeded;

    for (let i = 0; i < opts.count; i += 1) {
      let prefX: number;
      let prefY: number;

      if (fitsOnLeft) {
        const colsFromTarget = opts.count - i;
        prefX = parentRect.x - colsFromTarget * colStep;
        prefY = Math.max(MIN_COORD, parentRect.y + (i % 2 === 0 ? -24 : 24));
      } else {
        // Sem espaço suficiente à esquerda: distribui abaixo em fila limpa da esquerda para a direita
        prefX = Math.max(MIN_COORD, parentRect.x + i * colStep);
        prefY = parentRect.y + parentRect.height + gap + 36;
      }

      const spot = findNearestFreeSpot(prefX, prefY, subW, subH, occupied, gap);
      const placed: LayoutRect = {
        x: spot.x,
        y: spot.y,
        width: subW,
        height: subH,
      };
      occupied.push(placed);
      results.push(placed);
    }
  } else {
    // Layout em estrela: coluna espaçada à esquerda (ou à direita se não houver espaço à esquerda)
    const rowStep = subH + gap + 12;
    const totalHeight = (opts.count - 1) * rowStep + subH;
    const fitsOnLeft = parentRect.x >= subW + gap + 64;
    const colX = fitsOnLeft
      ? parentRect.x - subW - gap - 44
      : parentRect.x + parentRect.width + gap + 44;
    const startY = Math.max(
      MIN_COORD,
      Math.round(parentRect.y + parentRect.height / 2 - totalHeight / 2)
    );

    for (let i = 0; i < opts.count; i += 1) {
      const prefX = colX;
      const prefY = startY + i * rowStep;
      const spot = findNearestFreeSpot(prefX, prefY, subW, subH, occupied, gap);
      const placed: LayoutRect = {
        x: spot.x,
        y: spot.y,
        width: subW,
        height: subH,
      };
      occupied.push(placed);
      results.push(placed);
    }
  }

  return results;
}
