import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { requireSession } from "@/lib/api-auth";
import { isGeminiConfigured } from "@/lib/supabase/config";
import { getOverview, updateUserProfile } from "@/lib/data/repository";
import { createInteractionWithFallback } from "@/lib/ai/models";
import { buildSharedUserContext } from "@/lib/ai/user-context";

function getTodaySaoPaulo(): string {
  return new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Sao_Paulo",
  });
}

function formatBRL(v: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(v);
}

export async function POST(req: NextRequest) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;
  const userId = auth.session.userId;

  let force = false;
  try {
    const body = (await req.json()) as { force?: boolean };
    force = Boolean(body?.force);
  } catch {
    force = false;
  }

  const todayKey = getTodaySaoPaulo();
  const currentMonthKey = todayKey.slice(0, 7);
  const todayDayNum = Number(todayKey.slice(8, 10));

  const overview = await getOverview(userId, {
    storageMode: auth.session.storageMode,
    aiMode: isGeminiConfigured() ? "gemini" : "demo",
    authenticated: true,
  });

  if (
    !force &&
    overview.profile.dailyBriefingDate === todayKey &&
    overview.profile.dailyBriefingText?.trim()
  ) {
    return NextResponse.json({
      date: todayKey,
      text: overview.profile.dailyBriefingText,
      cached: true,
    });
  }

  // Coleta sinais reais do dia
  const pendingTasks = overview.tasks.filter((t) => t.status !== "done");
  const highTasks = pendingTasks.filter((t) => t.priority === "high");

  const paidSubIds = new Set(
    overview.billPayments
      .filter((bp) => bp.monthKey === currentMonthKey && bp.paid)
      .map((bp) => bp.subscriptionId)
  );
  const dueSoonBills = overview.subscriptions.filter((sub) => {
    if (!sub.active || paidSubIds.has(sub.id)) return false;
    const diff = sub.billingDay - todayDayNum;
    return diff >= -2 && diff <= 3;
  });

  const pendingRemindersToday = overview.reminders.filter((r) => {
    if (r.completed) return false;
    const d = new Date(r.remindAt).toLocaleDateString("en-CA", {
      timeZone: "America/Sao_Paulo",
    });
    return d <= todayKey;
  });

  const pendingHabits = overview.habits.filter((h) => !h.completedToday);
  const topStreakAtRisk = [...pendingHabits].sort(
    (a, b) => b.streak - a.streak
  )[0];

  const todayMeals = overview.meals.filter(
    (m) =>
      new Date(m.eatenAt).toLocaleDateString("en-CA", {
        timeZone: "America/Sao_Paulo",
      }) === todayKey
  );
  const caloriesToday = todayMeals.reduce((s, m) => s + m.calories, 0);

  const board = overview.resolutionBoards[0] ?? null;
  const boardNodes = board
    ? overview.resolutionNodes.filter((n) => n.boardId === board.id)
    : [];
  const nextSubGoal = boardNodes.find(
    (n) => n.kind === "sub" && !n.completed
  );

  const rewardSummary = overview.rewards.summary;
  const pinnedReward = rewardSummary.pinnedRewardId
    ? overview.rewards.items.find((r) => r.id === rewardSummary.pinnedRewardId)
    : null;
  const rewardReady =
    pinnedReward &&
    !pinnedReward.archived &&
    !pinnedReward.linkedResolutionNodeId &&
    rewardSummary.availablePoints >= pinnedReward.costPoints;
  const rewardRemainingPts =
    pinnedReward && !pinnedReward.linkedResolutionNodeId
      ? Math.max(0, pinnedReward.costPoints - rewardSummary.availablePoints)
      : null;

  let briefingText = "";

  if (isGeminiConfigured()) {
    try {
      const client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
      const sharedContext = buildSharedUserContext(overview, {
        includeRoutine: true,
        includeTodayEvents: true,
        includeHabits: false,
        includeResolutions: false,
        includeSavings: false,
        includeJournal: true,
        dateKey: todayKey,
      });
      const prompt = `Você é o Ciro, assistente pessoal do usuário. Escreva um Briefing do Dia curto, útil e natural em Português do Brasil (pt-BR) para o topo do painel Agora.

${sharedContext}

Data de hoje: ${todayKey}
Sinais reais de hoje:
- Tarefas pendentes: ${pendingTasks.length} (${highTasks.length} prioritárias${highTasks[0] ? `, destaque: "${highTasks[0].title}"` : ""})
- Lembretes para hoje ou atrasados: ${pendingRemindersToday.length}${pendingRemindersToday[0] ? ` (próximo: "${pendingRemindersToday[0].title}")` : ""}
- Contas fixas vencendo em breve sem pagamento: ${dueSoonBills.length}${dueSoonBills[0] ? ` (${dueSoonBills.map((b) => `${b.name} ${formatBRL(b.amount)} dia ${b.billingDay}`).join(", ")})` : ""}
- Hábitos pendentes hoje: ${pendingHabits.length} de ${overview.habits.length}${topStreakAtRisk && topStreakAtRisk.streak > 0 ? ` (sequência de ${topStreakAtRisk.streak}d em "${topStreakAtRisk.name}")` : ""}
- Dieta hoje: ${caloriesToday} de ${overview.profile.dailyCalorieGoal} kcal (${todayMeals.length} refeições)
- Próxima sub-meta no mapa de resoluções: ${nextSubGoal ? `"${nextSubGoal.title}"` : "nenhuma pendente"}
- Recompensas e Ritmo: ${rewardSummary.availablePoints} pts disponíveis, ritmo de ${rewardSummary.appStreak} dias seguidos${pinnedReward ? (rewardReady ? `, recompensa "${pinnedReward.title}" PRONTA para resgate!` : rewardRemainingPts !== null && rewardRemainingPts <= 60 ? `, faltam apenas ${rewardRemainingPts} pts para "${pinnedReward.title}"` : `, próximo alvo: "${pinnedReward.title}"`) : ""}

REGRAS OBRIGATÓRIAS:
- Escreva exatamente 2 a 3 frases curtas (máximo 320 caracteres no total).
- Foque apenas nos 2 ou 3 pontos mais relevantes de hoje (sem listar números zerados de forma robótica).
- NÃO use markdown (#, *, -, negrito), NÃO use emojis em excesso e NÃO use travessão longo.
- Fale direto com o usuário de forma calma e prática.`;

      const { interaction } = await createInteractionWithFallback(
        client,
        (model) => ({ model, input: prompt }),
        undefined,
        12000
      );

      briefingText = (interaction.output_text ?? "")
        .replace(/[*#`_]/g, "")
        .replace(/\u2014/g, ",")
        .replace(/\s+/g, " ")
        .trim();
    } catch (err) {
      console.warn("[Ciro Briefing] Fallback local ativado:", err);
    }
  }

  if (!briefingText) {
    const pieces: string[] = [];
    if (dueSoonBills.length > 0) {
      pieces.push(
        `Você tem ${dueSoonBills.length} conta${dueSoonBills.length > 1 ? "s" : ""} fixa${dueSoonBills.length > 1 ? "s" : ""} vencendo por agora (${dueSoonBills[0].name}, ${formatBRL(dueSoonBills[0].amount)}).`
      );
    }
    if (highTasks.length > 0) {
      pieces.push(
        `Nas tarefas, vale priorizar "${highTasks[0].title}"${highTasks.length > 1 ? ` entre suas ${highTasks.length} pendências urgentes` : ""}.`
      );
    } else if (pendingTasks.length > 0) {
      pieces.push(
        `Você tem ${pendingTasks.length} tarefa${pendingTasks.length > 1 ? "s" : ""} aberta${pendingTasks.length > 1 ? "s" : ""} para avançar hoje.`
      );
    }
    if (pendingRemindersToday.length > 0) {
      pieces.push(
        `Lembrete em aberto: "${pendingRemindersToday[0].title}".`
      );
    }
    if (pendingHabits.length > 0) {
      pieces.push(
        topStreakAtRisk && topStreakAtRisk.streak > 0
          ? `Faltam ${pendingHabits.length} hábitos hoje, incluindo "${topStreakAtRisk.name}" (${topStreakAtRisk.streak} dias seguidos).`
          : `Faltam ${pendingHabits.length} hábitos para fechar sua rotina de hoje.`
      );
    }
    if (rewardReady && pinnedReward) {
      pieces.push(
        `Sua recompensa "${pinnedReward.title}" já está liberada para resgate na aba Recompensas.`
      );
    } else if (
      pinnedReward &&
      rewardRemainingPts !== null &&
      rewardRemainingPts > 0 &&
      rewardRemainingPts <= 50
    ) {
      pieces.push(
        `Faltam apenas ${rewardRemainingPts} pts para liberar "${pinnedReward.title}".`
      );
    }
    if (pieces.length === 0) {
      pieces.push(
        nextSubGoal
          ? `Seu dia está leve e em ordem. Bom momento para dar um passo em "${nextSubGoal.title}" no seu mapa de Resoluções.`
          : "Seu dia está leve e organizado. Registre gastos, refeições ou ideias direto com o Ciro sempre que precisar."
      );
    }
    briefingText = pieces.slice(0, 3).join(" ");
  }

  try {
    await updateUserProfile(userId, {
      dailyBriefingDate: todayKey,
      dailyBriefingText: briefingText,
    });
  } catch (err) {
    console.warn("[Ciro Briefing] Não foi possível salvar cache:", err);
  }

  return NextResponse.json({
    date: todayKey,
    text: briefingText,
    cached: false,
  });
}
