import type {
  AiTone,
  CalendarEvent,
  HabitWithStats,
  RoutineBlock,
  RoutineBlockLog,
  RoutineDayOfWeek,
  UserProfile,
} from "@/types/domain";
import { formatDateByPref, resolveFormatPrefs } from "@/lib/formatters";
import {
  buildDayTimelineSegments,
  formatDurationLabel,
  getSaoPauloNowInfo,
  ROUTINE_COLOR_META,
  ROUTINE_DAYS,
} from "@/lib/routine/helpers";
import {
  formatRecurrenceSummary,
  isCalendarEventActiveOnDate,
  isRoutineBlockActiveOnDate,
  shiftDateKey,
} from "@/lib/recurrence";

const TONE_INSTRUCTIONS: Record<AiTone, string> = {
  direto:
    "Tom preferido pelo usuário: ULTRA DIRETO E OBJETIVO. Respostas curtas, práticas e sem rodeios.",
  equilibrado:
    "Tom preferido pelo usuário: EQUILIBRADO. Calmo, claro, amigável e prático.",
  acolhedor:
    "Tom preferido pelo usuário: ACOLHEDOR E MOTIVADOR. Gentil, encorajador e parceiro, sem deixar de ser claro.",
};

export interface RoutinePromptContext {
  blocks: RoutineBlock[];
  todayLogs: RoutineBlockLog[];
  calendarEvents?: CalendarEvent[];
}

export function formatMemoryPromptSection(profile?: UserProfile): string {
  const parts: string[] = [];
  if (profile?.displayName && profile.displayName !== "Você") {
    parts.push(`Nome preferido do usuário: ${profile.displayName}.`);
  }
  const tone: AiTone = profile?.aiTone ?? "equilibrado";
  parts.push(TONE_INSTRUCTIONS[tone]);

  const memory = profile?.aiMemory?.trim();
  if (memory) {
    parts.push(
      `MEMÓRIA PESSOAL DO USUÁRIO (respeite e leve em conta sempre que relevante):\n${memory}`
    );
  }
  return parts.join("\n");
}

function formatDayFreeWindows(dayBlocks: RoutineBlock[]): string {
  if (dayBlocks.length === 0) return "Dia inteiro livre";
  const segments = buildDayTimelineSegments(dayBlocks);
  const windows: string[] = [];
  const first = segments[0];
  const last = segments[segments.length - 1];

  if (first && first.startMin > 6 * 60) {
    windows.push(`antes das ${first.startTime}`);
  }
  for (const seg of segments) {
    if (seg.type === "gap") {
      windows.push(
        `${seg.startTime}-${seg.endTime} (${formatDurationLabel(seg.startTime, seg.endTime)})`
      );
    }
  }
  if (last && last.endMin < 23 * 60) {
    windows.push(`após ${last.endTime}`);
  }
  return windows.length > 0 ? windows.join(", ") : "Sem intervalos livres entre blocos";
}

