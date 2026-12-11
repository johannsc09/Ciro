import { GoogleGenAI } from "@google/genai";
import type { WeeklySummary, WeeklySummaryMetrics } from "@/types/domain";
import { isGeminiConfigured } from "@/lib/supabase/config";
import { getOverview, saveWeeklySummary } from "@/lib/data/repository";
import { computeWeeklyRoutineAdherence } from "@/lib/routine/helpers";
import { createInteractionWithFallback } from "./models";
import { buildSharedUserContext } from "./user-context";

function formatBRL(value: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value);
}

export async function generateWeeklySummaryForUser(
  userId: string
): Promise<WeeklySummary> {
  const now = new Date();
  const weekEnd = now.toISOString().slice(0, 10);
  const startDt = new Date(now);
  startDt.setDate(startDt.getDate() - 6);
  const weekStart = startDt.toISOString().slice(0, 10);
  const cutoffIso = startDt.toISOString();

  const overview = await getOverview(userId, {
    storageMode: "local",
    aiMode: isGeminiConfigured() ? "gemini" : "demo",
    authenticated: true,
  });

  const weekTx = overview.transactions.filter((t) => t.occurredAt >= cutoffIso);
  const incomeTotal = weekTx
    .filter((t) => t.type === "income")
    .reduce((s, t) => s + t.amount, 0);
  const expenseTotal = weekTx
    .filter((t) => t.type === "expense")
    .reduce((s, t) => s + t.amount, 0);

  const tasksCompleted = overview.tasks.filter((t) => t.status === "done").length;
  const tasksPending = overview.tasks.filter((t) => t.status !== "done").length;

  const habitCheckins = overview.habits.reduce((total, h) => {
    const count = h.completedDates.filter((d) => d >= weekStart && d <= weekEnd).length;
    return total + count;
  }, 0);

  const weekMeals = overview.meals.filter((m) => m.eatenAt >= cutoffIso);
  const totalCalories = weekMeals.reduce((s, m) => s + m.calories, 0);
  const uniqueMealDays = new Set(
    weekMeals.map((m) => m.eatenAt.slice(0, 10))
  ).size;
  const avgDailyCalories =
    uniqueMealDays > 0 ? Math.round(totalCalories / uniqueMealDays) : 0;

  const weekJournal = overview.journalEntries.filter(
    (j) => j.createdAt >= cutoffIso
  );
  const weekReminders = overview.reminders.filter(
    (r) => r.createdAt >= cutoffIso
  );

  const routineAdherence = computeWeeklyRoutineAdherence(
    overview.routineBlocks ?? [],
    overview.routineBlockLogs ?? [],
    now
  );

  const metrics: WeeklySummaryMetrics = {
    incomeTotal,
    expenseTotal,
    netBalance: incomeTotal - expenseTotal,
    tasksCompleted,
    tasksPending,
    habitCheckins,
    avgDailyCalories,
    mealsLogged: weekMeals.length,
    journalCount: weekJournal.length,
    remindersCreated: weekReminders.length,
    routineCompleted: routineAdherence.totalCompleted,
    routinePlanned: routineAdherence.totalPlanned,
    routineAdherencePct: routineAdherence.adherencePct,
  };

  const routineSummaryLine =
    routineAdherence.totalPlanned > 0
      ? `- Aderência à Rotina Semanal: ${routineAdherence.totalCompleted} de ${routineAdherence.totalPlanned} blocos concluídos (${routineAdherence.adherencePct}%)${
          routineAdherence.bestShift
            ? ` | Melhor turno: ${routineAdherence.bestShift.label} (${routineAdherence.bestShift.rate}%)`
            : ""
        }${
          routineAdherence.worstShift
            ? ` | Turno com mais falhas: ${routineAdherence.worstShift.label} (${routineAdherence.worstShift.rate}%)`
            : ""
        }`
      : "- Aderência à Rotina Semanal: nenhum bloco planejado ainda";

  let summaryMarkdown = "";

  if (isGeminiConfigured()) {
    try {
      const client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
      const sharedContext = buildSharedUserContext(overview, {
        includeRoutine: false,
        includeTodayEvents: false,
        includeHabits: false,
        includeResolutions: true,
        includeSavings: true,
        includeJournal: false,
      });
      const prompt = `Gere um **Resumo Semanal de Domingo** acolhedor, objetivo e motivador em Português do Brasil para o usuário do Ciro com base nos dados reais dos últimos 7 dias (${weekStart} a ${weekEnd}):

${sharedContext}

Métricas:
- Receitas: ${formatBRL(incomeTotal)}
- Despesas: ${formatBRL(expenseTotal)}
- Saldo líquido da semana: ${formatBRL(incomeTotal - expenseTotal)}
- Tarefas concluídas: ${tasksCompleted} | Pendentes: ${tasksPending}
- Check-ins de hábitos na semana: ${habitCheckins}
${routineSummaryLine}
- Refeições registradas: ${weekMeals.length} (média ${avgDailyCalories} kcal/dia)
- Anotações/Diário: ${weekJournal.length}
- Lembretes ativos: ${overview.reminders.filter((r) => !r.completed).length}

Notas recentes do diário: ${weekJournal.slice(0, 3).map((j) => j.content).join(" | ") || "Nenhuma esta semana."}

Estruture em Markdown limpo com 3 seções curtas:
1. ### Destaques da Semana
2. ### Saúde, Hábitos & Finanças
3. ### Foco para a Próxima Semana (2 a 3 ações práticas)`;

      const { interaction } = await createInteractionWithFallback(
        client,
        (model) => ({
          model,
          input: prompt,
        })
      );
      summaryMarkdown = interaction.output_text?.trim() ?? "";
    } catch {
      summaryMarkdown = "";
    }
  }

  if (!summaryMarkdown) {
    summaryMarkdown = `### Destaques da Semana (${weekStart} a ${weekEnd})
Você manteve sua rotina organizada no **Ciro**, registrando **${weekMeals.length}** refeições, **${habitCheckins}** check-ins de hábitos e **${tasksCompleted}** tarefas concluídas.

### Saúde, Hábitos & Finanças
- **Finanças:** Entradas de **${formatBRL(incomeTotal)}** e saídas de **${formatBRL(expenseTotal)}** (saldo de **${formatBRL(incomeTotal - expenseTotal)}**).
- **Dieta:** Média de **${avgDailyCalories} kcal/dia** nos dias registrados.
- **Diário & Lembretes:** **${weekJournal.length}** anotações registradas e **${tasksPending}** tarefas pendentes para acompanhar.

### Foco para a Próxima Semana
- Revisar as tarefas prioritárias no quadro Kanban.
- Manter a sequência diária dos seus hábitos ativos.
- Registrar refeições e gastos por áudio ou foto direto na conversa única.`;
  }

  return saveWeeklySummary(userId, {
    weekStart,
    weekEnd,
    summaryMarkdown,
    metrics,
  });
}
