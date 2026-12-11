import type {
  CurrencyCodePref,
  DateFormatPref,
  TimeFormatPref,
  UserProfile,
} from "@/types/domain";

export const VALID_DATE_FORMATS: DateFormatPref[] = [
  "DD-MM-YYYY",
  "DD/MM/YYYY",
  "MM/DD/YYYY",
  "YYYY-MM-DD",
];

export const VALID_TIME_FORMATS: TimeFormatPref[] = ["24h", "12h"];

export const VALID_CURRENCY_CODES: CurrencyCodePref[] = [
  "BRL",
  "USD",
  "EUR",
  "GBP",
];

export const DEFAULT_DATE_FORMAT: DateFormatPref = "DD-MM-YYYY";
export const DEFAULT_TIME_FORMAT: TimeFormatPref = "24h";
export const DEFAULT_CURRENCY_CODE: CurrencyCodePref = "BRL";

export interface FormatPrefs {
  dateFormat: DateFormatPref;
  timeFormat: TimeFormatPref;
  currencyCode: CurrencyCodePref;
  hideZeroCents: boolean;
}

export function resolveFormatPrefs(
  profile?: Partial<
    Pick<
      UserProfile,
      "dateFormat" | "timeFormat" | "currencyCode" | "hideZeroCents"
    >
  > | null
): FormatPrefs {
  return {
    dateFormat:
      profile?.dateFormat && VALID_DATE_FORMATS.includes(profile.dateFormat)
        ? profile.dateFormat
        : DEFAULT_DATE_FORMAT,
    timeFormat:
      profile?.timeFormat && VALID_TIME_FORMATS.includes(profile.timeFormat)
        ? profile.timeFormat
        : DEFAULT_TIME_FORMAT,
    currencyCode:
      profile?.currencyCode &&
      VALID_CURRENCY_CODES.includes(profile.currencyCode)
        ? profile.currencyCode
        : DEFAULT_CURRENCY_CODE,
    hideZeroCents: Boolean(profile?.hideZeroCents ?? false),
  };
}

export function extractDateKey(dateKeyOrIso: string): string | null {
  if (!dateKeyOrIso) return null;
  const trimmed = dateKeyOrIso.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString("en-CA", {
    timeZone: "America/Sao_Paulo",
  });
}

export function formatDateByPref(
  dateKeyOrIso?: string | null,
  dateFormat: DateFormatPref = DEFAULT_DATE_FORMAT
): string {
  if (!dateKeyOrIso) return "";
  const key = extractDateKey(dateKeyOrIso);
  if (!key) return dateKeyOrIso;
  const [y, m, d] = key.split("-");
  switch (dateFormat) {
    case "DD/MM/YYYY":
      return `${d}/${m}/${y}`;
    case "MM/DD/YYYY":
      return `${m}/${d}/${y}`;
    case "YYYY-MM-DD":
      return `${y}-${m}-${d}`;
    case "DD-MM-YYYY":
    default:
      return `${d}-${m}-${y}`;
  }
}

export function formatTimeByPref(
  hhmm?: string | null,
  timeFormat: TimeFormatPref = DEFAULT_TIME_FORMAT
): string {
  if (!hhmm) return "";
  const match = String(hhmm).trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return hhmm;
  const h = Math.min(23, Math.max(0, Number(match[1])));
  const m = Math.min(59, Math.max(0, Number(match[2])));
  const mStr = String(m).padStart(2, "0");
  if (timeFormat === "12h") {
    const suffix = h >= 12 ? "PM" : "AM";
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${String(h12).padStart(2, "0")}:${mStr} ${suffix}`;
  }
  return `${String(h).padStart(2, "0")}:${mStr}`;
}

export function formatTimeRangeByPref(
  startTime?: string | null,
  endTime?: string | null,
  timeFormat: TimeFormatPref = DEFAULT_TIME_FORMAT
): string {
  const s = formatTimeByPref(startTime, timeFormat);
  const e = formatTimeByPref(endTime, timeFormat);
  if (s && e) return `${s} - ${e}`;
  return s || e || "";
}

export function formatDateTimeByPref(
  iso?: string | null,
  prefs: Pick<FormatPrefs, "dateFormat" | "timeFormat"> = {
    dateFormat: DEFAULT_DATE_FORMAT,
    timeFormat: DEFAULT_TIME_FORMAT,
  }
): string {
  if (!iso) return "";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  const dateKey = parsed.toLocaleDateString("en-CA", {
    timeZone: "America/Sao_Paulo",
  });
  const timeParts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(parsed);
  const h = timeParts.find((p) => p.type === "hour")?.value ?? "00";
  const m = timeParts.find((p) => p.type === "minute")?.value ?? "00";
  const hhmm = `${h === "24" ? "00" : h}:${m}`;
  return `${formatDateByPref(dateKey, prefs.dateFormat)} ${formatTimeByPref(hhmm, prefs.timeFormat)}`;
}

const CURRENCY_LOCALE_MAP: Record<CurrencyCodePref, string> = {
  BRL: "pt-BR",
  USD: "en-US",
  EUR: "de-DE",
  GBP: "en-GB",
};

export function formatCurrencyByPref(
  value: number,
  currencyCode: CurrencyCodePref = DEFAULT_CURRENCY_CODE,
  hideZeroCents = false
): string {
  const safeVal = Number.isFinite(value) ? value : 0;
  const locale = CURRENCY_LOCALE_MAP[currencyCode] ?? "pt-BR";
  const isWhole = Math.abs(safeVal - Math.round(safeVal)) < 0.005;
  const digits = hideZeroCents && isWhole ? 0 : 2;
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: currencyCode,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(safeVal);
}

export function formatCurrencyCompactByPref(
  value: number,
  currencyCode: CurrencyCodePref = DEFAULT_CURRENCY_CODE
): string {
  const safeVal = Number.isFinite(value) ? value : 0;
  const locale = CURRENCY_LOCALE_MAP[currencyCode] ?? "pt-BR";
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: currencyCode,
    maximumFractionDigits: 0,
  }).format(safeVal);
}
