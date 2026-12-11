import type {
  CalendarEvent,
  RecurrenceDurationUnit,
  RecurrenceEndType,
  RecurrenceFields,
  RecurrenceFrequency,
  RoutineBlock,
  RoutineDayOfWeek,
  TaskItem,
} from "@/types/domain";

const DAY_MS = 86_400_000;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const SHORT_WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export interface NormalizedRecurrenceRule {
  frequency: RecurrenceFrequency;
  interval: number;
  weekdays: RoutineDayOfWeek[];
  startDate: string | null;
  endType: RecurrenceEndType;
  endDate: string | null;
  maxOccurrences: number | null;
  durationValue: number | null;
  durationUnit: RecurrenceDurationUnit | null;
  excludedDates: string[];
}

export function isValidIsoDateKey(value: unknown): value is string {
  return typeof value === "string" && ISO_DATE_RE.test(value.trim());
}

export function parseDateKeyUTC(dateKey: string): Date {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

export function formatDateUTC(dt: Date): string {
  return dt.toISOString().slice(0, 10);
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return formatDateUTC(new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays)));
}

export function getWeekdayForDateKey(dateKey: string): RoutineDayOfWeek {
  return parseDateKeyUTC(dateKey).getUTCDay() as RoutineDayOfWeek;
}

export function diffDaysBetweenKeys(startKey: string, targetKey: string): number {
  const a = parseDateKeyUTC(startKey).getTime();
  const b = parseDateKeyUTC(targetKey).getTime();
  return Math.round((b - a) / DAY_MS);
}

