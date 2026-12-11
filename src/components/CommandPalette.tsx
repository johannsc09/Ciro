"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AudioLines,
  Award,
  Bell,
  BookOpen,
  Brain,
  CalendarDays,
  CalendarRange,
  CheckSquare,
  Compass,
  Flame,
  GitBranch,
  MessageSquare,
  Moon,
  Search,
  Send,
  Sun,
  Utensils,
  Wallet,
  X,
} from "lucide-react";
import { useTony } from "@/context/TonyContext";
import { useFormatters } from "@/hooks/useFormatters";
import { useTheme } from "@/context/ThemeContext";
import type { NavTab } from "@/types/domain";

interface CommandEntry {
  id: string;
  group: "Ciro" | "Navegação" | "Ações rápidas" | "Seus registros";
  title: string;
  subtitle?: string;
  badge?: string;
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  keywords?: string;
  onSelect: () => void;
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function CommandPalette({
  open,
  onClose,
  onOpenMemory,
}: {
  open: boolean;
  onClose: () => void;
  onOpenMemory: () => void;
}) {
  if (!open) return null;
  return (
    <CommandPaletteContent onClose={onClose} onOpenMemory={onOpenMemory} />
  );
}

function CommandPaletteContent({
  onClose,
  onOpenMemory,
}: {
  onClose: () => void;
  onOpenMemory: () => void;
}) {
  const { data, setActiveTab, setVoiceOpen, sendChat } = useTony();
  const { formatCurrency: formatBRL } = useFormatters();
  const { theme, toggleTheme } = useTheme();
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, []);

