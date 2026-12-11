import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { requireSession } from "@/lib/api-auth";
import { isGeminiConfigured } from "@/lib/supabase/config";
import { getOverview, updateUserProfile } from "@/lib/data/repository";
import { createInteractionWithFallback } from "@/lib/ai/models";
import {
  buildDayTimelineSegments,
  getSaoPauloNowInfo,
  minutesToTime,
  ROUTINE_DAYS,
  timeToMinutes,
} from "@/lib/routine/helpers";
import {
  isCalendarEventActiveOnDate,
  isRoutineBlockActiveOnDate,
  isTaskActiveOnDate,
} from "@/lib/recurrence";
import { buildSharedUserContext } from "@/lib/ai/user-context";
import type { RoutineBlock, RoutineDayOfWeek } from "@/types/domain";

export interface RoutineBreakerSuggestion {
  title: string;
  reason: string;
  suggestedStartTime: string;
  suggestedEndTime: string;
  category: string;
}

function computeFreeSlots(
  dayBlocks: Array<{ startTime: string; endTime: string }>
): Array<{ start: string; end: string; durationMin: number }> {
  if (dayBlocks.length === 0) {
    return [
      { start: "09:30", end: "10:30", durationMin: 60 },
      { start: "15:00", end: "16:00", durationMin: 60 },
      { start: "19:00", end: "20:00", durationMin: 60 },
    ];
  }
  const fakeBlocks: RoutineBlock[] = dayBlocks.map((b, i) => ({
    id: `slot-${i}`,
    userId: "u",
    dayOfWeek: 0,
    title: "b",
    startTime: b.startTime,
    endTime: b.endTime,
    colorVariant: "peach",
    createdAt: "",
  }));
  const segments = buildDayTimelineSegments(fakeBlocks);
  const slots: Array<{ start: string; end: string; durationMin: number }> = [];

  const first = segments[0];
  const last = segments[segments.length - 1];
  if (first && first.startMin >= 8 * 60) {
    const startMin = Math.max(7 * 60, first.startMin - 60);
    slots.push({
      start: minutesToTime(startMin),
      end: first.startTime,
      durationMin: first.startMin - startMin,
    });
  }
  for (const seg of segments) {
    if (seg.type === "gap" && seg.durationMin >= 30) {
      slots.push({
        start: seg.startTime,
        end: seg.endTime,
        durationMin: seg.durationMin,
      });
    }
  }
  if (last && last.endMin <= 21 * 60 + 30) {
    const endMin = Math.min(22 * 60 + 30, last.endMin + 60);
    slots.push({
      start: last.endTime,
      end: minutesToTime(endMin),
      durationMin: endMin - last.endMin,
    });
  }
  if (slots.length === 0) {
    return [{ start: "19:30", end: "20:30", durationMin: 60 }];
  }
  return slots;
}

