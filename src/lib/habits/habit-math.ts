import type {
  Habit,
  HabitDailyLog,
  HabitFrequencyType,
  HabitLog,
  HabitLogStatus,
  HabitWithStats,
} from "@/types/domain";

export interface HabitColorOption {
  id: string;
  name: string;
  hex: string;
}

export const HABIT_COLORS: HabitColorOption[] = [
  { id: "terracotta", name: "Terracota", hex: "#E2A068" },
  { id: "sage", name: "Verde Sálvia", hex: "#4ADE80" },
  { id: "amber", name: "Âmbar", hex: "#FBBF24" },
  { id: "blue", name: "Azul", hex: "#60A5FA" },
  { id: "purple", name: "Roxo", hex: "#C084FC" },
];

const LEGACY_COLOR_MAP: Record<string, string> = {
  terracotta: "#E2A068",
  emerald: "#4ADE80",
  sage: "#4ADE80",
  amber: "#FBBF24",
  sky: "#60A5FA",
  blue: "#60A5FA",
  violet: "#C084FC",
  purple: "#C084FC",
  rose: "#E2A068",
};

export function resolveHabitColorHex(color?: string | null): string {
  if (!color) return HABIT_COLORS[0].hex;
  const trimmed = color.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed;
  return LEGACY_COLOR_MAP[trimmed.toLowerCase()] ?? HABIT_COLORS[0].hex;
}

export interface HabitUnitOption {
  id: string;
  label: string;
  defaultTarget: number;
  defaultStep: number;
}

export const HABIT_UNIT_OPTIONS: HabitUnitOption[] = [
  { id: "ml", label: "ml (Mililitros)", defaultTarget: 2500, defaultStep: 250 },
  { id: "L", label: "L (Litros)", defaultTarget: 2.5, defaultStep: 0.5 },
  { id: "min", label: "min (Minutos)", defaultTarget: 60, defaultStep: 15 },
  { id: "h", label: "h (Horas)", defaultTarget: 1.5, defaultStep: 0.5 },
  { id: "págs", label: "págs (Páginas)", defaultTarget: 20, defaultStep: 5 },
  { id: "outro", label: "Outro", defaultTarget: 10, defaultStep: 1 },
];

export const WEEKDAY_SHORT_PT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export function normalizeUnitAlias(raw?: string | null): string {
  const s = (raw ?? "").trim();
  if (!s) return "";
  const lower = s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (lower === "ml" || lower === "mililitro" || lower === "mililitros") return "ml";
  if (lower === "l" || lower === "lt" || lower === "litro" || lower === "litros") return "L";
  if (lower === "min" || lower === "mins" || lower === "minuto" || lower === "minutos") return "min";
  if (lower === "h" || lower === "hr" || lower === "hrs" || lower === "hora" || lower === "horas") return "h";
  if (lower === "pag" || lower === "pags" || lower === "pagina" || lower === "paginas" || lower === "pg") {
    return "págs";
  }
  return s;
}

export function getCompatibleUnits(baseUnit?: string | null): string[] {
  const normalized = normalizeUnitAlias(baseUnit);
  if (!normalized) return ["un"];
  if (normalized === "ml" || normalized === "L") return ["ml", "L"];
  if (normalized === "min" || normalized === "h") return ["min", "h"];
  return [normalized];
}

export function convertHabitUnit(
  value: number,
  fromUnitRaw?: string | null,
  toUnitRaw?: string | null
): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  const fromUnit = normalizeUnitAlias(fromUnitRaw);
  const toUnit = normalizeUnitAlias(toUnitRaw);
  if (!fromUnit || !toUnit || fromUnit === toUnit) {
    return Number(numeric.toFixed(2));
  }
  if (fromUnit === "L" && toUnit === "ml") {
    return Number((numeric * 1000).toFixed(2));
  }
  if (fromUnit === "ml" && toUnit === "L") {
    return Number((numeric / 1000).toFixed(2));
  }
  if (fromUnit === "h" && toUnit === "min") {
    return Number((numeric * 60).toFixed(2));
  }
  if (fromUnit === "min" && toUnit === "h") {
    return Number((numeric / 60).toFixed(2));
  }
  return Number(numeric.toFixed(2));
}

