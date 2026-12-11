import type {
  BillPayment,
  CardInvoice,
  CreditCard,
  RoutineBlock,
  RoutineBlockLog,
  RoutineColorVariant,
  RoutineDayOfWeek,
  Subscription,
  TaskItem,
} from "@/types/domain";
import { isRoutineBlockActiveOnDate } from "@/lib/recurrence";

export interface RoutineDayMeta {
  day: RoutineDayOfWeek;
  short: string;
  full: string;
}

export const ROUTINE_DAYS: RoutineDayMeta[] = [
  { day: 0, short: "Dom", full: "Domingo" },
  { day: 1, short: "Seg", full: "Segunda-feira" },
  { day: 2, short: "Ter", full: "Terça-feira" },
  { day: 3, short: "Qua", full: "Quarta-feira" },
  { day: 4, short: "Qui", full: "Quinta-feira" },
  { day: 5, short: "Sex", full: "Sexta-feira" },
  { day: 6, short: "Sáb", full: "Sábado" },
];

export const ROUTINE_COLOR_VARIANTS: RoutineColorVariant[] = [
  "peach",
  "sage",
  "slate",
  "amber",
  "lavender",
  "neutral",
];

export interface RoutineColorMeta {
  id: RoutineColorVariant;
  label: string;
  bgVar: string;
  barVar: string;
  borderVar: string;
  inkVar: string;
}

export const ROUTINE_COLOR_META: Record<RoutineColorVariant, RoutineColorMeta> = {
  peach: {
    id: "peach",
    label: "Pêssego",
    bgVar: "var(--routine-peach-bg)",
    barVar: "var(--routine-peach-bar)",
    borderVar: "var(--routine-peach-border)",
    inkVar: "var(--routine-peach-ink)",
  },
  sage: {
    id: "sage",
    label: "Sálvia",
    bgVar: "var(--routine-sage-bg)",
    barVar: "var(--routine-sage-bar)",
    borderVar: "var(--routine-sage-border)",
    inkVar: "var(--routine-sage-ink)",
  },
  slate: {
    id: "slate",
    label: "Azul",
    bgVar: "var(--routine-slate-bg)",
    barVar: "var(--routine-slate-bar)",
    borderVar: "var(--routine-slate-border)",
    inkVar: "var(--routine-slate-ink)",
  },
  amber: {
    id: "amber",
    label: "Âmbar",
    bgVar: "var(--routine-amber-bg)",
    barVar: "var(--routine-amber-bar)",
    borderVar: "var(--routine-amber-border)",
    inkVar: "var(--routine-amber-ink)",
  },
  lavender: {
    id: "lavender",
    label: "Lavanda",
    bgVar: "var(--routine-lavender-bg)",
    barVar: "var(--routine-lavender-bar)",
    borderVar: "var(--routine-lavender-border)",
    inkVar: "var(--routine-lavender-ink)",
  },
  neutral: {
    id: "neutral",
    label: "Neutro",
    bgVar: "var(--routine-neutral-bg)",
    barVar: "var(--routine-neutral-bar)",
    borderVar: "var(--routine-neutral-border)",
    inkVar: "var(--routine-neutral-ink)",
  },
};

export function isValidRoutineColor(value: unknown): value is RoutineColorVariant {
  return (
    typeof value === "string" &&
    ROUTINE_COLOR_VARIANTS.includes(value as RoutineColorVariant)
  );
}

export function isValidRoutineDay(value: unknown): value is RoutineDayOfWeek {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 6
  );
}

