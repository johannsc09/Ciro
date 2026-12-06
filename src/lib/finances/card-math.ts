export type InstallmentInterestMode = "monthly" | "total";

export interface InstallmentPlan {
  principalAmount: number;
  installments: number;
  interestRate: number;
  interestMode: InstallmentInterestMode;
  totalAmount: number;
  totalInterest: number;
  installmentAmounts: number[];
  regularInstallmentAmount: number;
}

const MONTH_SHORT_PT = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
];

export function calculateInstallmentPlan(params: {
  principalAmount: number;
  installments: number;
  interestRate?: number;
  interestMode?: InstallmentInterestMode;
}): InstallmentPlan {
  const n = Math.min(24, Math.max(1, Math.round(params.installments || 1)));
  const principal = Math.max(0, Number(params.principalAmount) || 0);
  const principalCents = Math.round(principal * 100);
  const rate =
    n > 1 ? Math.max(0, Number(params.interestRate) || 0) : 0;
  const mode: InstallmentInterestMode =
    params.interestMode === "total" ? "total" : "monthly";

  let totalCents = principalCents;

  if (n > 1 && rate > 0 && principalCents > 0) {
    if (mode === "total") {
      totalCents = Math.round(principalCents * (1 + rate / 100));
    } else {
      // Juros compostos mensais (Tabela Price)
      const i = rate / 100;
      const pow = Math.pow(1 + i, n);
      const pmt = principal * ((i * pow) / (pow - 1));
      totalCents = Math.round(pmt * n * 100);
    }
  }

  const baseCents = Math.floor(totalCents / n);
  const remainder = totalCents - baseCents * n;
  const installmentAmounts = Array.from({ length: n }, (_, idx) =>
    Number(((baseCents + (idx === 0 ? remainder : 0)) / 100).toFixed(2))
  );

  const totalAmount = Number((totalCents / 100).toFixed(2));
  const totalInterest = Number(
    (Math.max(0, totalCents - principalCents) / 100).toFixed(2)
  );

  return {
    principalAmount: Number((principalCents / 100).toFixed(2)),
    installments: n,
    interestRate: rate,
    interestMode: mode,
    totalAmount,
    totalInterest,
    installmentAmounts,
    regularInstallmentAmount: Number((baseCents / 100).toFixed(2)),
  };
}

export function addMonthsToKey(monthKey: string, delta: number): string {
  const [yStr, mStr] = monthKey.split("-");
  const y = Number(yStr) || new Date().getFullYear();
  const m = (Number(mStr) || 1) - 1;
  const dt = new Date(Date.UTC(y, m + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function extractDateKeyBR(dateOrIso: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateOrIso)) return dateOrIso;
  const dt = new Date(dateOrIso);
  if (Number.isNaN(dt.getTime())) {
    return new Date().toLocaleDateString("en-CA", {
      timeZone: "America/Sao_Paulo",
    });
  }
  return dt.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

export function resolveInvoiceMonthKey(
  dateKeyOrIso: string,
  closingDay: number
): string {
  const dk = extractDateKeyBR(dateKeyOrIso);
  const monthKey = dk.slice(0, 7);
  const day = Number(dk.slice(8, 10)) || 1;
  const safeClosing = Math.min(31, Math.max(1, Math.round(closingDay || 1)));
  return day >= safeClosing ? addMonthsToKey(monthKey, 1) : monthKey;
}

export function formatMonthKeyShort(monthKey: string): string {
  const [yStr, mStr] = monthKey.split("-");
  const mIdx = (Number(mStr) || 1) - 1;
  const shortMonth = MONTH_SHORT_PT[mIdx] ?? mStr;
  return `${shortMonth}/${String(yStr ?? "").slice(2)}`;
}

export type InvoiceVisualStatus = "empty" | "open" | "closed" | "partial" | "paid";

export function getInvoiceStatus(
  invoice: { amount: number; paid: boolean; paidAmount?: number } | undefined,
  monthKey: string,
  closingDay: number,
  todayDateKey: string
): InvoiceVisualStatus {
  const amount = Number(invoice?.amount ?? 0);
  const paidAmount = Number(invoice?.paidAmount ?? (invoice?.paid ? amount : 0));
  const paid = Boolean(invoice?.paid);

  if (amount <= 0 && !paid && paidAmount <= 0) return "empty";
  if (paid || (amount > 0 && paidAmount >= amount - 0.005)) return "paid";
  if (paidAmount > 0 && paidAmount < amount - 0.005) return "partial";

  const todayMonthKey = todayDateKey.slice(0, 7);
  const todayDay = Number(todayDateKey.slice(8, 10)) || 1;
  const safeClosing = Math.min(31, Math.max(1, Math.round(closingDay || 1)));
  if (
    monthKey < todayMonthKey ||
    (monthKey === todayMonthKey && todayDay >= safeClosing)
  ) {
    return "closed";
  }
  return "open";
}
