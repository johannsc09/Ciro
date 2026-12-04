"use client";

import React, { useEffect, useMemo, useState } from "react";
import { CiroMark } from "@/components/CiroMark";

export interface PendingChatContext {
  text: string;
  hasImage: boolean;
  hasAudio: boolean;
}

function buildSteps(ctx: PendingChatContext | null): string[] {
  if (!ctx) {
    return ["Pensando...", "Organizando informações...", "Escrevendo resposta..."];
  }

  const lower = ctx.text.toLowerCase();
  const steps: string[] = [];

  if (ctx.hasAudio) {
    steps.push("Ouvindo seu áudio...");
  } else if (ctx.hasImage) {
    steps.push("Analisando sua foto...");
  } else {
    steps.push("Pensando...");
  }

  if (ctx.hasImage) {
    steps.push("Estimando alimentos, calorias e macros...");
  }
  if (
    /gastei|paguei|comprei|recebi|conta|reais|r\$|sal[áa]rio|assinatura|meta|finan/i.test(
      lower
    )
  ) {
    steps.push("Atualizando suas finanças...");
  }
  if (/lembr|avis|amanh|hora|[àa]s\s+\d/i.test(lower)) {
    steps.push("Agendando seu lembrete...");
  }
  if (/tarefa|fazer|pendente|prazo|kanban|conclu/i.test(lower)) {
    steps.push("Organizando suas tarefas...");
  }
  if (/h[áa]bito|bebi|[áa]gua|trein|corri|li\s|medit/i.test(lower)) {
    steps.push("Atualizando seus hábitos...");
  }
  if (/comi|almocei|jantei|lanche|caf[eé]|dieta|caloria/i.test(lower)) {
    steps.push("Registrando na sua dieta...");
  }
  if (/nota|anota|di[áa]rio|ideia|sinto/i.test(lower)) {
    steps.push("Salvando nas suas anotações...");
  }
  if (/quanto|quais|como est[áa]|resumo|saldo/i.test(lower)) {
    steps.push("Consultando seus dados...");
  }

  if (steps.length === 1) {
    steps.push("Verificando seus módulos...");
  }
  steps.push("Preparando resposta...");

  return steps;
}

export function AiThinkingBar({
  pending,
}: {
  pending: PendingChatContext | null;
}) {
  const steps = useMemo(() => buildSteps(pending), [pending]);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setIndex((prev) => (prev + 1) % steps.length);
    }, 1150);
    return () => clearInterval(timer);
  }, [steps.length]);

  const currentLabel = steps[index % steps.length];

  return (
    <div
      role="status"
      aria-live="polite"
      className="animate-msg-in w-full max-w-[300px] self-start rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3"
    >
      <div className="flex items-center gap-2 text-xs text-[var(--ink-primary)]">
        <CiroMark size={22} decorative={true} />
        <span className="truncate font-semibold">{currentLabel}</span>
      </div>

      <div className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
        <div className="animate-loading-bar h-full w-1/3 rounded-full bg-[var(--accent)]" />
      </div>
    </div>
  );
}