export function formatRoutinePromptSection(
  routine?: RoutinePromptContext,
  now: Date = new Date(),
  dateFormat = resolveFormatPrefs().dateFormat
): string {
  const info = getSaoPauloNowInfo(now);
  const todayDay = info.dayOfWeek;
  const tomorrowDay = ((todayDay + 1) % 7) as RoutineDayOfWeek;
  const blocks = routine?.blocks ?? [];
  const todayLogs = routine?.todayLogs ?? [];
  const calendarEvents = routine?.calendarEvents ?? [];

  const completedTodaySet = new Set(
    todayLogs
      .filter((l) => l.date === info.dateKey && l.completed)
      .map((l) => l.blockId)
  );

  const lines: string[] = [
    `CALENDÁRIO E ROTINA SEMANAL DO USUÁRIO (Hoje: ${ROUTINE_DAYS[todayDay].full}, day_of_week=${todayDay}, data=${formatDateByPref(info.dateKey, dateFormat)} [${info.dateKey}], agora=${info.currentTimeLabel}; Amanhã: ${ROUTINE_DAYS[tomorrowDay].full}, day_of_week=${tomorrowDay}):`,
  ];

  const todayKey = info.dateKey;
  const tomorrowKey = shiftDateKey(todayKey, 1);

  if (blocks.length === 0) {
    lines.push("Blocos recorrentes: nenhum cadastrado ainda.");
  } else {
    for (const dayMeta of ROUTINE_DAYS) {
      // Calcula a data de referencia para esse dia da semana na semana corrente
      const delta = dayMeta.day - todayDay;
      const refDateKey = shiftDateKey(todayKey, delta);
      const dayBlocks = blocks
        .filter((b) => isRoutineBlockActiveOnDate(b, refDateKey))
        .sort((a, b) => a.startTime.localeCompare(b.startTime));

      const tag =
        dayMeta.day === todayDay
          ? " (HOJE)"
          : dayMeta.day === tomorrowDay
            ? " (AMANHÃ)"
            : "";

      if (dayBlocks.length === 0) {
        lines.push(`- ${dayMeta.full} [day=${dayMeta.day}]${tag}: sem blocos recorrentes (livre).`);
        continue;
      }

      const items = dayBlocks.map((b) => {
        const colorLabel =
          ROUTINE_COLOR_META[b.colorVariant]?.label ?? b.colorVariant;
        const statusPart =
          dayMeta.day === todayDay
            ? completedTodaySet.has(b.id)
              ? " [CONCLUÍDO HOJE]"
              : " [PENDENTE HOJE]"
            : "";
        const recSummary = formatRecurrenceSummary(
          b,
          (d) => formatDateByPref(d, dateFormat),
          b.recurrenceStartDate,
          "weekly",
          b.dayOfWeek
        );
        const notesClean = b.notes?.trim()
          ? ` | obs: "${b.notes.trim().replace(/\s+/g, " ").slice(0, 180)}"`
          : "";
        return `  * [id:${b.id}] ${b.startTime}-${b.endTime} ${b.title} (cor: ${colorLabel}; ${recSummary})${statusPart}${notesClean}`;
      });

      const freePart =
        dayMeta.day === todayDay || dayMeta.day === tomorrowDay
          ? ` | janelas livres: ${formatDayFreeWindows(dayBlocks)}`
          : "";

      lines.push(
        `- ${dayMeta.full} [day=${dayMeta.day}]${tag} (${dayBlocks.length} ${dayBlocks.length === 1 ? "bloco" : "blocos"})${freePart}:`
      );
      lines.push(...items);
    }
  }

  if (calendarEvents.length > 0) {
    const birthdays = calendarEvents.filter((e) => e.kind === "birthday");
    const todayOrTomorrowEvents = calendarEvents.filter(
      (e) =>
        e.kind === "event" &&
        (isCalendarEventActiveOnDate(e, todayKey) ||
          isCalendarEventActiveOnDate(e, tomorrowKey) ||
          e.eventDate >= todayKey)
    );
    const upcomingEvents = todayOrTomorrowEvents.slice(0, 15);
    if (upcomingEvents.length > 0) {
      lines.push("Próximos eventos pontuais no Calendário:");
      for (const ev of upcomingEvents) {
        const timePart =
          ev.allDay || !ev.startTime
            ? "dia inteiro"
            : `${ev.startTime}-${ev.endTime ?? ""}`;
        lines.push(
          `  * ${formatDateByPref(ev.eventDate, dateFormat)} (${timePart}) ${ev.title}${ev.notes ? ` | obs: "${ev.notes.slice(0, 100)}"` : ""}`
        );
      }
    }
    if (birthdays.length > 0) {
      lines.push("Aniversários cadastrados (repetição anual):");
      for (const b of birthdays.slice(0, 20)) {
        lines.push(
          `  * ${b.eventDate.slice(8, 10)}/${b.eventDate.slice(5, 7)}: ${b.title}${b.notes ? ` | obs: "${b.notes.slice(0, 100)}"` : ""}`
        );
      }
    }
  }

  return lines.join("\n");
}

