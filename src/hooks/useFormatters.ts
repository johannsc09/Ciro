"use client";

import { useCallback, useMemo } from "react";
import { useTony } from "@/context/TonyContext";
import {
  formatCurrencyByPref,
  formatCurrencyCompactByPref,
  formatDateByPref,
  formatDateTimeByPref,
  formatTimeByPref,
  formatTimeRangeByPref,
  resolveFormatPrefs,
} from "@/lib/formatters";

export function useFormatters() {
  const { data } = useTony();
  const profile = data?.profile;

  const prefs = useMemo(
    () =>
      resolveFormatPrefs({
        dateFormat: profile?.dateFormat,
        timeFormat: profile?.timeFormat,
        currencyCode: profile?.currencyCode,
        hideZeroCents: profile?.hideZeroCents,
      }),
    [
      profile?.dateFormat,
      profile?.timeFormat,
      profile?.currencyCode,
      profile?.hideZeroCents,
    ]
  );

  const formatDate = useCallback(
    (dateKeyOrIso?: string | null) =>
      formatDateByPref(dateKeyOrIso, prefs.dateFormat),
    [prefs.dateFormat]
  );

  const formatTime = useCallback(
    (hhmm?: string | null) => formatTimeByPref(hhmm, prefs.timeFormat),
    [prefs.timeFormat]
  );

  const formatTimeRange = useCallback(
    (startTime?: string | null, endTime?: string | null) =>
      formatTimeRangeByPref(startTime, endTime, prefs.timeFormat),
    [prefs.timeFormat]
  );

  const formatDateTime = useCallback(
    (iso?: string | null) => formatDateTimeByPref(iso, prefs),
    [prefs]
  );

  const formatCurrency = useCallback(
    (value: number) =>
      formatCurrencyByPref(value, prefs.currencyCode, prefs.hideZeroCents),
    [prefs.currencyCode, prefs.hideZeroCents]
  );

  const formatCurrencyCompact = useCallback(
    (value: number) => formatCurrencyCompactByPref(value, prefs.currencyCode),
    [prefs.currencyCode]
  );

  return {
    prefs,
    formatDate,
    formatTime,
    formatTimeRange,
    formatDateTime,
    formatCurrency,
    formatCurrencyCompact,
  };
}