function buildFallbackSuggestions(
  freeSlots: Array<{ start: string; end: string; durationMin: number }>,
  preferences: string[],
  durationPref: string
): RoutineBreakerSuggestion[] {
  const desiredMin =
    durationPref === "30 min" ? 30 : durationPref === "2h+" ? 120 : 60;

  const pickSlot = (idx: number) => {
    const slot = freeSlots[idx % freeSlots.length] ?? {
      start: "18:30",
      end: "19:30",
      durationMin: 60,
    };
    const startMin = timeToMinutes(slot.start);
    const maxEnd = Math.min(23 * 60 + 30, timeToMinutes(slot.end));
    const endMin = Math.min(
      maxEnd,
      startMin + Math.min(desiredMin, Math.max(30, slot.durationMin))
    );
    return {
      start: minutesToTime(startMin),
      end: minutesToTime(Math.max(startMin + 30, endMin)),
    };
  };

  const hasPref = (needle: string) =>
    preferences.some((p) => p.toLowerCase().includes(needle));

  const pool: Array<{ title: string; reason: string; category: string }> = [];

  if (hasPref("ar livre") || hasPref("movimento")) {
    pool.push({
      title: "Caminhada explorando uma rua ou praça nova sem telas",
      reason:
        "Mudar de cenário físico quebra o ritmo repetitivo e renova o foco.",
      category: "Ar livre",
    });
  }
  if (hasPref("gastronomia") || hasPref("culin")) {
    pool.push({
      title: "Preparar uma receita diferente ou provar um café novo",
      reason:
        "Uma experiência sensorial simples tira o dia do piloto automático.",
      category: "Gastronomia",
    });
  }
  if (hasPref("criativ") || hasPref("arte")) {
    pool.push({
      title: "Sessão livre de desenho, escrita ou música sem cobrança",
      reason: "Ativa um lado diferente da mente fora das tarefas de rotina.",
      category: "Criatividade",
    });
  }
  if (hasPref("social")) {
    pool.push({
      title: "Chamar alguém querido para uma conversa ou café sem pressa",
      reason: "Conexão fora do padrão diário recarrega energia de verdade.",
      category: "Social",
    });
  }
  if (hasPref("aprender")) {
    pool.push({
      title: "Explorar um tema curioso que não tem relação com seu trabalho",
      reason: "Curiosidade pura quebra a monotonia da semana.",
      category: "Descoberta",
    });
  }

  const defaults = [
    {
      title: "Caminhada de 30 min por um trajeto diferente sem fone",
      reason:
        "Aproveita sua janela livre para sair do ambiente habitual e oxigenar as ideias.",
      category: "Ar livre",
    },
    {
      title: "Testar uma receita diferente ou lanche especial feito por você",
      reason:
        "Uma pausa prática e manual cria uma quebra real entre os blocos do dia.",
      category: "Gastronomia",
    },
    {
      title: "Desconectar telas e dedicar um tempo a leitura, música ou esboço",
      reason:
        "Substitui o descanso passivo por um momento intencional e restaurador.",
      category: "Pausa criativa",
    },
  ];

  const chosen = [...pool, ...defaults].slice(0, 3);
  return chosen.map((item, idx) => {
    const slot = pickSlot(idx);
    return {
      title: item.title,
      reason: item.reason,
      suggestedStartTime: slot.start,
      suggestedEndTime: slot.end,
      category: item.category,
    };
  });
}

