import type { MealType, ToolActionCard } from "@/types/domain";
import { executeTool, type ToolExecutionContext } from "./tools";

function parseBrazilianAmount(clause: string): number | null {
  const match = clause.match(/(?:r\$\s*)?(\d+(?:[.,]\d{1,2})?)/i);
  if (!match) return null;
  const val = Number(match[1].replace(",", "."));
  return Number.isFinite(val) && val > 0 ? val : null;
}

function inferCategory(clause: string): string {
  const lower = clause.toLowerCase();
  if (/almo[çc]o|jantar|caf[eé]|lanche|restaurante|ifood|mercado|padaria/.test(lower))
    return "Alimentação";
  if (/uber|99|gasolina|combust[ií]vel|estacionamento|transporte|[ôo]nibus|metr[ôo]/.test(lower))
    return "Transporte";
  if (/luz|energia|[áa]gua|aluguel|condom[ií]nio|internet/.test(lower))
    return "Moradia";
  if (/farm[áa]cia|m[eé]dico|academia|rem[eé]dio|sa[úu]de/.test(lower))
    return "Saúde";
  if (/software|servidor|nuvem|dom[ií]nio|assinatura|an[úu]ncio/.test(lower))
    return "Software";
  if (/sal[áa]rio|freela|cliente|venda|projeto|pix recebido/.test(lower))
    return "Receitas";
  return "Geral";
}

function parseReminderDateTime(clause: string): string {
  const now = new Date();
  const target = new Date(now);
  const lower = clause.toLowerCase();

  if (lower.includes("amanh")) {
    target.setDate(target.getDate() + 1);
  } else if (lower.includes("depois de amanh")) {
    target.setDate(target.getDate() + 2);
  }

  const timeMatch = lower.match(/(?:[àa]s\s+)?(\d{1,2})(?:h|:)(\d{2})?/);
  if (timeMatch) {
    const h = Math.min(23, Math.max(0, Number(timeMatch[1])));
    const m = timeMatch[2] ? Math.min(59, Math.max(0, Number(timeMatch[2]))) : 0;
    target.setHours(h, m, 0, 0);
  } else {
    target.setHours(target.getHours() + 2, 0, 0, 0);
  }

  return target.toISOString();
}

function inferMealType(clause: string, hint?: MealType): MealType {
  if (hint) return hint;
  const lower = clause.toLowerCase();
  if (/caf[eé]|manh[ãa]/.test(lower)) return "breakfast";
  if (/almo[çc]o/.test(lower)) return "lunch";
  if (/jantar|janta|noite/.test(lower)) return "dinner";
  return "snack";
}

function estimateMealMacros(foodText: string) {
  const lower = foodText.toLowerCase();
  if (/sandu[ií]che|lanche/.test(lower)) {
    return {
      calories: 380,
      protein_g: 22,
      carbs_g: 38,
      fat_g: 14,
      items: [{ name: "Sanduíche", portion: "1 unidade", calories: 380 }],
    };
  }
  if (/salada/.test(lower)) {
    return {
      calories: 260,
      protein_g: 18,
      carbs_g: 18,
      fat_g: 12,
      items: [{ name: "Salada completa", portion: "1 prato", calories: 260 }],
    };
  }
  if (/pizza|hamb[úu]rguer|burger/.test(lower)) {
    return {
      calories: 640,
      protein_g: 28,
      carbs_g: 58,
      fat_g: 30,
      items: [{ name: foodText, portion: "1 porção", calories: 640 }],
    };
  }
  return {
    calories: 480,
    protein_g: 28,
    carbs_g: 46,
    fat_g: 18,
    items: [{ name: foodText, portion: "1 porção", calories: 480 }],
  };
}