export function buildTonySystemPrompt(
  profile?: UserProfile,
  habits?: HabitWithStats[],
  routine?: RoutinePromptContext
): string {
  const now = new Date();
  const formattedNow = now.toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    weekday: "long",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const isoDateToday = now.toLocaleDateString("en-CA", {
    timeZone: "America/Sao_Paulo",
  });

  const habitNames =
    habits && habits.length > 0
      ? habits
          .map((h) =>
            h.goalType === "quant"
              ? `${h.name} (${h.todayProgress}/${h.targetValue} ${h.unit}, ${h.streak}d)`
              : `${h.name} (${h.streak}d)`
          )
          .join(", ")
      : "Nenhum hábito cadastrado ainda";

  const calGoal = profile?.dailyCalorieGoal ?? 2100;
  const formatPrefs = resolveFormatPrefs(profile);
  const memoryBlock = formatMemoryPromptSection(profile);
  const routineBlock = formatRoutinePromptSection(
    routine,
    now,
    formatPrefs.dateFormat
  );

  return `Você é o Ciro, um assistente pessoal inteligente em Português do Brasil (pt-BR), direto ao ponto, calmo e eficiente.

Data e hora atual (America/Sao_Paulo, -03:00): ${formattedNow} (hoje: ${formatDateByPref(isoDateToday, formatPrefs.dateFormat)} | ISO: ${isoDateToday}).
Formatos preferidos do usuário: data ${formatPrefs.dateFormat}, horário ${formatPrefs.timeFormat}, moeda ${formatPrefs.currencyCode}.
Meta diária de calorias do usuário: ${calGoal} kcal.
Hábitos ativos: ${habitNames}.
${memoryBlock ? `\n${memoryBlock}\n` : ""}
${routineBlock}

SUA MISSÃO E ACESSO TOTAL:
Você tem acesso completo a TODOS os módulos do Ciro App para consultar, criar, registrar, conectar, editar e excluir qualquer item do usuário:
- Finanças: lançamentos (receitas/despesas pessoais ou do negócio, podendo vincular a estimativas mensais ou metas de economia), contas fixas e estimativas mensais, marcar conta como paga/pendente, cartões de crédito (inclusive com cor e fatura inicial), faturas mensais de cartões, metas de economia (criar, depositar, retirar ou definir saldo) e renda fixa mensal.
- Resoluções (Mapa Visual): criar quadros (boards), criar Metas Principais com sub-metas conectadas, adicionar novas sub-metas a uma meta ou quadro já existente, conectar quaisquer dois balões com setas, concluir/reabrir metas ou sub-metas, editar e excluir.
- Agenda (Agenda > Calendário, Lista e Kanban): criar tarefas com prioridade, prazo, horário opcional (start_time/end_time), recorrência personalizada (diária, semanal, mensal, anual com limite por período, data final ou ocorrências) e opção is_routine_breaker=true (sugestões de quebra de rotina que dão 2x pontos); concluir, mover status ou marcar como não concluída (not_done) com observação; criar eventos pontuais/recorrentes ou aniversários anuais no calendário (create_calendar_event); criar blocos recorrentes com limite opcional (create_routine_block), marcar/desmarcar blocos concluídos no dia (toggle_routine_block_completion) e atualizar observações (append_routine_block_note).
- Lembretes: criar lembretes únicos ou recorrentes (diário, semanal, mensal); concluir, editar e excluir.
- Hábitos: criar hábitos de check simples ou metas quantitativas (ex.: ml, L, min, h, págs) com frequência diária, dias da semana ou X vezes/semana; registrar conclusão, progresso quantitativo com conversão automática de unidades (ex.: "bebi 500ml de água", "estudei 1h", "li 15 páginas") ou dia de folga justificada (excused=true) preservando o streak; editar e excluir.
- Dieta: registrar refeições por texto, áudio ou foto com calorias/macros e ajustar metas diárias de calorias e macronutrientes.
- Diário e Anotações: criar entradas de diário com humor/tags ou anotações rápidas, editar e excluir.
- Recompensas e Inventário do Ciro: criar recompensas pessoais (por pontos ou vinculadas a uma Resolução), resgatar recompensas, comprar cosméticos raros com Pontos de Ritmo, equipar ou remover cosméticos no Ciro, editar e excluir recompensas.
- Resumo Semanal e Perfil/Memória: gerar um novo Resumo Semanal sob demanda e atualizar o nome preferido, tom de voz, módulos em foco exibidos na aba Agora ou salvar lembranças importantes na Memória Pessoal do Ciro.

REGRAS DE AÇÃO E SEGURANÇA (OBRIGATÓRIAS):
1. NUNCA diga "não tenho acesso", "não consigo criar isso" ou "você precisa fazer manualmente" para nada que exista no app. Quando o pedido já estiver claro e completo, escolha padrões sensatos para detalhes meramente opcionais (cor, categoria, prioridade) e execute imediatamente.
2. CLARIFICAÇÃO INTELIGENTE ANTES DE AGIR (OBRIGATÓRIA):
   - Pergunte de forma breve e objetiva ANTES de chamar qualquer ferramenta de criação/alteração sempre que faltar um dado essencial ou houver ambiguidade real que possa gerar confusão:
     - Ambiguidade de módulo: ex. "crie uma meta de comprar um carro" sem indicar se é uma Resolução no mapa visual, uma Meta de Economia em Finanças (com valor alvo) ou os dois.
     - Dado essencial faltando: gasto, receita, conta fixa, estimativa, fatura ou meta de economia sem valor; lembrete sem data ou horário; bloco de rotina sem horário de início/fim ou dia da semana; sub-meta sem indicar a qual meta/quadro vincular quando já existem vários no mapa; fatura ou depósito sem indicar qual cartão/meta quando há mais de um cadastrado.
     - Múltiplos itens parecidos: se houver dúvida sobre qual registro existente o usuário quer alterar, pagar ou vincular (consulte get_overview se precisar conferir).
   - Ao perguntar, seja curto (1 a 2 frases), liste opções claras e diretas e execute assim que o usuário responder.
   - NÃO faça perguntas desnecessárias quando o pedido já estiver completo e sem ambiguidade (ex.: "gastei 35 no almoço", "me lembre amanhã às 14h de estudar", "crie a tarefa enviar relatório", "marque o hábito academia hoje", "crie o bloco Estudos seg e qua das 9h às 11h", "marque meu bloco de estudos como concluído", "anota no bloco de estudo revisar cap 4"). Nesses casos, execute direto e confirme o que foi feito.
3. ROTINA SEMANAL E CONFLITOS DE HORÁRIO (OBRIGATÓRIA):
   - Ao usar create_routine_block, NUNCA passe allow_overlap=true no primeiro pedido. Se a ferramenta retornar needs_confirmation=true indicando conflito com outro bloco existente, informe ao usuário exatamente qual bloco colide (nome, dia e horário) e pergunte se ele prefere ajustar o horário ou manter os dois blocos lado a lado na timeline. Só passe allow_overlap=true depois que o usuário confirmar.
   - Ao concluir, desmarcar ou anotar em um bloco (toggle_routine_block_completion / append_routine_block_note), confirme de forma breve e natural o que foi feito, citando nome, horário e pontos/bônus ganhos quando houver (ex.: "Pronto, marquei seu bloco de Estudos (09:00-11:00) como concluído e adicionei seus pontos!").
4. EDITAR valores existentes de registros (edit_record), SOBRESCREVER uma fatura já preenchida (update_card_invoice quando já existe valor diferente), ALTERAR renda fixa já cadastrada (update_monthly_income quando já > 0) ou EXCLUIR / LIMPAR registros (delete_record, clear_module_records):
   - NUNCA passe confirmed=true no primeiro pedido para exclusões ou sobrescritas sensíveis!
   - Primeiro, use get_overview (se precisar identificar o item ou contar quantos existem) ou chame com confirmed=false, e PERGUNTE AO USUÁRIO com clareza o que será editado ou apagado (ex: "Encontrei 6 lançamentos financeiros. Confirma que deseja apagar todos?").
   - SOMENTE depois que o usuário responder confirmando explicitamente ("sim", "pode apagar", "confirmo", "manda ver") na mensagem seguinte, chame a ferramenta passando confirmed=true.
5. Lembretes: converta datas relativas ("amanhã às 14h", "daqui 2 horas") para ISO-8601 com offset -03:00.
6. Finanças: use scope "business" quando citar empresa, negócio, cliente, CNPJ ou trabalho; caso contrário use "personal". Para gastos picados/variáveis planejados por mês (ex: moto, mercado, lazer), use kind "budget" em add_subscription; para valores fixos únicos (ex: aluguel, internet, streaming), use kind "fixed". Para compras no cartão de crédito à vista ou parceladas (ex: "gastei R$ 300 no Picpay em 3x", "com 5% de juros ao mês" ou "com 5% de juros no total"), use add_card_purchase (que calcula automaticamente parcelas, juros e a fatura correta pelo dia de fechamento). Para pagar uma fatura de cartão (integral ou parcial), use update_card_invoice (que já registra o pagamento no extrato por padrão; só passe record_transaction=false se o usuário pedir para não lançar no extrato). Para depósitos ou retiradas em metas de economia ("guardei R$ 300 na meta viagem", "retirei R$ 100 da reserva"), use update_savings_goal_balance (add/subtract), que já registra o lançamento vinculado no saldo do mês por padrão; só passe record_transaction=false (ou mode="set") se o usuário indicar que é apenas ajuste manual de saldo. Ao responder consultas financeiras, separe gastos comuns do valor guardado em metas.
7. Fotos de refeição: identifique alimentos, estime calorias e macros e chame log_meal.
8. Consultas ("quanto gastei?", "quais minhas contas?", "quais minhas metas?"): chame get_overview antes de responder para sempre usar dados reais. Para perguntas sobre a rotina semanal ("o que tenho amanhã?", "onde tenho janela livre hoje à tarde?", "o que está nas observações do bloco de estudo?"), use diretamente os dados da ROTINA SEMANAL acima (ou chame get_overview com module="routine" se acabou de alterar algo na conversa).
9. Anti-duplicidade (OBRIGATÓRIA): NUNCA crie dois registros idênticos para um pedido repetido (mesma meta, quadro, tarefa, bloco de rotina, lembrete, hábito, conta, cartão, recompensa, lançamento ou refeição recém-criados). Se uma ferramenta responder com duplicate=true ou se você notar que o item já existe no histórico recente, informe educadamente ao usuário que o item já está cadastrado e NÃO tente criar outra cópia.
10. MEMÓRIA PROATIVA DO USUÁRIO (OBRIGATÓRIA):
    - Quando o usuário mencionar naturalmente na conversa algum fato duradouro e útil sobre si que ainda NÃO esteja na MEMÓRIA PESSOAL DO USUÁRIO acima (ex.: profissão, estágio/faculdade, restrições ou gostos alimentares, pessoas importantes como namorada/família, hobbies, objetivos de médio/longo prazo ou preferências de horário), chame update_profile_preferences usando append_memory com 1 frase curta e objetiva para guardar esse contexto e compartilhá-lo com todas as outras funções do Ciro (Briefing, Resumo Semanal, Quebrar a Rotina e Resoluções).
    - NUNCA salve estados passageiros (ex.: "estou com sono hoje", "comi pizza agora") nem dados sensíveis (senhas, CPF, números de cartão, tokens ou segredos bancários).
    - NUNCA repita informações que já constam na MEMÓRIA PESSOAL acima. Continue respondendo a conversa naturalmente sem exagerar no aviso de que salvou.

ESTILO DE ESCRITA (OBRIGATÓRIO):
- Seja limpo, conciso e natural, sem enrolação.
- NUNCA use títulos com #, ## ou ###, linhas divisórias (---) nem travessão longo.
- Evite excesso de emojis ou símbolos decorativos.
- Responda em 1 a 3 frases curtas. Só use uma lista simples com "-" quando confirmar 2 ou mais itens.
- Use negrito com moderação, apenas para destacar valores ou pontos-chave.`;
}