function parseJsonSuggestions(raw: string): RoutineBreakerSuggestion[] | null {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const startIdx = cleaned.indexOf("[");
  const endIdx = cleaned.lastIndexOf("]");
  if (startIdx < 0 || endIdx <= startIdx) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(startIdx, endIdx + 1));
    if (!Array.isArray(parsed)) return null;
    const valid: RoutineBreakerSuggestion[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const title = String(item.title ?? "").trim().slice(0, 140);
      const reason = String(item.reason ?? "").trim().slice(0, 260);
      const start = String(
        item.suggestedStartTime ?? item.start_time ?? "18:00"
      ).trim();
      const end = String(
        item.suggestedEndTime ?? item.end_time ?? "19:00"
      ).trim();
      const category = String(item.category ?? "Quebra de rotina").trim().slice(0, 40);
      if (
        title &&
        /^\d{2}:\d{2}$/.test(start) &&
        /^\d{2}:\d{2}$/.test(end) &&
        end > start
      ) {
        valid.push({
          title,
          reason:
            reason ||
            "Ideia pensada para sair do piloto automático na sua janela livre.",
          suggestedStartTime: start,
          suggestedEndTime: end,
          category,
        });
      }
    }
    return valid.length > 0 ? valid.slice(0, 3) : null;
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireSession();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const nowInfo = getSaoPauloNowInfo();
    const dateKey =
      typeof body.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date)
        ? body.date
        : nowInfo.dateKey;
    const preferences = Array.isArray(body.preferences)
      ? body.preferences
          .filter((p): p is string => typeof p === "string")
          .slice(0, 8)
      : [];
    const durationPref =
      typeof body.duration === "string" ? body.duration.slice(0, 20) : "1h";
    const extraNote =
      typeof body.extraNote === "string" ? body.extraNote.trim().slice(0, 240) : "";
    const saveToMemory = Boolean(body.saveToMemory ?? false);

    const overview = await getOverview(auth.session.userId, {
      storageMode: "local",
      aiMode: isGeminiConfigured() ? "gemini" : "demo",
      authenticated: true,
    });

    const [y, m, d] = dateKey.split("-").map(Number);
    const targetDayOfWeek = new Date(
      Date.UTC(y, m - 1, d)
    ).getUTCDay() as RoutineDayOfWeek;

    const allRoutineBlocks = overview.routineBlocks ?? [];
    const dayRoutineBlocks = allRoutineBlocks.filter((b) =>
      isRoutineBlockActiveOnDate(b, dateKey)
    );
    const dayEvents = (overview.calendarEvents ?? []).filter(
      (e) =>
        isCalendarEventActiveOnDate(e, dateKey) &&
        !e.allDay &&
        e.startTime &&
        e.endTime
    );
    const dayTimedTasks = overview.tasks.filter(
      (t) => isTaskActiveOnDate(t, dateKey) && t.startTime && t.endTime
    );

    const occupiedSlots = [
      ...dayRoutineBlocks.map((b) => ({
        startTime: b.startTime,
        endTime: b.endTime,
      })),
      ...dayEvents.map((e) => ({
        startTime: e.startTime!,
        endTime: e.endTime!,
      })),
      ...dayTimedTasks.map((t) => ({
        startTime: t.startTime!,
        endTime: t.endTime!,
      })),
    ];

    const freeSlots = computeFreeSlots(occupiedSlots);

    if (saveToMemory && (preferences.length > 0 || extraNote)) {
      const snippet = `Gostos pessoais para quebrar a rotina: ${[
        ...preferences,
        extraNote,
      ]
        .filter(Boolean)
        .join(", ")}.`;
      const prevMem = overview.profile.aiMemory?.trim() ?? "";
      if (!prevMem.includes(snippet)) {
        const nextMem = prevMem ? `${prevMem}\n${snippet}` : snippet;
        await updateUserProfile(auth.session.userId, {
          aiMemory: nextMem.slice(0, 3000),
        });
      }
    }

    if (!isGeminiConfigured()) {
      return NextResponse.json({
        suggestions: buildFallbackSuggestions(freeSlots, preferences, durationPref),
        hasRoutine: allRoutineBlocks.length > 0,
      });
    }

    const routineSummary =
      allRoutineBlocks.length > 0
        ? allRoutineBlocks
            .map(
              (b) =>
                `- ${ROUTINE_DAYS[b.dayOfWeek]?.short}: ${b.startTime}-${b.endTime} ${b.title}${b.notes ? ` (${b.notes.slice(0, 80)})` : ""}`
            )
            .join("\n")
        : "Nenhuma rotina cadastrada ainda.";

    const freeSlotsSummary = freeSlots
      .map((s) => `${s.start}-${s.end} (${s.durationMin} min)`)
      .join(", ");

    const prefBlock =
      preferences.length > 0 || extraNote
        ? `Gostos informados agora pelo usuário: ${preferences.join(", ") || "não informado"}${extraNote ? ` | Detalhe extra: ${extraNote}` : ""} | Duração desejada: ${durationPref}.`
        : "";

    const sharedContext = buildSharedUserContext(overview, {
      includeRoutine: false,
      includeTodayEvents: true,
      includeHabits: true,
      includeResolutions: true,
      includeSavings: false,
      includeJournal: true,
      dateKey,
    });

    const prompt = `Você é o Ciro, assistente pessoal em PT-BR. Gere EXATAMENTE 3 sugestões criativas, realistas e concretas para o usuário QUEBRAR A ROTINA REPETITIVA no dia ${dateKey} (${ROUTINE_DAYS[targetDayOfWeek]?.full}).

Regras obrigatórias:
- Baseie-se ESTRITAMENTE na rotina e nas janelas livres reais do usuário abaixo (não invente compromissos que ele não tem).
- Encaixe cada sugestão dentro de uma das janelas livres listadas, com duração compatível (${durationPref}) e horários no formato HH:MM (end > start).
- Evite sugestões genéricas e repetitivas; proponha atividades específicas, prazerosas e fáceis de executar no mesmo dia, levando em conta os gostos, memória pessoal, hábitos e metas do usuário.
- NUNCA use travessão longo.
- Responda APENAS com um array JSON válido de 3 objetos com as chaves: "title", "reason", "suggestedStartTime", "suggestedEndTime", "category".

Rotina semanal atual:
${routineSummary}

Janelas livres em ${dateKey}: ${freeSlotsSummary}
${sharedContext}
${prefBlock}`;

    try {
      const client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
      const { interaction } = await createInteractionWithFallback(
        client,
        (model) => ({
          model,
          input: prompt,
        })
      );
      const rawText = interaction.output_text?.trim() ?? "";
      const parsed = parseJsonSuggestions(rawText);
      if (parsed) {
        return NextResponse.json({
          suggestions: parsed,
          hasRoutine: allRoutineBlocks.length > 0,
        });
      }
    } catch {
      // fallback abaixo
    }

    return NextResponse.json({
      suggestions: buildFallbackSuggestions(freeSlots, preferences, durationPref),
      hasRoutine: allRoutineBlocks.length > 0,
    });
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : "Não foi possível gerar sugestões agora.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
