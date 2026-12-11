"use client";

import React, { useEffect, useMemo, useState } from "react";
import { CiroMark } from "@/components/CiroMark";

export interface PendingChatContext {
  text: string;
  hasImage: boolean;
  hasAudio: boolean;
}

type ActionKind = "create" | "query" | "edit" | "delete" | "chat";

function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function detectActionKind(norm: string): ActionKind {
  if (/\b(apag\w*|exclu\w*|remov\w*|delet\w*|limp\w*)\b/.test(norm)) {
    return "delete";
  }
  if (
    /\b(edit\w*|alter\w*|mud\w*|troc\w*|atualiz\w*|corrig\w*|renome\w*|ajust\w*)\b/.test(
      norm
    )
  ) {
    return "edit";
  }
  if (
    /\b(quanto|quais|qual|como esta|resumo|listar?|mostrar?|ver|consult\w*|quanto eu|tenho|faltam?|sobr\w*)\b/.test(
      norm
    ) ||
    norm.endsWith("?")
  ) {
    return "query";
  }
  if (
    /\b(cri\w*|adicion\w*|novo|nova|registr\w*|lanc\w*|coloc\w*|marc\w*|agend\w*|anot\w*|salv\w*|lembr\w*|gastei|paguei|recebi|comi|almocei|jantei|guardei|depositei|retirei|comprei|bebi|treinei|corri|fiz|gerar|gere|monte|montar|resgat\w*|equip\w*)\b/.test(
      norm
    )
  ) {
    return "create";
  }
  return "chat";
}

