import type { OverviewPayload } from "@/types/domain";
import { formatDateByPref, resolveFormatPrefs } from "@/lib/formatters";
import { getSaoPauloNowInfo, ROUTINE_DAYS } from "@/lib/routine/helpers";
import {
  isCalendarEventActiveOnDate,
  isRoutineBlockActiveOnDate,
} from "@/lib/recurrence";
import { formatMemoryPromptSection } from "./system-prompt";

export interface SharedUserContextOptions {
  includeRoutine?: boolean;
  includeTodayEvents?: boolean;
  includeHabits?: boolean;
  includeResolutions?: boolean;
  includeSavings?: boolean;
  includeJournal?: boolean;
  dateKey?: string;
}

/**
 * Monta um bloco conciso de contexto vivo compartilhado entre todas as
 * funcionalidades de IA do Ciro (Briefing, Resumo Semanal, Quebrar Rotina,
 * Gerador e Dicas de Resolucoes), combinando a Memoria Pessoal com sinais
 * reais dos outros modulos do usuario.
 */
export function buildSharedUserContext(
  overview: OverviewPayload,
  options: SharedUserContextOptions = {}
): string {
  const {
    includeRoutine = true,
    includeTodayEvents = true,
    includeHabits = true,
    includeResolutions = true,
    includeSavings = false,
    includeJournal = false,
    dateKey = getSaoPauloNowInfo().dateKey,
  } = options;

  const sections: string[] = [];
  const formatPrefs = resolveFormatPrefs(overview.profile);
  const memorySection = formatMemoryPromptSection(overview.profile);
  if (memorySection) {
    sections.push(memorySection);
  }

  const crossSignals: string[] = [];

  if (includeRoutine) {
    const todayBlocks = (overview.routineBlocks ?? [])
      .filter((b) => isRoutineBlockActiveOnDate(b, dateKey))
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
    if (todayBlocks.length > 0) {
      const doneSet = new Set(
        (overview.routineBlockLogs ?? [])
          .filter((l) => l.date === dateKey && l.completed)
          .map((l) => l.blockId)
      );
      const list = todayBlocks
        .slice(0, 8)
        .map(
          (b) =>
            `${b.startTime}-${b.endTime} ${b.title}${doneSet.has(b.id) ? " (feito)" : ""}`
        )
        .join("; ");
      crossSignals.push(`Rotina ativa em ${formatDateByPref(dateKey, formatPrefs.dateFormat)}: ${list}.`);
    } else if ((overview.routineBlocks ?? []).length > 0) {
      const summary = (overview.routineBlocks ?? [])
        .slice(0, 6)
        .map((b) => `${ROUTINE_DAYS[b.dayOfWeek]?.short ?? ""}: ${b.startTime}-${b.endTime} ${b.title}`)
        .join("; ");
      crossSignals.push(`Blocos recorrentes cadastrados: ${summary}.`);
    }
  }

  if (includeTodayEvents) {
    const dayEvents = (overview.calendarEvents ?? []).filter((e) =>
      isCalendarEventActiveOnDate(e, dateKey)
    );
    const birthdays = dayEvents.filter((e) => e.kind === "birthday");
    const special = dayEvents.filter((e) => e.kind === "event");
    if (birthdays.length > 0) {
      crossSignals.push(
        `Aniversários em ${formatDateByPref(dateKey, formatPrefs.dateFormat)}: ${birthdays.map((b) => b.title).join(", ")}.`
      );
    }
    if (special.length > 0) {
      crossSignals.push(
        `Eventos em ${formatDateByPref(dateKey, formatPrefs.dateFormat)}: ${special
          .slice(0, 5)
          .map((e) =>
            e.allDay || !e.startTime
              ? `${e.title} (dia inteiro)`
              : `${e.startTime} ${e.title}`
          )
          .join("; ")}.`
      );
    }
  }

  if (includeHabits && overview.habits.length > 0) {
    const habitStr = overview.habits
      .slice(0, 8)
      .map((h) => `${h.name} (${h.streak}d${h.completedToday ? ", feito hoje" : ""})`)
      .join(", ");
    crossSignals.push(`Hábitos ativos: ${habitStr}.`);
  }

  if (includeResolutions && overview.resolutionNodes.length > 0) {
    const mains = overview.resolutionNodes
      .filter((n) => n.kind === "main" && !n.completed)
      .slice(0, 4)
      .map((n) => n.title);
    const pendingSubs = overview.resolutionNodes
      .filter((n) => n.kind === "sub" && !n.completed)
      .slice(0, 4)
      .map((n) => n.title);
    if (mains.length > 0) {
      crossSignals.push(`Metas principais em andamento (Resoluções): ${mains.join("; ")}.`);
    }
    if (pendingSubs.length > 0) {
      crossSignals.push(`Próximos passos abertos em Resoluções: ${pendingSubs.join("; ")}.`);
    }
  }

  if (includeSavings && overview.savingsGoals.length > 0) {
    const goalsStr = overview.savingsGoals
      .slice(0, 4)
      .map((g) => {
        const pct =
          g.targetAmount > 0
            ? Math.min(100, Math.round((g.currentAmount / g.targetAmount) * 100))
            : 0;
        return `${g.name} (${pct}% da meta)`;
      })
      .join(", ");
    crossSignals.push(`Metas financeiras de economia: ${goalsStr}.`);
  }

  if (includeJournal && overview.journalEntries.length > 0) {
    const recentNotes = overview.journalEntries
      .slice(0, 3)
      .map((j) =>
        `${j.title ? `${j.title}: ` : ""}${j.content.replace(/\s+/g, " ").trim().slice(0, 120)}`
      );
    if (recentNotes.length > 0) {
      crossSignals.push(`Notas recentes do diário: ${recentNotes.join(" | ")}.`);
    }
  }

  if (crossSignals.length > 0) {
    sections.push(
      `CONTEXTO CRUZADO DO USUÁRIO NO CIRO (use para personalizar respostas com naturalidade):\n- ${crossSignals.join("\n- ")}`
    );
  }

  return sections.join("\n\n");
}