export function formatHabitNumber(val: number): string {
  const safe = Number.isFinite(val) ? val : 0;
  if (Number.isInteger(safe)) return String(safe);
  return parseFloat(safe.toFixed(2)).toString().replace(".", ",");
}

export function formatFrequencyLabel(habit: {
  frequencyType?: HabitFrequencyType;
  frequencyDays?: number[];
  weeklyTarget?: number;
  frequency?: "daily" | "weekly";
}): string {
  const freqType: HabitFrequencyType =
    habit.frequencyType ?? (habit.frequency === "weekly" ? "weekly" : "daily");

  if (freqType === "daily") return "Diário";
  if (freqType === "weekly") {
    const count = Math.min(6, Math.max(1, Math.round(habit.weeklyTarget ?? 3)));
    return `${count}x / semana`;
  }

  const days = Array.from(new Set(habit.frequencyDays ?? [1, 2, 3, 4, 5]))
    .filter((d) => d >= 0 && d <= 6)
    .sort((a, b) => a - b);

  if (days.length === 7) return "Diário";
  if (days.length === 5 && days.join(",") === "1,2,3,4,5") return "Seg-Sex";
  if (days.length === 2 && days.join(",") === "0,6") return "Sáb-Dom";
  if (days.length <= 3 && days.length > 0) {
    return days.map((d) => WEEKDAY_SHORT_PT[d]).join(", ");
  }
  return `${days.length} dias/sem`;
}