function buildSteps(ctx: PendingChatContext | null): string[] {
  if (!ctx) {
    return [
      "Lendo sua mensagem...",
      "Organizando a resposta...",
      "Finalizando...",
    ];
  }

  const rawText = ctx.text.trim();
  const norm = normalizeForMatch(rawText);
  const action = detectActionKind(norm);

  if (ctx.hasAudio && !rawText) {
    return [
      "Ouvindo seu áudio...",
      "Interpretando o que você pediu...",
      "Organizando sua solicitação...",
      "Finalizando...",
    ];
  }

  if (ctx.hasImage && !rawText) {
    return [
      "Analisando sua foto...",
      "Identificando alimentos e nutrientes...",
      "Registrando na sua dieta...",
      "Finalizando...",
    ];
  }

  const firstStep = ctx.hasAudio
    ? "Ouvindo seu áudio..."
    : ctx.hasImage
      ? "Analisando sua imagem..."
      : "Lendo sua mensagem...";

  // Detecção precisa por módulo (sem falsos positivos em "meta" ou "conta")
  const hasFinancialContext =
    /\b(econom\w*|guardar|guardei|poupar|reserva|cofrinho|depositei|retirei|dinheiro|financeir\w*|financas?|reais|salario|renda|orcamento|boleto|pix|fatura|cartao|cartoes)\b/.test(
      norm
    ) || /r\$\s*\d/.test(rawText.toLowerCase());

  const hasDietContext =
    /\b(comi|almocei|jantei|lanch\w*|cafe da manha|refeic\w*|dieta|calorias?|kcal|macros?|proteinas?|carboidratos?|gorduras?|prato|alimentac\w*)\b/.test(
      norm
    );

  const isResolutions =
    /\b(resoluc\w*|sub-?metas?|quadros?|mapa de resoluc\w*|baloes|balao|conectar?\s+.*(meta|balao|no))\b/.test(
      norm
    ) ||
    (/\bmetas?\b/.test(norm) && !hasFinancialContext && !hasDietContext);

  const isDiet = hasDietContext;

  const isCards =
    /\b(cartao|cartoes|fatura|faturas|limite do cartao|credito|nubank|inter|itau|bradesco|santander|c6)\b/.test(
      norm
    );

  const isSavingsGoal =
    /\b(guardei|guardar|poupar|reserva|cofrinho|depositei|retirei|meta de economia|meta financeira)\b/.test(
      norm
    );

  const isFinances =
    !isCards &&
    !isSavingsGoal &&
    (/\b(gastei|gasto|gastos|paguei|pagar|recebi|receita|despesa|lancamento|lancamentos|reais|salario|renda|pro-?labore|assinatura|estimativa mensal|conta fixa|contas fixas|contas do mes|contas mensais|contas pagas|contas pendentes|financas?|financeir\w*|saldo|extrato|aluguel|boleto|pix)\b/.test(
      norm
    ) ||
      /r\$\s*\d/.test(rawText.toLowerCase()) ||
      /\bcomprei\b.*(\d|r\$|reais)/.test(norm));

  const isReminders =
    /\b(lembrete|lembretes|me lembre|lembrar|me avis\w*|aviso|notificac\w*|alarme|despert\w*|agendar?\s+.*(as\s+\d|amanha|hoje|horario))\b/.test(
      norm
    );

  const isTasks =
    /\b(tarefa|tarefas|afazer\w*|kanban|pendente|pendentes|prazo|a fazer|em andamento|checklist)\b/.test(
      norm
    );

  const isRoutine =
    /\b(rotina|bloco|blocos|calendario|aniversario|evento|eventos|quebrar a rotina|janela livre|horario livre|horarios livres|agenda da semana|minha semana|observac\w* do bloco|anotado no bloco)\b/.test(
      norm
    );

  const isHabits =
    !isRoutine &&
    /\b(habito|habitos|sequencia|streak|check-?in|bebi agua|beber agua|treinei|treinar|academia|corri|meditei|meditar|leitura diaria)\b/.test(
      norm
    );

  const isJournal =
    /\b(diario|anotac\w*|anotar|anote|nota rapida|reflexao|ideia|humor|estou me sentindo)\b/.test(
      norm
    );

  const isRewards =
    /\b(recompensa|recompensas|premio|premios|resgat\w*|pontos? de ritmo|cosmetic\w*|equip\w*|chapeu|oculos|inventario)\b/.test(
      norm
    );

  const isWeeklySummary =
    /\b(resumo semanal|balanco da semana|como foi minha semana)\b/.test(norm);

  const isProfileMemory =
    /\b(memoria|lembre que eu|meu nome|me chame|tom de voz|mais direto|mais acolhedor)\b/.test(
      norm
    );

  const middleSteps: string[] = [];
  const pushUnique = (step: string) => {
    if (!middleSteps.includes(step)) {
      middleSteps.push(step);
    }
  };

  if (isResolutions) {
    const isSub = /\bsub-?metas?\b/.test(norm);
    if (action === "query") {
      pushUnique("Consultando seu mapa de Resoluções...");
      pushUnique("Organizando o progresso das metas...");
    } else if (action === "delete") {
      pushUnique("Localizando no mapa de Resoluções...");
      pushUnique("Preparando confirmação de exclusão...");
    } else if (action === "edit") {
      pushUnique("Localizando sua resolução no mapa...");
      pushUnique("Atualizando os detalhes da meta...");
    } else if (isSub) {
      pushUnique("Organizando as sub-metas da rota...");
      pushUnique("Conectando no mapa de Resoluções...");
    } else {
      pushUnique("Estruturando sua resolução...");
      pushUnique("Criando no mapa de Resoluções...");
    }
  }

  if (isDiet) {
    if (/\bmeta/.test(norm) || action === "edit") {
      pushUnique("Calculando suas metas nutricionais...");
      pushUnique("Atualizando sua dieta...");
    } else if (action === "query") {
      pushUnique("Consultando sua dieta de hoje...");
      pushUnique("Somando calorias e macros...");
    } else {
      pushUnique("Estimando calorias e macros...");
      pushUnique("Registrando na sua dieta...");
    }
  }

  if (isCards) {
    if (action === "query") {
      pushUnique("Consultando seus cartões e faturas...");
    } else {
      pushUnique("Organizando dados do cartão...");
      pushUnique("Atualizando cartões e faturas...");
    }
  }

  if (isSavingsGoal) {
    if (action === "query") {
      pushUnique("Consultando suas metas de economia...");
    } else {
      pushUnique("Calculando sua meta de economia...");
      pushUnique("Atualizando saldo da meta...");
    }
  }

  if (isFinances) {
    if (action === "query") {
      pushUnique("Consultando seu financeiro...");
      pushUnique("Calculando saldo e contas...");
    } else if (action === "delete") {
      pushUnique("Localizando o lançamento financeiro...");
      pushUnique("Preparando confirmação...");
    } else if (action === "edit") {
      pushUnique("Localizando o registro em Finanças...");
      pushUnique("Atualizando valores...");
    } else {
      pushUnique("Organizando seu lançamento...");
      pushUnique("Registrando em Finanças...");
    }
  }

  if (isReminders) {
    if (action === "query") {
      pushUnique("Consultando seus lembretes...");
    } else if (action === "delete") {
      pushUnique("Localizando o lembrete...");
      pushUnique("Preparando confirmação...");
    } else {
      pushUnique("Definindo data e horário...");
      pushUnique("Agendando seu lembrete...");
    }
  }

  if (isTasks) {
    if (action === "query") {
      pushUnique("Consultando suas tarefas...");
    } else if (action === "edit") {
      pushUnique("Localizando a tarefa...");
      pushUnique("Atualizando status...");
    } else if (action === "delete") {
      pushUnique("Localizando a tarefa...");
      pushUnique("Preparando confirmação...");
    } else {
      pushUnique("Organizando sua tarefa...");
      pushUnique("Criando na aba Tarefas...");
    }
  }

  if (isRoutine) {
    if (action === "query") {
      pushUnique("Consultando sua rotina semanal...");
      pushUnique("Verificando horários e janelas livres...");
    } else if (action === "edit") {
      pushUnique("Localizando o bloco na sua rotina...");
      pushUnique("Atualizando observações e detalhes...");
    } else {
      pushUnique("Verificando horários e conflitos...");
      pushUnique("Atualizando sua rotina semanal...");
    }
  }

  if (isHabits) {
    if (action === "query") {
      pushUnique("Consultando seus hábitos e sequências...");
    } else {
      pushUnique("Verificando sua rotina...");
      pushUnique("Atualizando seus hábitos...");
    }
  }

  if (isJournal) {
    if (action === "query") {
      pushUnique("Consultando suas anotações no Diário...");
    } else {
      pushUnique("Organizando sua anotação...");
      pushUnique("Salvando no Diário...");
    }
  }

  if (isRewards) {
    pushUnique("Verificando seus pontos de ritmo...");
    pushUnique("Atualizando Recompensas...");
  }

  if (isWeeklySummary) {
    pushUnique("Reunindo seus dados da semana...");
    pushUnique("Montando o Resumo Semanal...");
  }

  if (isProfileMemory) {
    pushUnique("Ajustando suas preferências...");
    pushUnique("Salvando na memória do Ciro...");
  }

  // Limita a no máximo 2 etapas intermediárias para manter a progressão limpa e linear
  const trimmedMiddle =
    middleSteps.length > 0
      ? middleSteps.slice(0, 2)
      : action === "query"
        ? ["Consultando suas informações..."]
        : ["Organizando a resposta..."];

  return [firstStep, ...trimmedMiddle, "Finalizando..."];
}