  const entries = useMemo<CommandEntry[]>(() => {
    const q = query.trim();
    const normQ = normalizeText(q);
    const list: CommandEntry[] = [];

    if (q.length > 0) {
      list.push({
        id: "ask-ciro",
        group: "Ciro",
        title: `Perguntar ao Ciro: "${q}"`,
        subtitle: "Enviar direto para a conversa e executar ações",
        icon: Send,
        onSelect: () => {
          onClose();
          setActiveTab("chat");
          void sendChat({ text: q }).catch(() => {});
        },
      });
    }

    const navTargets: Array<{
      id: NavTab;
      label: string;
      keywords: string;
      icon: CommandEntry["icon"];
    }> = [
      { id: "now", label: "Agora", keywords: "inicio home dashboard painel", icon: Compass },
      { id: "chat", label: "Conversa com o Ciro", keywords: "chat mensagem ia", icon: MessageSquare },
      { id: "resolutions", label: "Resoluções", keywords: "mapa metas objetivos quadro", icon: GitBranch },
      { id: "finances", label: "Finanças", keywords: "dinheiro gastos contas cartoes receita", icon: Wallet },
      { id: "tasks", label: "Agenda", keywords: "agenda tarefas calendario rotina kanban fazer pendentes", icon: CalendarDays },
      { id: "reminders", label: "Lembretes", keywords: "agenda avisos horarios", icon: Bell },
      { id: "habits", label: "Hábitos", keywords: "rotina sequencia calendario", icon: Flame },
      { id: "diet", label: "Dieta", keywords: "refeicoes calorias macros nutricao", icon: Utensils },
      { id: "journal", label: "Diário", keywords: "notas anotacoes reflexoes", icon: BookOpen },
      { id: "rewards", label: "Recompensas e Inventário", keywords: "recompensas pontos ritmo inventario cosmeticos premios ciro", icon: Award },
      { id: "summary", label: "Resumo Semanal", keywords: "relatorio semana domingo", icon: CalendarRange },
    ];

    for (const nav of navTargets) {
      const hay = normalizeText(`${nav.label} ${nav.keywords}`);
      if (!normQ || hay.includes(normQ)) {
        list.push({
          id: `nav-${nav.id}`,
          group: "Navegação",
          title: nav.label,
          subtitle: "Abrir aba",
          icon: nav.icon,
          onSelect: () => {
            setActiveTab(nav.id);
            onClose();
          },
        });
      }
    }

    const quickActions: CommandEntry[] = [
      {
        id: "act-voice",
        group: "Ações rápidas",
        title: "Abrir Modo Voz em Tempo Real",
        subtitle: "Conversar falando com o Ciro",
        icon: AudioLines,
        keywords: "voz microfone falar audio",
        onSelect: () => {
          onClose();
          setVoiceOpen(true);
        },
      },
      {
        id: "act-memory",
        group: "Ações rápidas",
        title: "Memória Pessoal do Ciro",
        subtitle: "Editar seu contexto, rotina e tom das respostas",
        icon: Brain,
        keywords: "memoria perfil preferencias contexto tom",
        onSelect: () => {
          onClose();
          onOpenMemory();
        },
      },
      {
        id: "act-theme",
        group: "Ações rápidas",
        title: theme === "dark" ? "Mudar para Modo Claro" : "Mudar para Modo Escuro",
        subtitle: "Alternar aparência do aplicativo",
        icon: theme === "dark" ? Sun : Moon,
        keywords: "tema escuro claro dark light aparencia",
        onSelect: () => {
          toggleTheme();
          onClose();
        },
      },
    ];

    for (const act of quickActions) {
      const hay = normalizeText(`${act.title} ${act.subtitle ?? ""} ${act.keywords ?? ""}`);
      if (!normQ || hay.includes(normQ)) {
        list.push(act);
      }
    }

    // Busca nos dados reais do usuário quando há texto digitado
    if (normQ && data) {
      const recordMatches: CommandEntry[] = [];

      for (const node of data.resolutionNodes) {
        const hay = normalizeText(`${node.title} ${node.category} ${node.notes}`);
        if (hay.includes(normQ)) {
          recordMatches.push({
            id: `res-${node.id}`,
            group: "Seus registros",
            title: node.title,
            subtitle: `Resoluções · ${node.category}`,
            badge: node.completed ? "Concluída" : node.kind === "main" ? "Meta" : "Sub-meta",
            icon: GitBranch,
            onSelect: () => {
              setActiveTab("resolutions");
              onClose();
            },
          });
        }
      }

      for (const task of data.tasks) {
        const hay = normalizeText(`${task.title} ${task.description}`);
        if (hay.includes(normQ)) {
          recordMatches.push({
            id: `task-${task.id}`,
            group: "Seus registros",
            title: task.title,
            subtitle: `Tarefa · ${task.status === "done" ? "Concluída" : task.status === "in_progress" ? "Em andamento" : "A fazer"}`,
            icon: CheckSquare,
            onSelect: () => {
              setActiveTab("tasks");
              onClose();
            },
          });
        }
      }

      for (const reward of data.rewards?.items ?? []) {
        if (reward.archived) continue;
        const hay = normalizeText(`${reward.title} ${reward.description}`);
        if (hay.includes(normQ)) {
          recordMatches.push({
            id: `reward-${reward.id}`,
            group: "Seus registros",
            title: reward.title,
            subtitle: `Recompensa pessoal`,
            badge: reward.costPoints > 0 ? `${reward.costPoints} pts` : "Por meta",
            icon: Award,
            onSelect: () => {
              setActiveTab("rewards");
              onClose();
            },
          });
        }
      }

      for (const rem of data.reminders) {
        if (normalizeText(rem.title).includes(normQ)) {
          recordMatches.push({
            id: `rem-${rem.id}`,
            group: "Seus registros",
            title: rem.title,
            subtitle: `Lembrete · ${new Date(rem.remindAt).toLocaleDateString("pt-BR")}`,
            icon: Bell,
            onSelect: () => {
              setActiveTab("reminders");
              onClose();
            },
          });
        }
      }

      for (const tx of data.transactions) {
        const hay = normalizeText(`${tx.description} ${tx.category}`);
        if (hay.includes(normQ)) {
          recordMatches.push({
            id: `tx-${tx.id}`,
            group: "Seus registros",
            title: tx.description || tx.category,
            subtitle: `Finanças · ${tx.category}`,
            badge: `${tx.type === "income" ? "+" : "-"}${formatBRL(tx.amount)}`,
            icon: Wallet,
            onSelect: () => {
              setActiveTab("finances");
              onClose();
            },
          });
        }
      }

      for (const habit of data.habits) {
        if (normalizeText(habit.name).includes(normQ)) {
          recordMatches.push({
            id: `hab-${habit.id}`,
            group: "Seus registros",
            title: habit.name,
            subtitle: `Hábito · ${habit.streak}d de sequência`,
            icon: Flame,
            onSelect: () => {
              setActiveTab("habits");
              onClose();
            },
          });
        }
      }

      for (const entry of data.journalEntries) {
        const hay = normalizeText(`${entry.title} ${entry.content}`);
        if (hay.includes(normQ)) {
          recordMatches.push({
            id: `jou-${entry.id}`,
            group: "Seus registros",
            title: entry.title || entry.content.slice(0, 60),
            subtitle: "Diário & Notas",
            icon: BookOpen,
            onSelect: () => {
              setActiveTab("journal");
              onClose();
            },
          });
        }
      }

      list.push(...recordMatches.slice(0, 12));
    }

    return list;
  }, [query, data, theme, formatBRL, onClose, onOpenMemory, sendChat, setActiveTab, setVoiceOpen, toggleTheme]);