export function shiftDateKeyUTC(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function weekdayFromDateKey(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function isHabitScheduledForDate(
  habit: Pick<Habit, "frequencyType" | "frequencyDays" | "frequency">,
  dateKey: string
): boolean {
  const freqType =
    habit.frequencyType ?? (habit.frequency === "weekly" ? "weekly" : "daily");
  if (freqType !== "days") return true;
  const days = habit.frequencyDays ?? [1, 2, 3, 4, 5];
  if (days.length === 0) return true;
  return days.includes(weekdayFromDateKey(dateKey));
}

export function buildDateRangeKeys(endDateKey: string, totalDays: number): string[] {
  const out: string[] = [];
  for (let offset = totalDays - 1; offset >= 0; offset -= 1) {
    out.push(shiftDateKeyUTC(endDateKey, -offset));
  }
  return out;
}

export function resolveLogStatusForQuant(
  value: number,
  targetValue: number
): HabitLogStatus | null {
  const safeVal = Math.max(0, Number(value) || 0);
  const safeTarget = Math.max(0.01, Number(targetValue) || 1);
  if (safeVal <= 0) return null;
  if (safeVal >= safeTarget - 0.0001) return "done";
  return "partial";
}

export function computeHabitWithStats(
  habit: Habit,
  logs: HabitLog[],
  todayKey: string
): HabitWithStats {
  const goalType = habit.goalType ?? "check";
  const targetValue = Math.max(0.01, Number(habit.targetValue ?? 1));
  const stepValue = Math.max(0.01, Number(habit.stepValue ?? 1));
  const frequencyType: HabitFrequencyType =
    habit.frequencyType ?? (habit.frequency === "weekly" ? "weekly" : "daily");
  const frequencyDays =
    Array.isArray(habit.frequencyDays) && habit.frequencyDays.length > 0
      ? habit.frequencyDays
      : [1, 2, 3, 4, 5];
  const weeklyTarget = Math.min(6, Math.max(1, Number(habit.weeklyTarget ?? 3)));
  const showOnNow = habit.showOnNow !== false;
  const unit = normalizeUnitAlias(habit.unit ?? "");

  const dailyLogs: Record<string, HabitDailyLog> = {};
  for (const log of logs) {
    if (log.habitId !== habit.id) continue;
    const rawVal = Number(log.progressValue ?? 1);
    let status: HabitLogStatus = log.status ?? "done";
    if (status !== "excused" && goalType === "quant") {
      status = rawVal >= targetValue - 0.0001 ? "done" : rawVal > 0 ? "partial" : "done";
    }
    dailyLogs[log.completedDate] = {
      status,
      value: rawVal,
    };
  }

  const completedDates = Object.entries(dailyLogs)
    .filter(([, entry]) => entry.status === "done")
    .map(([dk]) => dk)
    .sort();

  const excusedDates = Object.entries(dailyLogs)
    .filter(([, entry]) => entry.status === "excused")
    .map(([dk]) => dk)
    .sort();

  const todayEntry = dailyLogs[todayKey];
  const todayProgress = todayEntry ? todayEntry.value : 0;
  const todayStatus: "pending" | "partial" | "done" | "excused" = todayEntry
    ? todayEntry.status
    : "pending";
  const completedToday = todayStatus === "done";

  // Streak atual: caminha para trás; "done" incrementa, "excused" e dias fora da agenda preservam sem quebrar
  let streak = 0;
  let cursor =
    todayEntry && (todayEntry.status === "done" || todayEntry.status === "excused")
      ? todayKey
      : shiftDateKeyUTC(todayKey, -1);

  for (let steps = 0; steps < 730; steps += 1) {
    const entry = dailyLogs[cursor];
    if (entry?.status === "done") {
      streak += 1;
    } else if (entry?.status === "excused") {
      // Folga justificada preserva o streak sem zerar
    } else if (!isHabitScheduledForDate({ frequencyType, frequencyDays, frequency: habit.frequency }, cursor)) {
      // Dia não programado para frequência "days" não quebra o streak
    } else {
      break;
    }
    cursor = shiftDateKeyUTC(cursor, -1);
  }

  // Recorde (bestStreak): varre cronologicamente do log mais antigo até hoje
  const allLoggedDates = Object.keys(dailyLogs).sort();
  let bestStreak = streak;
  if (allLoggedDates.length > 0) {
    const startKey = allLoggedDates[0] < shiftDateKeyUTC(todayKey, -365)
      ? shiftDateKeyUTC(todayKey, -365)
      : allLoggedDates[0];
    let run = 0;
    let scan = startKey;
    for (let guard = 0; guard < 740 && scan <= todayKey; guard += 1) {
      const entry = dailyLogs[scan];
      if (entry?.status === "done") {
        run += 1;
        if (run > bestStreak) bestStreak = run;
      } else if (entry?.status === "excused") {
        // preserva
      } else if (!isHabitScheduledForDate({ frequencyType, frequencyDays, frequency: habit.frequency }, scan)) {
        // preserva
      } else {
        run = 0;
      }
      scan = shiftDateKeyUTC(scan, 1);
    }
  }

  // Adesão dos últimos 30 dias
  const last30 = buildDateRangeKeys(todayKey, 30);
  let scheduled30 = 0;
  let ok30 = 0;
  for (const dk of last30) {
    const entry = dailyLogs[dk];
    const scheduled = isHabitScheduledForDate(
      { frequencyType, frequencyDays, frequency: habit.frequency },
      dk
    );
    if (!scheduled && !entry) continue;
    scheduled30 += 1;
    if (entry?.status === "done" || entry?.status === "excused") {
      ok30 += 1;
    }
  }
  const adherence30dPct =
    scheduled30 > 0 ? Math.round((ok30 / scheduled30) * 100) : 0;

  const currentMonthKey = todayKey.slice(0, 7);
  const excusedThisMonthCount = excusedDates.filter((dk) =>
    dk.startsWith(currentMonthKey)
  ).length;

  return {
    ...habit,
    frequencyType,
    frequencyDays,
    weeklyTarget,
    goalType,
    targetValue,
    stepValue,
    unit,
    showOnNow,
    streak,
    bestStreak,
    completedToday,
    todayProgress,
    todayStatus,
    completedDates,
    excusedDates,
    dailyLogs,
    adherence30dPct,
    excusedThisMonthCount,
  };
}
