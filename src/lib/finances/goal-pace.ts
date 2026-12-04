export type GoalPaceResult =
  | {
      status: "completed";
      pct: number;
      remaining: 0;
      surplus: number;
    }
  | {
      status: "no_deadline";
      pct: number;
      remaining: number;
    }
  | {
      status: "overdue";
      pct: number;
      remaining: number;
      overdueDays: number;
    }
  | {
      status: "active";
      pct: number;
      remaining: number;
      daysLeft: number;
      perDay: number;
      perMonth: number;
      perYear: number;
      lessThanMonth: boolean;
      lessThanYear: boolean;
      horizonLabel: string;
    };

function parseDateKeyUTC(dateStr: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return Date.UTC(year, month - 1, day);
}

export function formatDeadlineBR(deadline: string | null | undefined): string {
  if (!deadline) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(deadline.trim());
  if (!m) return deadline;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function parseMoneyInput(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s+/g, "").replace(/R\$/gi, "");
  if (!cleaned) return null;
  // Suporta "1.250,50", "1250,50" e "1250.50"
  const normalized =
    cleaned.includes(",") && cleaned.includes(".")
      ? cleaned.replace(/\./g, "").replace(",", ".")
      : cleaned.replace(",", ".");
  const value = Number(normalized);
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100) / 100;
}

export function computeGoalPace(
  currentAmount: number,
  targetAmount: number,
  deadline: string | null | undefined,
  todayDateKey: string
): GoalPaceResult {
  const safeTarget = Math.max(1, targetAmount);
  const safeCurrent = Math.max(0, currentAmount);
  const pct = Math.min(100, Math.round((safeCurrent / safeTarget) * 100));
  const remaining = Math.max(0, safeTarget - safeCurrent);

  if (remaining <= 0) {
    return {
      status: "completed",
      pct: 100,
      remaining: 0,
      surplus: Math.max(0, safeCurrent - safeTarget),
    };
  }

  if (!deadline) {
    return {
      status: "no_deadline",
      pct,
      remaining,
    };
  }

  const todayMs = parseDateKeyUTC(todayDateKey);
  const deadlineMs = parseDateKeyUTC(deadline);
  if (todayMs === null || deadlineMs === null) {
    return {
      status: "no_deadline",
      pct,
      remaining,
    };
  }

  const diffDays = Math.round((deadlineMs - todayMs) / 86_400_000);
  if (diffDays <= 0) {
    return {
      status: "overdue",
      pct,
      remaining,
      overdueDays: Math.abs(diffDays),
    };
  }

  const monthsLeft = diffDays / 30.4375;
  const yearsLeft = diffDays / 365.25;
  const lessThanMonth = diffDays < 30;
  const lessThanYear = diffDays < 365;

  const perDay = remaining / diffDays;
  const perMonth = lessThanMonth ? remaining : remaining / monthsLeft;
  const perYear = lessThanYear ? remaining : remaining / yearsLeft;

  let horizonLabel: string;
  if (diffDays >= 365) {
    const wholeYears = Math.floor(diffDays / 365);
    const extraMonths = Math.round((diffDays % 365) / 30.4375);
    const yLabel = wholeYears === 1 ? "1 ano" : `${wholeYears} anos`;
    horizonLabel =
      extraMonths > 0
        ? `${diffDays} dias (${yLabel} e ${extraMonths} ${extraMonths === 1 ? "mês" : "meses"})`
        : `${diffDays} dias (${yLabel})`;
  } else if (diffDays >= 30) {
    const approxMonths = Math.max(1, Math.round(monthsLeft));
    horizonLabel = `${diffDays} dias (~${approxMonths} ${approxMonths === 1 ? "mês" : "meses"})`;
  } else {
    horizonLabel = diffDays === 1 ? "1 dia restante" : `${diffDays} dias restantes`;
  }

  return {
    status: "active",
    pct,
    remaining,
    daysLeft: diffDays,
    perDay,
    perMonth,
    perYear,
    lessThanMonth,
    lessThanYear,
    horizonLabel,
  };
}
