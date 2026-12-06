"use client";

import React, { useEffect, useState } from "react";
import {
  Bell,
  BellOff,
  BellRing,
  Check,
  Plus,
  Repeat,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { useTony } from "@/context/TonyContext";
import {
  getNotificationDiagnostics,
  requestBrowserNotificationPermission,
  sendTestPushOrLocal,
  showBrowserNotification,
  subscribeBrowserToWebPush,
  type NotificationDiagnostics,
} from "@/lib/notifications";
import type { ReminderItem, ReminderRecurrence } from "@/types/domain";

const REC_LABELS: Record<ReminderRecurrence, string> = {
  once: "Único",
  daily: "Diário",
  weekly: "Semanal",
  monthly: "Mensal",
};

export function RemindersView() {
  const { data, patchData, toggleReminderOptimistic, deleteWithUndo } = useTony();
  const [title, setTitle] = useState("");
  const [dateTime, setDateTime] = useState("");
  const [recurrence, setRecurrence] = useState<ReminderRecurrence>("once");
  const [filterMode, setFilterMode] = useState<"all" | "recurring" | "once">("all");
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [notifInfo, setNotifInfo] = useState<NotificationDiagnostics>(() =>
    getNotificationDiagnostics()
  );
  const [pushReady, setPushReady] = useState(false);
  const [testingNotif, setTestingNotif] = useState(false);

  useEffect(() => {
    if (notifInfo.permission !== "granted") return;
    let active = true;
    void subscribeBrowserToWebPush().then((res) => {
      if (active && res.subscribed) {
        setPushReady(true);
      }
    });
    return () => {
      active = false;
    };
  }, [notifInfo.permission]);

  const reminders = data?.reminders ?? [];
  const active = reminders
    .filter((r) => !r.completed)
    .filter((r) =>
      filterMode === "recurring"
        ? r.recurrence !== "once"
        : filterMode === "once"
          ? r.recurrence === "once"
          : true
    )
    .sort((a, b) => a.remindAt.localeCompare(b.remindAt));
  const done = reminders.filter((r) => r.completed);

  const showNotice = (msg: string) => {
    setStatusBanner(msg);
    setTimeout(() => {
      setStatusBanner((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle || !dateTime) return;
    const remindIso = new Date(dateTime).toISOString();
    const tempId = `__tmp_rem_${Date.now()}`;
    const optimistic: ReminderItem = {
      id: tempId,
      userId: data?.profile.userId ?? "local",
      title: cleanTitle,
      remindAt: remindIso,
      recurrence,
      completed: false,
      createdAt: new Date().toISOString(),
    };
    setTitle("");
    setDateTime("");
    patchData((prev) => ({
      ...prev,
      reminders: [...prev.reminders, optimistic].sort((a, b) =>
        a.remindAt.localeCompare(b.remindAt)
      ),
    }));

    try {
      const res = await fetch("/api/reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: cleanTitle,
          remindAt: remindIso,
          recurrence,
        }),
      });
      if (!res.ok) throw new Error("Failed");
      const created = (await res.json()) as ReminderItem;
      patchData((prev) => ({
        ...prev,
        reminders: prev.reminders.map((r) => (r.id === tempId ? created : r)),
      }));
    } catch {
      patchData((prev) => ({
        ...prev,
        reminders: prev.reminders.filter((r) => r.id !== tempId),
      }));
    }
  };

  const handleCompleteReminder = async (r: ReminderItem) => {
    await toggleReminderOptimistic(r.id, true);
    if (r.recurrence !== "once") {
      showNotice(
        `"${r.title}" concluído! Próxima ocorrência (${REC_LABELS[r.recurrence].toLowerCase()}) agendada automaticamente.`
      );
    }
  };

  const handleChangeRecurrence = async (
    id: string,
    nextRec: ReminderRecurrence
  ) => {
    const prevRec = reminders.find((r) => r.id === id)?.recurrence;
    patchData((prev) => ({
      ...prev,
      reminders: prev.reminders.map((r) =>
        r.id === id ? { ...r, recurrence: nextRec } : r
      ),
    }));
    try {
      const res = await fetch(`/api/reminders/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recurrence: nextRec }),
      });
      if (!res.ok) throw new Error("Failed");
    } catch {
      if (prevRec) {
        patchData((prev) => ({
          ...prev,
          reminders: prev.reminders.map((r) =>
            r.id === id ? { ...r, recurrence: prevRec } : r
          ),
        }));
      }
    }
  };

  const requestNotifications = async () => {
    const current = getNotificationDiagnostics();
    if (current.isIosSafariNotInstalled) {
      setNotifInfo(current);
      showNotice(
        "No iPhone/iPad, toque em Compartilhar e escolha 'Adicionar à Tela de Início' para ativar alertas."
      );
      return;
    }
    if (!current.supported) {
      setNotifInfo(current);
      showNotice("Este navegador não suporta notificações do sistema.");
      return;
    }
    const { diagnostics: next, pushSubscribed } =
      await requestBrowserNotificationPermission();
    setNotifInfo(next);
    setPushReady(pushSubscribed);
    if (next.permission === "granted") {
      if (pushSubscribed) {
        const res = await sendTestPushOrLocal();
        showNotice(
          res.via === "server_push"
            ? "Alertas ativados! Você vai receber lembretes mesmo com o app fechado."
            : "Alertas do navegador ativados neste dispositivo!"
        );
      } else {
        const ok = await showBrowserNotification({
          title: "Alertas do Ciro ativados",
          body: "Você receberá avisos dos seus lembretes por aqui.",
          tag: "ciro-permission-granted",
        });
        showNotice(
          ok
            ? "Alertas do navegador ativados com sucesso!"
            : "Permissão concedida! Verifique se o modo Não Perturbe do sistema não está ativo."
        );
      }
    } else if (next.permission === "denied") {
      showNotice(
        "Notificações bloqueadas no navegador. Libere clicando no ícone ao lado do endereço do site."
      );
    } else {
      showNotice("Permissão de notificação não confirmada.");
    }
  };

  const handleTestNotification = async () => {
    setTestingNotif(true);
    try {
      const current = getNotificationDiagnostics();
      setNotifInfo(current);
      if (current.permission !== "granted") {
        await requestNotifications();
        return;
      }
      const res = await sendTestPushOrLocal();
      if (res.via === "server_push") {
        setPushReady(true);
        showNotice(
          "Alerta real enviado pelo servidor! Funciona mesmo com o navegador fechado."
        );
      } else if (res.delivered) {
        showNotice(
          "Notificação de teste enviada! Se não apareceu, confira as permissões de notificação do sistema."
        );
      } else {
        showNotice("Não foi possível exibir a notificação neste navegador.");
      }
    } finally {
      setTestingNotif(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-[var(--bg-canvas)] px-4 py-6 text-[var(--ink-primary)] sm:px-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="ciro-reveal ciro-reveal-1 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-editorial text-2xl font-medium text-[var(--ink-primary)] sm:text-3xl">
              Lembretes
            </h1>
            <p className="text-xs text-[var(--ink-secondary)]">
              Lembretes únicos ou recorrentes (diários, semanais ou mensais).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {notifInfo.permission === "granted" ? (
              <>
                <span className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--sage-border)] bg-[var(--sage-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--sage-ink)]">
                  <BellRing aria-hidden={true} className="h-3.5 w-3.5" />
                  <span>
                    {pushReady
                      ? "Alertas ativos (mesmo fechado)"
                      : "Alertas ativos"}
                  </span>
                </span>
                <button
                  type="button"
                  disabled={testingNotif}
                  onClick={() => void handleTestNotification()}
                  className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-primary)] transition hover:border-[var(--accent)] disabled:opacity-50"
                >
                  <Bell aria-hidden={true} className="h-3.5 w-3.5 text-[var(--accent)]" />
                  <span>{testingNotif ? "Enviando..." : "Testar alerta"}</span>
                </button>
              </>
            ) : notifInfo.permission === "denied" ? (
              <button
                type="button"
                onClick={() => void requestNotifications()}
                className="flex min-h-[40px] items-center gap-2 rounded-xl border border-[var(--clay-border)] bg-[var(--clay-bg)] px-3.5 py-2 text-xs font-semibold text-[var(--clay-ink)]"
              >
                <BellOff aria-hidden={true} className="h-4 w-4" />
                <span>Alertas bloqueados</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void requestNotifications()}
                className="flex min-h-[42px] items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--accent)]"
              >
                <BellRing
                  aria-hidden={true}
                  className="h-4 w-4 text-[var(--accent)]"
                />
                <span>Ativar alertas do navegador</span>
              </button>
            )}
          </div>
        </div>

        {(notifInfo.permission === "denied" || notifInfo.isIosSafariNotInstalled) && (
          <div className="ciro-reveal ciro-reveal-1 rounded-2xl border border-[var(--honey-border)] bg-[var(--honey-bg)] px-4 py-3 text-xs leading-relaxed text-[var(--honey-ink)]">
            {notifInfo.isIosSafariNotInstalled ? (
              <span>
                <strong>Dica para iPhone/iPad:</strong> o Safari só libera
                notificações web quando o Ciro está instalado. Toque em{" "}
                <strong>Compartilhar</strong> e depois em{" "}
                <strong>Adicionar à Tela de Início</strong>.
              </span>
            ) : (
              <span>
                <strong>Notificações bloqueadas neste navegador:</strong> clique no
                ícone de cadeado/ajustes ao lado do endereço do site, altere{" "}
                <strong>Notificações</strong> para <strong>Permitir</strong> e
                recarregue a página.
              </span>
            )}
          </div>
        )}

        <form
          onSubmit={handleAdd}
          className="ciro-reveal ciro-reveal-2 w-full min-w-0 space-y-2 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
        >
          <div className="grid min-w-0 items-end gap-2.5 sm:grid-cols-5">
            <div className="flex min-w-0 flex-col gap-1 sm:col-span-2">
              <label
                htmlFor="reminder-title"
                className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
              >
                O que lembrar
              </label>
              <input
                id="reminder-title"
                type="text"
                required
                placeholder="Ex.: Pagar conta de luz"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
              />
            </div>

            <div className="flex min-w-0 flex-col gap-1">
              <label
                htmlFor="reminder-datetime"
                className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
              >
                Data e hora
              </label>
              <input
                id="reminder-datetime"
                type="datetime-local"
                required
                value={dateTime}
                onChange={(e) => setDateTime(e.target.value)}
                className="block min-h-[42px] w-full min-w-0 max-w-full appearance-none rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)]"
              />
            </div>

            <div className="flex min-w-0 flex-col gap-1">
              <label
                htmlFor="reminder-recurrence"
                className="px-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
              >
                Repetição
              </label>
              <select
                id="reminder-recurrence"
                value={recurrence}
                onChange={(e) =>
                  setRecurrence(e.target.value as ReminderRecurrence)
                }
                className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)]"
              >
                <option value="once">Único</option>
                <option value="daily">Diário</option>
                <option value="weekly">Semanal</option>
                <option value="monthly">Mensal</option>
              </select>
            </div>

            <button
              type="submit"
              className="flex min-h-[42px] w-full items-center justify-center gap-1 rounded-xl bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
            >
              <Plus aria-hidden={true} className="h-3.5 w-3.5" />
              <span>Agendar</span>
            </button>
          </div>
          <p className="text-[11px] leading-snug text-[var(--ink-muted)]">
            Ex.: Pagar conta de luz, reunião às 15h, tomar vitamina.
          </p>
        </form>

        {/* Filtro rápido + aviso de reagendamento automático */}
        <div className="ciro-reveal ciro-reveal-3 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 text-xs">
            {(
              [
                { id: "all", label: "Todos" },
                { id: "recurring", label: "Recorrentes" },
                { id: "once", label: "Únicos" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilterMode(opt.id)}
                className={`rounded-lg px-3 py-1 font-semibold transition ${
                  filterMode === opt.id
                    ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {statusBanner && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-xl border border-[var(--sage-border)] bg-[var(--sage-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--sage-ink)]"
            >
              {statusBanner}
            </div>
          )}
        </div>

        <div className="ciro-reveal ciro-reveal-4 space-y-2.5">
          {active.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-8 text-center text-xs text-[var(--ink-secondary)]">
              Nenhum lembrete ativo neste filtro. Agende acima ou peça na Conversa.
            </div>
          ) : (
            active.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3.5"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void handleCompleteReminder(r)}
                    aria-label={`Concluir lembrete ${r.title}`}
                    title={
                      r.recurrence !== "once"
                        ? `Concluir e agendar próximo (${REC_LABELS[r.recurrence].toLowerCase()})`
                        : "Concluir lembrete"
                    }
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:border-[var(--sage-ink)] hover:text-[var(--sage-ink)]"
                  >
                    <Check aria-hidden={true} className="h-4 w-4" />
                  </button>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-[var(--ink-primary)]">
                      {r.title}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[var(--ink-secondary)]">
                      <Bell
                        aria-hidden={true}
                        className="h-3.5 w-3.5 text-[var(--accent)]"
                      />
                      <span className="tabular-nums">
                        {new Date(r.remindAt).toLocaleString("pt-BR", {
                          day: "2-digit",
                          month: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                      <label className="inline-flex items-center gap-1 rounded-md bg-[var(--mist-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--mist-ink)]">
                        <Repeat aria-hidden={true} className="h-2.5 w-2.5" />
                        <select
                          aria-label={`Recorrência de ${r.title}`}
                          value={r.recurrence}
                          onChange={(e) =>
                            void handleChangeRecurrence(
                              r.id,
                              e.target.value as ReminderRecurrence
                            )
                          }
                          className="bg-transparent text-[10px] font-semibold text-[var(--mist-ink)] focus:outline-none"
                        >
                          <option value="once">Único</option>
                          <option value="daily">Diário</option>
                          <option value="weekly">Semanal</option>
                          <option value="monthly">Mensal</option>
                        </select>
                      </label>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void deleteWithUndo({ type: "reminder", item: r })
                  }
                  aria-label={`Excluir lembrete ${r.title}`}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--ink-secondary)] hover:bg-[var(--clay-bg)] hover:text-[var(--clay-ink)]"
                >
                  <Trash2 aria-hidden={true} className="h-4 w-4" />
                </button>
              </div>
            ))
          )}
        </div>

        {done.length > 0 && (
          <div className="ciro-reveal ciro-reveal-5 space-y-2 pt-2">
            <h2 className="text-xs font-semibold text-[var(--ink-secondary)]">
              Concluídos
            </h2>
            {done.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-[var(--ink-muted)]"
              >
                <div className="min-w-0 flex-1">
                  <span className="block truncate text-sm line-through">
                    {r.title}
                  </span>
                  {r.recurrence !== "once" && (
                    <span className="text-[10px] font-medium text-[var(--ink-muted)]">
                      Ciclo {REC_LABELS[r.recurrence].toLowerCase()} concluído
                    </span>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void toggleReminderOptimistic(r.id, false)}
                    aria-label={`Reabrir lembrete ${r.title}`}
                    title="Reabrir lembrete"
                    className="p-1.5 text-[var(--ink-secondary)] hover:text-[var(--accent)]"
                  >
                    <RotateCcw aria-hidden={true} className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void deleteWithUndo({ type: "reminder", item: r })
                    }
                    aria-label={`Excluir lembrete concluído ${r.title}`}
                    className="p-1.5 text-[var(--ink-secondary)] hover:text-[var(--clay-ink)]"
                  >
                    <Trash2 aria-hidden={true} className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