export function normalizeTimeHHMM(value: string): string {
  const match = String(value ?? "").trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return "09:00";
  const h = Math.min(23, Math.max(0, Number(match[1])));
  const m = Math.min(59, Math.max(0, Number(match[2])));
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function isValidTimeHHMM(value: string): boolean {
  const match = String(value ?? "").trim().match(/^(\d{2}):(\d{2})(?::\d{2})?$/);
  if (!match) return false;
  const h = Number(match[1]);
  const m = Number(match[2]);
  return h >= 0 && h <= 23 && m >= 0 && m <= 59;
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = normalizeTimeHHMM(hhmm).split(":").map(Number);
  return h * 60 + m;
}

export function minutesToTime(totalMinutes: number): string {
  const clamped = Math.min(23 * 60 + 59, Math.max(0, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function formatDurationLabel(startTime: string, endTime: string): string {
  const diff = Math.max(0, timeToMinutes(endTime) - timeToMinutes(startTime));
  const hours = Math.floor(diff / 60);
  const mins = diff % 60;
  if (hours > 0 && mins > 0) return `${hours}h ${mins}min`;
  if (hours > 0) return `${hours}h`;
  return `${mins}min`;
}

export interface SaoPauloNowInfo {
  dateKey: string; // YYYY-MM-DD
  dayOfWeek: RoutineDayOfWeek;
  currentMinutes: number;
  currentTimeLabel: string; // HH:MM
}

export function getSaoPauloNowInfo(now: Date = new Date()): SaoPauloNowInfo {
  const dateKey = now.toLocaleDateString("en-CA", {
    timeZone: "America/Sao_Paulo",
  });
  const [y, m, d] = dateKey.split("-").map(Number);
  const dayOfWeek = new Date(Date.UTC(y, m - 1, d)).getUTCDay() as RoutineDayOfWeek;

  const timeParts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const hour = Number(timeParts.find((p) => p.type === "hour")?.value ?? "0");
  const minute = Number(timeParts.find((p) => p.type === "minute")?.value ?? "0");
  const safeHour = hour === 24 ? 0 : hour;

  return {
    dateKey,
    dayOfWeek,
    currentMinutes: safeHour * 60 + minute,
    currentTimeLabel: `${String(safeHour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
  };
}

/**
 * Calcula a data YYYY-MM-DD correspondente ao dayOfWeek dentro da semana atual
 * (Domingo a Sabado) no fuso America/Sao_Paulo.
 */
export function getDateKeyForDayInCurrentWeek(
  targetDay: RoutineDayOfWeek,
  now: Date = new Date()
): string {
  const info = getSaoPauloNowInfo(now);
  const [y, m, d] = info.dateKey.split("-").map(Number);
  const delta = targetDay - info.dayOfWeek;
  const target = new Date(Date.UTC(y, m - 1, d + delta));
  return target.toISOString().slice(0, 10);
}

export function formatShortDateBR(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!y || !m || !d) return dateKey;
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return dt.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "short",
    timeZone: "UTC",
  });
}

export interface RoutineConflict {
  block: RoutineBlock;
  dayShort: string;
}

export function findRoutineConflicts(
  blocks: RoutineBlock[],
  daysOfWeek: RoutineDayOfWeek[],
  startTime: string,
  endTime: string,
  excludeBlockId?: string | null
): RoutineConflict[] {
  const startMin = timeToMinutes(startTime);
  const endMin = timeToMinutes(endTime);
  if (endMin <= startMin) return [];
  const daySet = new Set(daysOfWeek);

  return blocks
    .filter((b) => {
      if (excludeBlockId && b.id === excludeBlockId) return false;
      const blockDays =
        b.recurrenceFrequency === "daily"
          ? [0, 1, 2, 3, 4, 5, 6]
          : b.recurrenceWeekdays && b.recurrenceWeekdays.length > 0
            ? b.recurrenceWeekdays
            : [b.dayOfWeek];
      if (!blockDays.some((d) => daySet.has(d as RoutineDayOfWeek))) return false;
      const bStart = timeToMinutes(b.startTime);
      const bEnd = timeToMinutes(b.endTime);
      return bStart < endMin && startMin < bEnd;
    })
    .sort((a, b) => {
      if (a.dayOfWeek !== b.dayOfWeek) return a.dayOfWeek - b.dayOfWeek;
      return timeToMinutes(a.startTime) - timeToMinutes(b.startTime);
    })
    .map((block) => ({
      block,
      dayShort: ROUTINE_DAYS[block.dayOfWeek]?.short ?? "",
    }));
}

export interface RoutineClusterSegment {
  type: "cluster";
  id: string;
  startMin: number;
  endMin: number;
  startTime: string;
  endTime: string;
  /** Cada coluna contem blocos empilhados cronologicamente que nao se sobrepoem entre si */
  columns: RoutineBlock[][];
}

export interface RoutineGapSegment {
  type: "gap";
  id: string;
  startMin: number;
  endMin: number;
  startTime: string;
  endTime: string;
  durationMin: number;
}

export type RoutineTimelineSegment = RoutineClusterSegment | RoutineGapSegment;

/**
 * Organiza os blocos de um dia em segmentos cronologicos:
 * - Blocos isolados viram cluster de 1 coluna (100% de largura).
 * - Blocos com horarios sobrepostos entram no mesmo cluster, distribuidos em
 *   colunas lado a lado de largura igual (estilo Apple Calendar).
 * - Intervalos livres entre clusters aparecem como segmentos clicaveis (+).
 */
export function buildDayTimelineSegments(
  dayBlocks: RoutineBlock[]
): RoutineTimelineSegment[] {
  if (dayBlocks.length === 0) return [];

  const sorted = [...dayBlocks].sort((a, b) => {
    const startDiff = timeToMinutes(a.startTime) - timeToMinutes(b.startTime);
    if (startDiff !== 0) return startDiff;
    const endDiff = timeToMinutes(b.endTime) - timeToMinutes(a.endTime);
    if (endDiff !== 0) return endDiff;
    return a.title.localeCompare(b.title, "pt-BR");
  });

  // 1. Agrupa blocos conectados por sobreposicao em clusters
  const rawClusters: Array<{
    startMin: number;
    endMin: number;
    blocks: RoutineBlock[];
  }> = [];

  for (const block of sorted) {
    const bStart = timeToMinutes(block.startTime);
    const bEnd = timeToMinutes(block.endTime);
    const last = rawClusters[rawClusters.length - 1];
    if (!last || bStart >= last.endMin) {
      rawClusters.push({
        startMin: bStart,
        endMin: bEnd,
        blocks: [block],
      });
    } else {
      last.blocks.push(block);
      if (bEnd > last.endMin) {
        last.endMin = bEnd;
      }
    }
  }

  // 2. Para cada cluster, distribui em colunas sem sobreposicao interna e intercala gaps livres
  const segments: RoutineTimelineSegment[] = [];

  for (let i = 0; i < rawClusters.length; i++) {
    const cluster = rawClusters[i];

    if (i > 0) {
      const prev = rawClusters[i - 1];
      if (cluster.startMin > prev.endMin) {
        segments.push({
          type: "gap",
          id: `gap-${prev.endMin}-${cluster.startMin}`,
          startMin: prev.endMin,
          endMin: cluster.startMin,
          startTime: minutesToTime(prev.endMin),
          endTime: minutesToTime(cluster.startMin),
          durationMin: cluster.startMin - prev.endMin,
        });
      }
    }

    const columns: RoutineBlock[][] = [];
    const columnEndMins: number[] = [];

    for (const block of cluster.blocks) {
      const bStart = timeToMinutes(block.startTime);
      const bEnd = timeToMinutes(block.endTime);

      let placedCol = -1;
      for (let c = 0; c < columnEndMins.length; c++) {
        if (columnEndMins[c] <= bStart) {
          placedCol = c;
          break;
        }
      }

      if (placedCol === -1) {
        columns.push([block]);
        columnEndMins.push(bEnd);
      } else {
        columns[placedCol].push(block);
        columnEndMins[placedCol] = bEnd;
      }
    }

    segments.push({
      type: "cluster",
      id: `cluster-${cluster.blocks.map((b) => b.id).join("-")}`,
      startMin: cluster.startMin,
      endMin: cluster.endMin,
      startTime: minutesToTime(cluster.startMin),
      endTime: minutesToTime(cluster.endMin),
      columns,
    });
  }

  return segments;
}

// =============================================================================
// AUXILIARES DE ROTINA EM ANDAMENTO, ALERTAS FINANCEIROS E ADERENCIA SEMANAL
// =============================================================================

export function formatCountdownMinutes(minutesUntil: number): string {
  const safe = Math.max(0, Math.round(minutesUntil));
  if (safe <= 1) return "começa em instantes";
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hours > 0 && mins > 0) return `em ${hours}h ${mins}min`;
  if (hours > 0) return `em ${hours}h`;
  return `em ${mins} min`;
}

export interface NowAndNextRoutineInfo {
  currentBlocks: RoutineBlock[];
  nextBlocks: RoutineBlock[];
  minutesUntilNext: number | null;
  todayBlocks: RoutineBlock[];
}

export function getNowAndNextRoutineBlocks(
  allBlocks: RoutineBlock[],
  nowInfo: SaoPauloNowInfo
): NowAndNextRoutineInfo {
  const todayBlocks = allBlocks
    .filter((b) => isRoutineBlockActiveOnDate(b, nowInfo.dateKey))
    .sort((a, b) => {
      const diff = timeToMinutes(a.startTime) - timeToMinutes(b.startTime);
      if (diff !== 0) return diff;
      return a.title.localeCompare(b.title, "pt-BR");
    });

  const currentBlocks = todayBlocks.filter((b) => {
    const start = timeToMinutes(b.startTime);
    const end = timeToMinutes(b.endTime);
    return nowInfo.currentMinutes >= start && nowInfo.currentMinutes < end;
  });

  const upcoming = todayBlocks.filter(
    (b) => timeToMinutes(b.startTime) > nowInfo.currentMinutes
  );

  let nextBlocks: RoutineBlock[] = [];
  let minutesUntilNext: number | null = null;
  if (upcoming.length > 0) {
    const nextStart = timeToMinutes(upcoming[0].startTime);
    nextBlocks = upcoming.filter((b) => timeToMinutes(b.startTime) === nextStart);
    minutesUntilNext = Math.max(0, nextStart - nowInfo.currentMinutes);
  }

  return {
    currentBlocks,
    nextBlocks,
    minutesUntilNext,
    todayBlocks,
  };
}

export interface PassiveFinanceAlert {
  id: string;
  kind: "bill" | "card" | "task";
  title: string;
  amount?: number;
  label: string;
}

const FINANCE_TASK_REGEX =
  /\b(pagar|boleto|fatura|conta|aluguel|pix|imposto|cartao|parcela|financa|banco|ipva|iptu|energia|luz|agua|internet|condominio|seguro|mensalidade|cobranca|transferir)\b/;

function normalizeSearchText(str: string): string {
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function clampDayForMonth(day: number, year: number, month1Based: number): number {
  const lastDay = new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
  return Math.min(Math.max(1, day), lastDay);
}

export function getPassiveFinanceAlertsForDate(params: {
  dateKey: string;
  subscriptions: Subscription[];
  billPayments: BillPayment[];
  creditCards: CreditCard[];
  cardInvoices: CardInvoice[];
  tasks: TaskItem[];
}): PassiveFinanceAlert[] {
  const [y, m, d] = params.dateKey.split("-").map(Number);
  if (!y || !m || !d) return [];
  const monthKey = params.dateKey.slice(0, 7);

  const alerts: PassiveFinanceAlert[] = [];

  const paidSubIds = new Set(
    params.billPayments
      .filter((bp) => bp.monthKey === monthKey && bp.paid)
      .map((bp) => bp.subscriptionId)
  );

  for (const sub of params.subscriptions) {
    if (!sub.active) continue;
    if (sub.kind === "budget") continue;
    if (paidSubIds.has(sub.id)) continue;
    const dueDay = clampDayForMonth(sub.billingDay, y, m);
    if (dueDay === d) {
      alerts.push({
        id: `bill-${sub.id}`,
        kind: "bill",
        title: sub.name,
        amount: sub.amount,
        label: sub.name,
      });
    }
  }

  const invoiceByCard = new Map(
    params.cardInvoices
      .filter((inv) => inv.monthKey === monthKey)
      .map((inv) => [inv.cardId, inv])
  );

  for (const card of params.creditCards) {
    const dueDay = clampDayForMonth(card.dueDay, y, m);
    if (dueDay !== d) continue;
    const invoice = invoiceByCard.get(card.id);
    if (!invoice || invoice.paid || invoice.amount <= 0) continue;
    alerts.push({
      id: `card-${card.id}`,
      kind: "card",
      title: `Fatura ${card.name}`,
      amount: Math.max(0, invoice.amount - (invoice.paidAmount ?? 0)),
      label: `Fatura ${card.name}`,
    });
  }

  for (const task of params.tasks) {
    if (task.status === "done") continue;
    if (task.dueDate !== params.dateKey) continue;
    const norm = normalizeSearchText(`${task.title} ${task.description}`);
    if (FINANCE_TASK_REGEX.test(norm)) {
      alerts.push({
        id: `task-${task.id}`,
        kind: "task",
        title: task.title,
        label: task.title,
      });
    }
  }

  return alerts;
}

export type RoutineShiftKey = "morning" | "afternoon" | "evening";

export interface RoutineAdherenceBucket {
  key: string;
  label: string;
  shortLabel: string;
  planned: number;
  completed: number;
  missed: number;
  rate: number; // 0-100
}

export interface WeeklyRoutineAdherence {
  totalPlanned: number;
  totalCompleted: number;
  adherencePct: number;
  daysBreakdown: Array<{
    dateKey: string;
    dayOfWeek: RoutineDayOfWeek;
    dayShort: string;
    dayFull: string;
    planned: number;
    completed: number;
    rate: number;
  }>;
  shiftsBreakdown: RoutineAdherenceBucket[];
  bestDay: RoutineAdherenceBucket | null;
  worstDay: RoutineAdherenceBucket | null;
  bestShift: RoutineAdherenceBucket | null;
  worstShift: RoutineAdherenceBucket | null;
}

const SHIFT_META: Record<RoutineShiftKey, { label: string; shortLabel: string }> = {
  morning: { label: "Manhã", shortLabel: "Manhã" },
  afternoon: { label: "Tarde", shortLabel: "Tarde" },
  evening: { label: "Noite", shortLabel: "Noite" },
};

export function getShiftForTime(startTime: string): RoutineShiftKey {
  const mins = timeToMinutes(startTime);
  if (mins < 12 * 60) return "morning";
  if (mins < 18 * 60) return "afternoon";
  return "evening";
}

export function computeWeeklyRoutineAdherence(
  blocks: RoutineBlock[],
  logs: RoutineBlockLog[],
  now: Date = new Date()
): WeeklyRoutineAdherence {
  const info = getSaoPauloNowInfo(now);
  const [y, m, d] = info.dateKey.split("-").map(Number);

  const completedSet = new Set(
    logs.filter((l) => l.completed).map((l) => `${l.blockId}::${l.date}`)
  );

  const shiftStats: Record<RoutineShiftKey, { planned: number; completed: number }> = {
    morning: { planned: 0, completed: 0 },
    afternoon: { planned: 0, completed: 0 },
    evening: { planned: 0, completed: 0 },
  };

  const daysBreakdown: WeeklyRoutineAdherence["daysBreakdown"] = [];
  let totalPlanned = 0;
  let totalCompleted = 0;

  // Ultimos 7 dias (do mais antigo ao dia atual)
  for (let offset = -6; offset <= 0; offset++) {
    const dt = new Date(Date.UTC(y, m - 1, d + offset));
    const dateKey = dt.toISOString().slice(0, 10);
    const dayOfWeek = dt.getUTCDay() as RoutineDayOfWeek;
    const dayMeta = ROUTINE_DAYS[dayOfWeek];
    const dayBlocks = blocks.filter((b) =>
      isRoutineBlockActiveOnDate(b, dateKey)
    );

    let dayCompleted = 0;
    for (const block of dayBlocks) {
      const done = completedSet.has(`${block.id}::${dateKey}`);
      const shift = getShiftForTime(block.startTime);
      shiftStats[shift].planned += 1;
      if (done) {
        dayCompleted += 1;
        shiftStats[shift].completed += 1;
      }
    }

    const dayPlanned = dayBlocks.length;
    totalPlanned += dayPlanned;
    totalCompleted += dayCompleted;

    daysBreakdown.push({
      dateKey,
      dayOfWeek,
      dayShort: dayMeta.short,
      dayFull: dayMeta.full,
      planned: dayPlanned,
      completed: dayCompleted,
      rate: dayPlanned > 0 ? Math.round((dayCompleted / dayPlanned) * 100) : 0,
    });
  }

  const dayBuckets: RoutineAdherenceBucket[] = daysBreakdown
    .filter((item) => item.planned > 0)
    .map((item) => ({
      key: String(item.dayOfWeek),
      label: item.dayFull,
      shortLabel: item.dayShort,
      planned: item.planned,
      completed: item.completed,
      missed: item.planned - item.completed,
      rate: item.rate,
    }));

  const shiftsBreakdown: RoutineAdherenceBucket[] = (
    ["morning", "afternoon", "evening"] as RoutineShiftKey[]
  )
    .map((key) => {
      const st = shiftStats[key];
      const missed = st.planned - st.completed;
      return {
        key,
        label: SHIFT_META[key].label,
        shortLabel: SHIFT_META[key].shortLabel,
        planned: st.planned,
        completed: st.completed,
        missed,
        rate: st.planned > 0 ? Math.round((st.completed / st.planned) * 100) : 0,
      };
    })
    .filter((s) => s.planned > 0);

  const pickBest = (list: RoutineAdherenceBucket[]): RoutineAdherenceBucket | null => {
    if (list.length === 0) return null;
    return [...list].sort((a, b) => {
      if (b.rate !== a.rate) return b.rate - a.rate;
      return b.completed - a.completed;
    })[0];
  };

  const pickWorst = (list: RoutineAdherenceBucket[]): RoutineAdherenceBucket | null => {
    const withMisses = list.filter((x) => x.missed > 0);
    if (withMisses.length === 0) return null;
    return [...withMisses].sort((a, b) => {
      if (a.rate !== b.rate) return a.rate - b.rate;
      return b.missed - a.missed;
    })[0];
  };

  const adherencePct =
    totalPlanned > 0 ? Math.round((totalCompleted / totalPlanned) * 100) : 0;

  return {
    totalPlanned,
    totalCompleted,
    adherencePct,
    daysBreakdown,
    shiftsBreakdown,
    bestDay: pickBest(dayBuckets),
    worstDay: pickWorst(dayBuckets),
    bestShift: pickBest(shiftsBreakdown),
    worstShift: pickWorst(shiftsBreakdown),
  };
}