function daysInMonthUTC(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

/**
 * Calcula a data final inclusiva para uma duracao (ex: 7 dias, 2 semanas, 3 meses, 1 ano)
 * a partir de startDate.
 */
export function computeDurationEndDate(
  startDate: string,
  value: number,
  unit: RecurrenceDurationUnit
): string {
  const safeVal = Math.max(1, Math.floor(value));
  const [y, m, d] = startDate.split("-").map(Number);

  if (unit === "days") {
    return shiftDateKey(startDate, safeVal - 1);
  }
  if (unit === "weeks") {
    return shiftDateKey(startDate, safeVal * 7 - 1);
  }
  if (unit === "months") {
    const totalMonths = (m - 1) + safeVal;
    const nextYear = y + Math.floor(totalMonths / 12);
    const nextMonth1 = (totalMonths % 12) + 1;
    const clampedDay = Math.min(d, daysInMonthUTC(nextYear, nextMonth1));
    const exclusiveEnd = formatDateUTC(
      new Date(Date.UTC(nextYear, nextMonth1 - 1, clampedDay))
    );
    return shiftDateKey(exclusiveEnd, -1);
  }

  // years
  const nextYear = y + safeVal;
  const clampedDay = Math.min(d, daysInMonthUTC(nextYear, m));
  const exclusiveEnd = formatDateUTC(
    new Date(Date.UTC(nextYear, m - 1, clampedDay))
  );
  return shiftDateKey(exclusiveEnd, -1);
}

export function normalizeRecurrenceFields(
  raw: Partial<RecurrenceFields>,
  fallbackStartDate?: string | null,
  defaultFrequency: RecurrenceFrequency = "none",
  fallbackWeekday?: RoutineDayOfWeek | null
): NormalizedRecurrenceRule {
  const validFreqs: RecurrenceFrequency[] = [
    "none",
    "daily",
    "weekly",
    "monthly",
    "yearly",
  ];
  const frequency: RecurrenceFrequency = validFreqs.includes(
    raw.recurrenceFrequency as RecurrenceFrequency
  )
    ? (raw.recurrenceFrequency as RecurrenceFrequency)
    : defaultFrequency;

  const interval = Math.min(
    365,
    Math.max(1, Math.floor(Number(raw.recurrenceInterval ?? 1) || 1))
  );

  const startDate = isValidIsoDateKey(raw.recurrenceStartDate)
    ? raw.recurrenceStartDate.trim()
    : isValidIsoDateKey(fallbackStartDate)
      ? fallbackStartDate.trim()
      : null;

  let weekdays: RoutineDayOfWeek[] = [];
  if (Array.isArray(raw.recurrenceWeekdays) && raw.recurrenceWeekdays.length > 0) {
    weekdays = Array.from(
      new Set(
        raw.recurrenceWeekdays
          .map((d) => Number(d))
          .filter((d): d is RoutineDayOfWeek => Number.isInteger(d) && d >= 0 && d <= 6)
      )
    ).sort((a, b) => a - b);
  } else if (fallbackWeekday !== undefined && fallbackWeekday !== null) {
    weekdays = [fallbackWeekday];
  } else if (startDate) {
    weekdays = [getWeekdayForDateKey(startDate)];
  }

  const validEndTypes: RecurrenceEndType[] = [
    "never",
    "until",
    "count",
    "duration",
  ];
  const endType: RecurrenceEndType = validEndTypes.includes(
    raw.recurrenceEndType as RecurrenceEndType
  )
    ? (raw.recurrenceEndType as RecurrenceEndType)
    : "never";

  const validUnits: RecurrenceDurationUnit[] = [
    "days",
    "weeks",
    "months",
    "years",
  ];
  const durationUnit: RecurrenceDurationUnit | null = validUnits.includes(
    raw.recurrenceDurationUnit as RecurrenceDurationUnit
  )
    ? (raw.recurrenceDurationUnit as RecurrenceDurationUnit)
    : null;
  const durationValue =
    raw.recurrenceDurationValue && Number(raw.recurrenceDurationValue) > 0
      ? Math.min(999, Math.floor(Number(raw.recurrenceDurationValue)))
      : null;

  const maxOccurrences =
    raw.recurrenceCount && Number(raw.recurrenceCount) > 0
      ? Math.min(1000, Math.floor(Number(raw.recurrenceCount)))
      : null;

  let endDate: string | null = isValidIsoDateKey(raw.recurrenceEndDate)
    ? raw.recurrenceEndDate.trim()
    : null;

  if (endType === "duration" && startDate && durationValue && durationUnit) {
    endDate = computeDurationEndDate(startDate, durationValue, durationUnit);
  } else if (endType === "never") {
    endDate = null;
  }

  const excludedDates = Array.isArray(raw.recurrenceExcludedDates)
    ? Array.from(
        new Set(
          raw.recurrenceExcludedDates
            .filter((d): d is string => isValidIsoDateKey(d))
            .map((d) => d.trim())
        )
      ).sort()
    : [];

  return {
    frequency,
    interval,
    weekdays,
    startDate,
    endType,
    endDate,
    maxOccurrences,
    durationValue,
    durationUnit,
    excludedDates,
  };
}

export function getRoutineBlockRule(block: RoutineBlock): NormalizedRecurrenceRule {
  return normalizeRecurrenceFields(
    block,
    block.recurrenceStartDate ?? null,
    "weekly",
    block.dayOfWeek
  );
}

export function getCalendarEventRule(
  event: CalendarEvent
): NormalizedRecurrenceRule {
  const defaultFreq: RecurrenceFrequency =
    event.kind === "birthday" ? "yearly" : "none";
  return normalizeRecurrenceFields(
    event,
    event.recurrenceStartDate ?? event.eventDate,
    defaultFreq,
    getWeekdayForDateKey(event.eventDate)
  );
}

export function getTaskRule(task: TaskItem): NormalizedRecurrenceRule {
  return normalizeRecurrenceFields(
    task,
    task.recurrenceStartDate ?? task.dueDate ?? null,
    "none",
    task.dueDate ? getWeekdayForDateKey(task.dueDate) : null
  );
}

export function isTaskRecurring(task: TaskItem): boolean {
  return Boolean(task.recurrenceFrequency && task.recurrenceFrequency !== "none");
}

export function isCalendarEventRecurring(event: CalendarEvent): boolean {
  if (event.kind === "birthday") {
    return event.recurrenceFrequency !== "none";
  }
  return Boolean(
    event.recurrenceFrequency && event.recurrenceFrequency !== "none"
  );
}

/**
 * Conta o indice 1-based da ocorrencia de targetDate dentro da regra
 * (retorna 0 se targetDate nao casar com a frequencia).
 */
function getOccurrenceOrdinal(
  rule: NormalizedRecurrenceRule,
  targetDate: string
): number {
  const start = rule.startDate;
  if (!start) {
    // Bloco legado sem startDate: apenas checa dia da semana (sem count)
    if (rule.frequency === "weekly") {
      const wd = getWeekdayForDateKey(targetDate);
      return rule.weekdays.includes(wd) ? 1 : 0;
    }
    return 1;
  }

  if (targetDate < start) return 0;

  if (rule.frequency === "none") {
    return targetDate === start ? 1 : 0;
  }

  if (rule.frequency === "daily") {
    const diff = diffDaysBetweenKeys(start, targetDate);
    if (diff < 0 || diff % rule.interval !== 0) return 0;
    return Math.floor(diff / rule.interval) + 1;
  }

  if (rule.frequency === "weekly") {
    const targetWd = getWeekdayForDateKey(targetDate);
    if (!rule.weekdays.includes(targetWd)) return 0;

    // Alinha as semanas ao Domingo (0) da semana de startDate
    const startWd = getWeekdayForDateKey(start);
    const weekStartOfStart = shiftDateKey(start, -startWd);
    const weekStartOfTarget = shiftDateKey(targetDate, -targetWd);
    const weekDiff = Math.round(
      diffDaysBetweenKeys(weekStartOfStart, weekStartOfTarget) / 7
    );
    if (weekDiff < 0 || weekDiff % rule.interval !== 0) return 0;

    // Conta ocorrencias na semana 0 (somente dias >= startWd)
    const firstWeekCount = rule.weekdays.filter((d) => d >= startWd).length;
    const perActiveWeek = rule.weekdays.length;
    const fullActiveWeeksBefore = Math.floor(weekDiff / rule.interval);

    if (fullActiveWeeksBefore === 0) {
      return rule.weekdays.filter((d) => d >= startWd && d <= targetWd).length;
    }

    const posInTargetWeek = rule.weekdays.filter((d) => d <= targetWd).length;
    return (
      firstWeekCount +
      (fullActiveWeeksBefore - 1) * perActiveWeek +
      posInTargetWeek
    );
  }

  const [sy, sm, sd] = start.split("-").map(Number);
  const [ty, tm, td] = targetDate.split("-").map(Number);

  if (rule.frequency === "monthly") {
    const monthDiff = (ty - sy) * 12 + (tm - sm);
    if (monthDiff < 0 || monthDiff % rule.interval !== 0) return 0;
    const expectedDay = Math.min(sd, daysInMonthUTC(ty, tm));
    if (td !== expectedDay) return 0;
    return Math.floor(monthDiff / rule.interval) + 1;
  }

  // yearly
  const yearDiff = ty - sy;
  if (yearDiff < 0 || yearDiff % rule.interval !== 0) return 0;
  if (tm !== sm) return 0;
  const expectedDay = Math.min(sd, daysInMonthUTC(ty, tm));
  if (td !== expectedDay) return 0;
  return Math.floor(yearDiff / rule.interval) + 1;
}

export function matchesRecurrenceOnDate(
  rule: NormalizedRecurrenceRule,
  targetDate: string
): boolean {
  if (!isValidIsoDateKey(targetDate)) return false;

  if (rule.excludedDates.includes(targetDate)) return false;
  if (rule.startDate && targetDate < rule.startDate) return false;
  if (rule.endDate && targetDate > rule.endDate) return false;

  const ordinal = getOccurrenceOrdinal(rule, targetDate);
  if (ordinal <= 0) return false;

  if (
    rule.endType === "count" &&
    rule.maxOccurrences &&
    rule.maxOccurrences > 0 &&
    ordinal > rule.maxOccurrences
  ) {
    return false;
  }

  return true;
}

export function isRoutineBlockActiveOnDate(
  block: RoutineBlock,
  dateKey: string
): boolean {
  const rule = getRoutineBlockRule(block);
  return matchesRecurrenceOnDate(rule, dateKey);
}

export function isCalendarEventActiveOnDate(
  event: CalendarEvent,
  dateKey: string
): boolean {
  if (!isValidIsoDateKey(dateKey)) return false;
  if (event.recurrenceExcludedDates?.includes(dateKey)) return false;

  if (event.kind === "birthday") {
    // Aniversario padrao: repete todo ano (mas respeita start/end/excluded se editado)
    if (event.recurrenceFrequency === "none") {
      return event.eventDate === dateKey;
    }
    const rule = getCalendarEventRule(event);
    // Aniversarios legados (sem recurrenceStartDate) repetem em qualquer ano no mesmo mes/dia
    if (!event.recurrenceStartDate) {
      if (rule.endDate && dateKey > rule.endDate) return false;
      const [, em, ed] = event.eventDate.split("-");
      const [ty, tm, td] = dateKey.split("-");
      if (tm !== em) return false;
      const expected = String(
        Math.min(Number(ed), daysInMonthUTC(Number(ty), Number(tm)))
      ).padStart(2, "0");
      return td === expected;
    }
    return matchesRecurrenceOnDate(rule, dateKey);
  }

  if (!event.recurrenceFrequency || event.recurrenceFrequency === "none") {
    return event.eventDate === dateKey;
  }

  return matchesRecurrenceOnDate(getCalendarEventRule(event), dateKey);
}

export function isTaskActiveOnDate(task: TaskItem, dateKey: string): boolean {
  if (!isValidIsoDateKey(dateKey)) return false;
  if (!isTaskRecurring(task)) {
    return task.dueDate === dateKey;
  }
  return matchesRecurrenceOnDate(getTaskRule(task), dateKey);
}

/**
 * Conta quantas ocorrencias validas existiram estritamente ANTES de cutoffDate.
 * Util ao ajustar recurrenceCount quando o usuario escolhe "Excluir anteriores".
 */
export function countOccurrencesBeforeDate(
  rule: NormalizedRecurrenceRule,
  cutoffDate: string
): number {
  if (!rule.startDate || cutoffDate <= rule.startDate) return 0;
  const prevDay = shiftDateKey(cutoffDate, -1);
  if (prevDay < rule.startDate) return 0;

  if (rule.frequency === "daily") {
    const diff = diffDaysBetweenKeys(rule.startDate, prevDay);
    return Math.floor(diff / rule.interval) + 1;
  }

  // Varredura segura limitada para weekly/monthly/yearly
  let count = 0;
  let cursor = rule.startDate;
  const maxSteps = 3650;
  for (let i = 0; i < maxSteps && cursor <= prevDay; i++) {
    if (getOccurrenceOrdinal(rule, cursor) > 0) {
      count += 1;
    }
    cursor = shiftDateKey(cursor, 1);
  }
  return count;
}

/**
 * Encontra a proxima data >= fromDateKey em que a regra ocorre (ou null).
 */
export function getNextOccurrenceOnOrAfter(
  rule: NormalizedRecurrenceRule,
  fromDateKey: string,
  maxSearchDays = 730
): string | null {
  if (rule.endDate && fromDateKey > rule.endDate) return null;
  let cursor =
    rule.startDate && rule.startDate > fromDateKey
      ? rule.startDate
      : fromDateKey;

  for (let i = 0; i <= maxSearchDays; i++) {
    if (rule.endDate && cursor > rule.endDate) return null;
    if (matchesRecurrenceOnDate(rule, cursor)) {
      return cursor;
    }
    cursor = shiftDateKey(cursor, 1);
  }
  return null;
}

export function formatRecurrenceSummary(
  raw: Partial<RecurrenceFields>,
  formatDateFn: (dateKey: string) => string,
  fallbackStartDate?: string | null,
  defaultFrequency: RecurrenceFrequency = "none",
  fallbackWeekday?: RoutineDayOfWeek | null
): string {
  const rule = normalizeRecurrenceFields(
    raw,
    fallbackStartDate,
    defaultFrequency,
    fallbackWeekday
  );

  if (rule.frequency === "none") return "Não se repete";

  let freqPart = "";
  if (rule.frequency === "daily") {
    freqPart =
      rule.interval === 1 ? "Todo dia" : `A cada ${rule.interval} dias`;
  } else if (rule.frequency === "weekly") {
    const daysLabel =
      rule.weekdays.length === 7
        ? "todos os dias"
        : rule.weekdays.map((d) => SHORT_WEEKDAYS[d]).join(", ");
    const base =
      rule.interval === 1 ? "Toda semana" : `A cada ${rule.interval} semanas`;
    freqPart = daysLabel ? `${base} (${daysLabel})` : base;
  } else if (rule.frequency === "monthly") {
    freqPart =
      rule.interval === 1 ? "Todo mês" : `A cada ${rule.interval} meses`;
  } else {
    freqPart =
      rule.interval === 1 ? "Todo ano" : `A cada ${rule.interval} anos`;
  }

  let endPart = "";
  if (rule.endType === "until" && rule.endDate) {
    endPart = `até ${formatDateFn(rule.endDate)}`;
  } else if (rule.endType === "count" && rule.maxOccurrences) {
    endPart = `${rule.maxOccurrences} ${rule.maxOccurrences === 1 ? "vez" : "vezes"}`;
  } else if (
    rule.endType === "duration" &&
    rule.durationValue &&
    rule.durationUnit
  ) {
    const unitMap: Record<RecurrenceDurationUnit, [string, string]> = {
      days: ["dia", "dias"],
      weeks: ["semana", "semanas"],
      months: ["mês", "meses"],
      years: ["ano", "anos"],
    };
    const [sing, plur] = unitMap[rule.durationUnit];
    const durLabel = `por ${rule.durationValue} ${rule.durationValue === 1 ? sing : plur}`;
    endPart = rule.endDate
      ? `${durLabel} (até ${formatDateFn(rule.endDate)})`
      : durLabel;
  } else {
    endPart = "sem limite";
  }

  return `${freqPart} · ${endPart}`;
}

export function sanitizeRecurrenceBody(
  body: Record<string, unknown>,
  fallbackStartDate?: string | null
): Partial<RecurrenceFields> {
  const out: Partial<RecurrenceFields> = {};

  if (typeof body.seriesId === "string" && body.seriesId.trim()) {
    out.seriesId = body.seriesId.trim();
  } else if (body.seriesId === null) {
    out.seriesId = null;
  }

  const validFreqs: RecurrenceFrequency[] = [
    "none",
    "daily",
    "weekly",
    "monthly",
    "yearly",
  ];
  if (
    typeof body.recurrenceFrequency === "string" &&
    validFreqs.includes(body.recurrenceFrequency as RecurrenceFrequency)
  ) {
    out.recurrenceFrequency = body.recurrenceFrequency as RecurrenceFrequency;
  }

  if (body.recurrenceInterval !== undefined) {
    const n = Math.floor(Number(body.recurrenceInterval));
    if (Number.isFinite(n) && n >= 1 && n <= 365) {
      out.recurrenceInterval = n;
    }
  }

  if (body.recurrenceWeekdays === null) {
    out.recurrenceWeekdays = null;
  } else if (Array.isArray(body.recurrenceWeekdays)) {
    const cleaned = Array.from(
      new Set(
        body.recurrenceWeekdays
          .map((d) => Number(d))
          .filter((d): d is RoutineDayOfWeek => Number.isInteger(d) && d >= 0 && d <= 6)
      )
    ).sort((a, b) => a - b);
    out.recurrenceWeekdays = cleaned.length > 0 ? cleaned : null;
  }

  if (body.recurrenceStartDate === null) {
    out.recurrenceStartDate = null;
  } else if (isValidIsoDateKey(body.recurrenceStartDate)) {
    out.recurrenceStartDate = body.recurrenceStartDate.trim();
  }

  const validEndTypes: RecurrenceEndType[] = [
    "never",
    "until",
    "count",
    "duration",
  ];
  if (
    typeof body.recurrenceEndType === "string" &&
    validEndTypes.includes(body.recurrenceEndType as RecurrenceEndType)
  ) {
    out.recurrenceEndType = body.recurrenceEndType as RecurrenceEndType;
  }

  if (body.recurrenceEndDate === null) {
    out.recurrenceEndDate = null;
  } else if (isValidIsoDateKey(body.recurrenceEndDate)) {
    out.recurrenceEndDate = body.recurrenceEndDate.trim();
  }

  if (body.recurrenceCount === null) {
    out.recurrenceCount = null;
  } else if (body.recurrenceCount !== undefined) {
    const c = Math.floor(Number(body.recurrenceCount));
    if (Number.isFinite(c) && c >= 1 && c <= 1000) {
      out.recurrenceCount = c;
    }
  }

  if (body.recurrenceDurationValue === null) {
    out.recurrenceDurationValue = null;
  } else if (body.recurrenceDurationValue !== undefined) {
    const v = Math.floor(Number(body.recurrenceDurationValue));
    if (Number.isFinite(v) && v >= 1 && v <= 999) {
      out.recurrenceDurationValue = v;
    }
  }

  const validUnits: RecurrenceDurationUnit[] = [
    "days",
    "weeks",
    "months",
    "years",
  ];
  if (body.recurrenceDurationUnit === null) {
    out.recurrenceDurationUnit = null;
  } else if (
    typeof body.recurrenceDurationUnit === "string" &&
    validUnits.includes(body.recurrenceDurationUnit as RecurrenceDurationUnit)
  ) {
    out.recurrenceDurationUnit =
      body.recurrenceDurationUnit as RecurrenceDurationUnit;
  }

  if (Array.isArray(body.recurrenceExcludedDates)) {
    out.recurrenceExcludedDates = Array.from(
      new Set(
        body.recurrenceExcludedDates
          .filter((d): d is string => isValidIsoDateKey(d))
          .map((d) => d.trim())
      )
    ).sort();
  }

  // Se endType === "duration" e temos startDate + value + unit, garante endDate pre-calculada
  const effStart = out.recurrenceStartDate ?? fallbackStartDate ?? null;
  if (
    out.recurrenceEndType === "duration" &&
    effStart &&
    out.recurrenceDurationValue &&
    out.recurrenceDurationUnit
  ) {
    out.recurrenceEndDate = computeDurationEndDate(
      effStart,
      out.recurrenceDurationValue,
      out.recurrenceDurationUnit
    );
  } else if (out.recurrenceEndType === "never") {
    out.recurrenceEndDate = null;
    out.recurrenceCount = null;
    out.recurrenceDurationValue = null;
    out.recurrenceDurationUnit = null;
  }

  return out;
}