  const clampedActiveIdx =
    entries.length === 0 ? 0 : Math.min(activeIdx, entries.length - 1);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIdx((i) => (entries.length === 0 ? 0 : (i + 1) % entries.length));
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIdx((i) =>
          entries.length === 0 ? 0 : (i - 1 + entries.length) % entries.length
        );
        return;
      }
      if (e.key === "Enter" && entries[clampedActiveIdx]) {
        e.preventDefault();
        entries[clampedActiveIdx].onSelect();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [entries, clampedActiveIdx, onClose]);

  const grouped: Array<{ group: CommandEntry["group"]; items: Array<{ entry: CommandEntry; flatIndex: number }> }> = [];
  entries.forEach((entry, flatIndex) => {
    const existing = grouped.find((g) => g.group === entry.group);
    if (existing) {
      existing.items.push({ entry, flatIndex });
    } else {
      grouped.push({ group: entry.group, items: [{ entry, flatIndex }] });
    }
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-[var(--scrim)] px-4 pt-[12vh] backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Paleta de comandos e busca rápida"
        onClick={(e) => e.stopPropagation()}
        className="animate-msg-in flex max-h-[70dvh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-[var(--shadow-popover)]"
      >
        <div className="flex items-center gap-3 border-b border-[var(--border-subtle)] px-4 py-3.5">
          <Search aria-hidden={true} className="h-4 w-4 shrink-0 text-[var(--accent)]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            placeholder="Buscar ou perguntar ao Ciro..."
            className="min-w-0 flex-1 bg-transparent text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Limpar busca"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
            >
              <X aria-hidden={true} className="h-3.5 w-3.5" />
            </button>
          )}
          <kbd className="hidden rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--ink-muted)] sm:inline-block">
            ESC
          </kbd>
        </div>

        {!query.trim() && (
          <p className="border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/50 px-4 py-1.5 text-[11px] leading-snug text-[var(--ink-muted)]">
            Ex.: tarefas, gastos, notas, metas ou pergunte algo direto ao Ciro.
          </p>
        )}

        <div className="flex-1 overflow-y-auto p-2">
          {grouped.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-[var(--ink-muted)]">
              Nenhum resultado encontrado.
            </p>
          ) : (
            grouped.map((section) => (
              <div key={section.group} className="mb-2 last:mb-0">
                <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                  {section.group}
                </div>
                <div className="space-y-0.5">
                  {section.items.map(({ entry, flatIndex }) => {
                    const Icon = entry.icon;
                    const active = flatIndex === clampedActiveIdx;
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        onMouseEnter={() => setActiveIdx(flatIndex)}
                        onClick={entry.onSelect}
                        className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                          active
                            ? "bg-[var(--accent-soft)] text-[var(--ink-primary)]"
                            : "text-[var(--ink-primary)] hover:bg-[var(--bg-surface-hover)]"
                        }`}
                      >
                        <span
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                            active
                              ? "bg-[var(--bg-surface)] text-[var(--accent)]"
                              : "bg-[var(--bg-canvas)] text-[var(--ink-secondary)]"
                          }`}
                        >
                          <Icon aria-hidden={true} className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-semibold text-[var(--ink-primary)]">
                            {entry.title}
                          </div>
                          {entry.subtitle && (
                            <div className="truncate text-[11px] text-[var(--ink-secondary)]">
                              {entry.subtitle}
                            </div>
                          )}
                        </div>
                        {entry.badge && (
                          <span className="shrink-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[10px] font-semibold tabular-nums text-[var(--ink-secondary)]">
                            {entry.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2 text-[11px] text-[var(--ink-muted)]">
          <span>Use as setas para navegar e Enter para abrir</span>
          <span className="font-semibold">Ctrl + K</span>
        </div>
      </div>
    </div>
  );
}