export async function runDemoParser(
  userId: string,
  params: {
    text: string;
    hasImage?: boolean;
    hasAudio?: boolean;
    mealTypeHint?: MealType;
    context?: ToolExecutionContext;
  }
): Promise<{ replyText: string; actionCards: ToolActionCard[] }> {
  const actionCards: ToolActionCard[] = [];
  const rawText = params.text.trim();

  if (params.hasImage && !rawText) {
    const est = estimateMealMacros("Prato fotografado");
    const { actionCard } = await executeTool(
      userId,
      "log_meal",
      {
        name: "Refeição analisada (modo demonstração)",
        meal_type: params.mealTypeHint ?? "lunch",
        ...est,
      },
      params.context
    );
    if (actionCard) actionCards.push(actionCard);
    return {
      replyText:
        "Registrei sua refeição na aba **Dieta** com estimativa padrão.\n\n*Dica:* configure `GEMINI_API_KEY` em `.env.local` para análise visual real com **Gemini 3.8 Flash**.",
      actionCards,
    };
  }

  if (params.hasAudio && !rawText) {
    return {
      replyText:
        "Recebi seu áudio! Para transcrever e interpretar áudios automaticamente, configure `GEMINI_API_KEY` em `.env.local` (motor **Gemini 3.8 Flash**).",
      actionCards: [],
    };
  }

  const clauses = rawText
    .split(/(?:,|;|\be\b|\btamb[eé]m\b)/i)
    .map((c) => c.trim())
    .filter(Boolean);

  for (const clause of clauses) {
    const lower = clause.toLowerCase();

    // 1. Lembrete
    if (/(?:me\s+)?lembr[ae]|lembrete|avis[ae]/i.test(lower)) {
      const cleaned = clause
        .replace(/^(?:me\s+)?lembr[ae](?:-me)?\s+(?:de\s+)?/i, "")
        .replace(/\s+(?:amanh[ãa]|hoje|depois de amanh[ãa])(?:\s+[àa]s\s+\d{1,2}(?:h|:)?\d{0,2})?/i, "")
        .trim();
      const recurrence = /todo\s+dia|di[áa]ri/i.test(lower)
        ? "daily"
        : /toda\s+semana|semanal/i.test(lower)
          ? "weekly"
          : /todo\s+m[êe]s|mensal/i.test(lower)
            ? "monthly"
            : "once";
      const { actionCard } = await executeTool(userId, "create_reminder", {
        title: cleaned || clause,
        remind_at: parseReminderDateTime(clause),
        recurrence,
      });
      if (actionCard) actionCards.push(actionCard);
      continue;
    }

    // 2. Finanças (despesa ou receita)
    if (
      /gastei|paguei|comprei|despesa|recebi|ganhei|faturei|entrou|reais|r\$/i.test(
        lower
      )
    ) {
      const amount = parseBrazilianAmount(clause);
      if (amount !== null) {
        const isIncome = /recebi|ganhei|faturei|entrou|sal[áa]rio/.test(lower);
        const isBusiness = /empresa|neg[óo]cio|cliente|cnpj|escrit[óo]rio/.test(lower);
        const desc = clause
          .replace(/(?:gastei|paguei|comprei|recebi|ganhei|faturei)/i, "")
          .replace(/(?:r\$\s*)?\d+(?:[.,]\d{1,2})?\s*(?:reais|real)?/i, "")
          .replace(/^(?:com|no|na|em|de|do|da)\s+/i, "")
          .trim();
        const { actionCard } = await executeTool(userId, "add_transaction", {
          scope: isBusiness ? "business" : "personal",
          type: isIncome ? "income" : "expense",
          amount,
          category: inferCategory(clause),
          description: desc
            ? desc.charAt(0).toUpperCase() + desc.slice(1)
            : clause,
        });
        if (actionCard) actionCards.push(actionCard);
        continue;
      }
    }

    // 3. Dieta / Refeição
    if (
      params.hasImage ||
      /comi|almocei|jantei|tomei\s+caf[eé]|lanchei|refei[çc][ãa]o/i.test(lower)
    ) {
      const cleaned = clause
        .replace(/^(?:eu\s+)?(?:comi|almocei|jantei|lanchei|tomei)\s+(?:um|uma)?\s*/i, "")
        .replace(/\s+(?:no|na)\s+(?:almo[çc]o|jantar|caf[eé]|lanche)$/i, "")
        .trim();
      const name = cleaned
        ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
        : "Refeição registrada";
      const est = estimateMealMacros(name);
      const { actionCard } = await executeTool(
        userId,
        "log_meal",
        {
          name,
          meal_type: inferMealType(clause, params.mealTypeHint),
          ...est,
        },
        params.context
      );
      if (actionCard) actionCards.push(actionCard);
      continue;
    }

    // 4. Hábito
    if (/h[áa]bito|bebi\s+[áa]gua|treinei|li\s+hoje|meditei/i.test(lower)) {
      const habitName = /á|agua/i.test(lower)
        ? "Beber 2,5L de água"
        : /trein/i.test(lower)
          ? "Treino de 40 min"
          : /li|lendo|ler/i.test(lower)
            ? "Ler 20 minutos"
            : clause;
      const { actionCard } = await executeTool(userId, "log_habit", {
        habit_name: habitName,
      });
      if (actionCard) actionCards.push(actionCard);
      continue;
    }

    // 5. Tarefa
    if (/tarefa|preciso|fazer|pendente|concluir|kanban/i.test(lower)) {
      const cleaned = clause
        .replace(/^(?:criar\s+tarefa:?|nova\s+tarefa:?|preciso\s+)/i, "")
        .trim();
      const priority = /urgente|alta|importante/i.test(lower) ? "high" : "medium";
      const { actionCard } = await executeTool(userId, "create_task", {
        title: cleaned.charAt(0).toUpperCase() + cleaned.slice(1),
        priority,
      });
      if (actionCard) actionCards.push(actionCard);
      continue;
    }

    // 6. Nota / Diário
    if (/anota|nota|di[áa]rio|ideia|hoje\s+me\s+sinto/i.test(lower)) {
      const isJournal = /di[áa]rio|sinto/i.test(lower);
      const { actionCard } = await executeTool(userId, "add_journal_entry", {
        title: isJournal ? "Registro do dia" : "Anotação rápida",
        content: clause,
        entry_type: isJournal ? "journal" : "note",
      });
      if (actionCard) actionCards.push(actionCard);
      continue;
    }
  }

  if (actionCards.length > 0) {
    const bullets = actionCards
      .map((c) => `- **${c.title}** (${c.badge ?? c.subtitle})`)
      .join("\n");
    return {
      replyText: `Tudo registrado para você:\n\n${bullets}\n\n*Modo demonstração local ativo: adicione \`GEMINI_API_KEY\` em \`.env.local\` para ativar a compreensão completa do Ciro.*`,
      actionCards,
    };
  }

  const { result } = await executeTool(userId, "get_overview", { module: "all" });
  const ov = result.overview as Record<string, unknown> | undefined;
  const finances = ov?.finances as { balance?: number } | undefined;
  const tasks = (ov?.tasks as unknown[]) ?? [];

  return {
    replyText: `Estou operando em **modo demonstração local** (sem \`GEMINI_API_KEY\` configurada). Posso registrar finanças, lembretes, refeições, tarefas, hábitos e notas!\n\nResumo rápido atual: **${tasks.length}** tarefas no painel e saldo registrado de **R$ ${(finances?.balance ?? 0).toFixed(2).replace(".", ",")}**.`,
    actionCards: [],
  };
}
