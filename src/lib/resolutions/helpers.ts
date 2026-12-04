const LEGACY_COLOR_HEX: Record<string, string> = {
  emerald: "#10b981",
  sky: "#0ea5e9",
  violet: "#8b5cf6",
  amber: "#f59e0b",
  rose: "#f43f5e",
};

export const DEFAULT_MAIN_HEX = "#10b981";
export const DEFAULT_SUB_HEX = "#0ea5e9";

export const AI_TIPS_MARKER = "\n\n💡 Dicas da IA:\n";
const GOAL_LINK_REGEX = /\n?<!--ciro-goal:([a-zA-Z0-9_-]+)-->\s*$/;

export function isValidHex(value: string): boolean {
  return /^#[0-9a-f]{6}$/i.test(value.trim());
}

export function resolveNodeHex(color?: string | null): string {
  if (!color) return DEFAULT_MAIN_HEX;
  const trimmed = color.trim().toLowerCase();
  if (LEGACY_COLOR_HEX[trimmed]) return LEGACY_COLOR_HEX[trimmed];
  if (isValidHex(trimmed)) return trimmed;
  // Support 3-digit hex like #f0a
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return DEFAULT_MAIN_HEX;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = resolveNodeHex(hex).slice(1);
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

export function hexToRgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Ajusta a luminosidade da cor do balão para que o texto do badge tenha alto contraste
 * tanto no tema claro (escurecendo a cor) quanto no tema escuro (clareando a cor).
 */
export function getReadableAccentText(hex: string, isDark = true): string {
  const { r, g, b } = hexToRgb(hex);
  if (isDark) {
    const lighten = (c: number) => Math.round(c + (255 - c) * 0.55);
    return `rgb(${lighten(r)}, ${lighten(g)}, ${lighten(b)})`;
  }
  const darken = (c: number) => Math.round(c * 0.45);
  return `rgb(${darken(r)}, ${darken(g)}, ${darken(b)})`;
}

export function splitResolutionNotes(raw?: string | null): {
  userNotes: string;
  aiTips: string;
  linkedGoalId: string | null;
} {
  let text = raw ?? "";
  let linkedGoalId: string | null = null;
  const goalMatch = text.match(GOAL_LINK_REGEX);
  if (goalMatch) {
    linkedGoalId = goalMatch[1];
    text = text.replace(GOAL_LINK_REGEX, "").trimEnd();
  }

  const idx = text.indexOf(AI_TIPS_MARKER);
  if (idx === -1) {
    return { userNotes: text, aiTips: "", linkedGoalId };
  }
  return {
    userNotes: text.slice(0, idx).trimEnd(),
    aiTips: text.slice(idx + AI_TIPS_MARKER.length).trim(),
    linkedGoalId,
  };
}

export function combineResolutionNotes(
  userNotes: string,
  aiTips: string,
  linkedGoalId?: string | null
): string {
  const cleanUser = userNotes.trim();
  const cleanTips = aiTips.trim();
  let combined = "";
  if (!cleanTips) {
    combined = cleanUser;
  } else if (!cleanUser) {
    combined = `${AI_TIPS_MARKER}${cleanTips}`;
  } else {
    combined = `${cleanUser}${AI_TIPS_MARKER}${cleanTips}`;
  }
  if (linkedGoalId) {
    const tag = `<!--ciro-goal:${linkedGoalId}-->`;
    combined = combined ? `${combined}\n${tag}` : tag;
  }
  return combined;
}