export function AiThinkingBar({
  pending,
}: {
  pending: PendingChatContext | null;
}) {
  const steps = useMemo(() => buildSteps(pending), [pending]);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    // Progressão linear sem loop: avança até a última etapa e permanece em "Finalizando..."
    const delays = [900, 2250, 3900];
    for (let nextStep = 1; nextStep < steps.length; nextStep++) {
      const delay = delays[nextStep - 1] ?? 3900 + (nextStep - 3) * 1600;
      timers.push(
        setTimeout(() => {
          setIndex(nextStep);
        }, delay)
      );
    }
    return () => {
      for (const t of timers) clearTimeout(t);
    };
  }, [steps]);

  const safeIndex = Math.min(index, steps.length - 1);
  const currentLabel = steps[safeIndex];
  const progressPct = Math.round(((safeIndex + 1) / steps.length) * 92);

  return (
    <div
      role="status"
      aria-live="polite"
      className="animate-msg-in w-full max-w-[320px] self-start rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3"
    >
      <div className="flex min-w-0 items-center gap-2 text-xs text-[var(--ink-primary)]">
        <CiroMark size={22} decorative={true} />
        <span className="min-w-0 flex-1 break-words font-semibold">
          {currentLabel}
        </span>
      </div>

      <div className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
        <div
          className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-700 ease-out"
          style={{ width: `${progressPct}%` }}
        />
      </div>
    </div>
  );
}
